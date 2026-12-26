import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Engine } from '../lib/engine.js';
import { Tickets } from '../lib/tickets.js';

function setup(t, query) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-ui-')), dataDir = path.join(root, '.runs');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', a, { cwd: root });
  fs.writeFileSync(path.join(root, '.mcp.json'), '{"mcpServers":{}}');
  git('init', '-qb', 'develop'); git('config', 'user.name', 'T'); git('config', 'user.email', 't@example.invalid'); git('add', '.mcp.json'); git('commit', '-qm', 'base');
  const dir = path.join(root, 'openspec/changes/kan-1-x'), draft = () => { fs.mkdirSync(path.join(dir, 'specs'), { recursive: true }); fs.writeFileSync(path.join(dir, 'proposal.md'), 'x'); };
  const engine = new Engine({ root, dataDir, query });
  const stopped = () => { engine.start('KAN-1'); engine.stop('KAN-1'); };
  return { root, dataDir, git, dir, draft, engine, stopped };
}
const idle = async function* ({ options }) { await new Promise((_, stop) => options.abortController.signal.addEventListener('abort', () => stop(new Error('aborted')))); };

test('a stopped run resets when its files were removed by hand', async t => {
  const { engine, dir, draft, stopped, dataDir, git } = setup(t, idle);
  stopped();
  await engine.syncWithFiles();
  assert.ok(engine.runs['KAN-1'], 'a run that never wrote files can still continue');
  draft(); await engine.syncWithFiles();
  assert.ok(engine.runs['KAN-1']);
  fs.rmSync(path.join(dir, 'proposal.md')); git('branch', 'KAN-1'); await engine.syncWithFiles();
  assert.ok(engine.runs['KAN-1'], 'a branch still holds work');
  git('branch', '-D', 'KAN-1'); await engine.syncWithFiles(); // empty folders are left, as Git leaves them
  assert.equal(engine.runs['KAN-1'], undefined);
  assert.equal(fs.existsSync(path.join(dataDir, 'KAN-1.json')), false);
});

test('a finished run resets only when its work is gone from Git', async t => {
  const { engine, root, dataDir, git } = setup(t, idle);
  const sha = () => execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const archive = path.join(root, 'openspec/changes/archive/2026-01-01-kan-1-x');
  const done = commit => { engine.start('KAN-1'); engine.stop('KAN-1'); Object.assign(engine.runs['KAN-1'], { state: 'done', change: 'kan-1-x', result: { commit: commit && { id: commit } } }); };
  const kept = async why => { await engine.syncWithFiles(); assert.ok(engine.runs['KAN-1'], why); };
  const gone = async why => { await engine.syncWithFiles(); assert.equal(engine.runs['KAN-1'], undefined, why); assert.equal(fs.existsSync(path.join(dataDir, 'KAN-1.json')), false); };
  const build = () => { git('switch', '-qc', 'KAN-1'); fs.mkdirSync(archive, { recursive: true }); fs.writeFileSync(path.join(archive, 'proposal.md'), 'x'); git('add', 'openspec'); git('commit', '-qm', 'KAN-1: Hello'); return sha(); };

  let id = build(); done(id);
  await kept('the spec is archived here');
  git('switch', '-q', 'develop');
  await kept('the work is on its own branch, not merged yet');
  git('branch', '-D', 'KAN-1'); fs.mkdirSync(archive, { recursive: true }); // Git leaves empty folders behind
  await gone('the branch was deleted without merging');

  id = build(); done(id);
  git('switch', '-q', 'develop'); git('merge', '-q', '--squash', 'KAN-1'); git('commit', '-qm', 'KAN-1: Hello (#1)'); git('branch', '-D', 'KAN-1');
  await kept('squash merged');
  git('revert', '--no-edit', 'HEAD');
  await gone('the merge was reverted');

  done(null);
  await gone('finished without saving, and nothing is left');
});

test('reset deletes a draft only when asked, and never files that are in Git', async t => {
  const { engine, dir, draft, stopped, git } = setup(t, idle);
  draft(); engine.start('KAN-1');
  await assert.rejects(engine.reset('KAN-1', true), /Stop the run first/);
  engine.stop('KAN-1');
  await engine.reset('KAN-1', false);
  assert.ok(fs.existsSync(dir));
  stopped(); git('add', '.'); 
  await assert.rejects(engine.reset('KAN-1', true), /already in Git/);
  assert.ok(fs.existsSync(dir));
  git('rm', '-rq', '--cached', 'openspec');
  await engine.reset('KAN-1', true);
  assert.equal(fs.existsSync(dir), false);
});

test('the chosen models are used for the coordinator and each agent', async t => {
  const seen = [];
  const { engine, dataDir, root } = setup(t, async function* ({ options }) {
    seen.push(options.model);
    for (const model of ['opus', undefined]) {
      const r = await options.hooks.PreToolUse[0].hooks[0]({ tool_name: 'Agent', tool_input: { subagent_type: 'analyst', prompt: 'p', model }, cwd: root });
      seen.push(r.hookSpecificOutput.updatedInput.model);
    }
    engine.models.set('analyst', '');
    const r = await options.hooks.PreToolUse[0].hooks[0]({ tool_name: 'Agent', tool_input: { subagent_type: 'analyst', prompt: 'p', model: 'opus' }, cwd: root });
    seen.push(r.hookSpecificOutput.updatedInput.model);
  });
  engine.models.set('coordinator', 'sonnet'); engine.models.set('analyst', 'haiku');
  assert.throws(() => engine.models.set('analyst', 'gpt'), /Unknown model/);
  assert.equal(new Engine({ root, dataDir }).models.chosen.analyst, 'haiku', 'the choice survives a restart');
  engine.start('KAN-1');
  for (let i = 0; i < 300 && engine.runs['KAN-1'].state === 'running'; i++) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(seen, ['sonnet', 'haiku', 'haiku', 'opus'], 'without a choice on the page, the model picked by ticket size is kept');
});

test('tickets: one load at a time, and a changed Jira site is found again', async t => {
  const { dataDir, root } = setup(t, idle), calls = [];
  const link = { connect: async () => ({ models: [] }), call: async (tool, a) => {
    calls.push(a.cloudId || 'site');
    if (!a.cloudId) return '[{"id":"wiki","scopes":["read:page:confluence"]},{"id":"new","scopes":["read:jira-work"]}]';
    if (a.cloudId === 'old') throw new Error('gone');
    return '{"issues":{"nodes":[{"key":"KAN-1","fields":{"summary":"S"}}]}}';
  } };
  const tickets = new Tickets(root, dataDir, link);
  tickets.data.cloudId = 'old';
  await Promise.all([tickets.refresh(), tickets.refresh()]);
  assert.deepEqual(calls, ['old', 'site', 'new']);
  assert.equal(tickets.view().items[0].title, 'S');
  assert.equal(tickets.loading, false);
});
