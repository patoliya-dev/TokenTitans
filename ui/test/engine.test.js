// Drives the engine with a fake SDK stream in a temporary Git repo. No model is called.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Engine } from '../lib/engine.js';

const until = async (check, what) => { for (let i = 0; i < 1000; i++) { if (check()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail(`Timed out: ${what}`); };
const SPEC = '# T\n\n## Purpose\nThis capability exists only to test the control panel engine end to end.\n\n## ADDED Requirements\n### Requirement: Greeting\nThe app SHALL greet.\n\n#### Scenario: Greets (AC1)\n- **WHEN** it starts\n- **THEN** it says hello\n';

test('a full run: questions, changed spec, approval, defects, permission, commit', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-ui-')), dataDir = path.join(root, '.runs');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), s); };
  write('.mcp.json', '{"mcpServers":{}}'); write('.gitignore', '.runs/\n');
  write('openspec/config.yaml', 'schema: spec-driven\n');
  git('init', '-qb', 'develop'); git('config', 'user.name', 'T'); git('config', 'user.email', 't@example.invalid'); git('add', '.'); git('commit', '-qm', 'base');

  let engine, run, n = 0;
  const prompts = [];
  // Each user decision starts one turn; `steps` holds what the fake coordinator does in it.
  const steps = [];
  const query = ({ prompt, options }) => (async function* () {
    const { value } = await prompt[Symbol.asyncIterator]().next();
    prompts.push(value.message.content);
    yield { type: 'system', subtype: 'init', session_id: 's1', model: 'fake', mcp_servers: [] };
    const hook = async (tool_name, tool_input) => (await options.hooks.PreToolUse[0].hooks[0]({ tool_name, tool_input, tool_use_id: `u${++n}`, cwd: root })).hookSpecificOutput?.permissionDecision ?? 'ask';
    const agent = async function* (type, result) {
      assert.equal(await hook('Agent', { subagent_type: type }), 'allow', `${type} may start`);
      const id = `a${++n}`, use = `use${n}`, file = path.join(root, '.runs', `${id}.jsonl`);
      yield { type: 'system', subtype: 'task_started', task_id: id, tool_use_id: use, subagent_type: type };
      yield { type: 'assistant', parent_tool_use_id: use, message: { id: `m${n}`, content: [{ type: 'tool_use', id: 'x', name: 'Read', input: { file_path: `${root}/a.js` } }], usage: { input_tokens: 5, output_tokens: 1, cache_read_input_tokens: 100, cache_creation_input_tokens: 10 } } };
      fs.writeFileSync(file, `${JSON.stringify({ message: { id: `m${n}`, usage: { input_tokens: 5, output_tokens: 40, cache_read_input_tokens: 100, cache_creation_input_tokens: 10 } } })}\n`);
      await options.hooks.SubagentStop[0].hooks[0]({ agent_id: id, agent_transcript_path: file, last_assistant_message: `Status: ${result}` });
      yield { type: 'system', subtype: 'task_notification', task_id: id, status: 'completed' };
    };
    yield* steps.shift()({ hook, agent, options });
    yield { type: 'result', subtype: 'success', is_error: false };
  })();
  engine = new Engine({ root, dataDir, query });
  const gate = async type => { await until(() => run.gate?.type === type && !engine.live[run.key], `gate ${type}, now ${run.gate?.type} ${JSON.stringify(run.gate?.data)}`); return run.gate.id; };
  const specArgs = { change: 'kan-1-hello', ticket_title: 'Hello', summary: 's', will_build: [], not_included: '', criteria: [], risks: [], assumptions: [] };

  steps.push(async function* ({ hook, agent }) {
    assert.equal(await hook('Agent', { subagent_type: 'developer' }), 'deny');
    yield* agent('analyst', 'NEEDS_CLARIFICATION');
    await engine.uiTool(run, 'ask_questions', { questions: [{ question: 'Which language?', why: 'w', options: [] }] });
    assert.equal(await hook('Read', { file_path: 'a' }), 'deny');
  });
  run = engine.start('KAN-1');
  assert.throws(() => engine.start('KAN-2'), /still in progress/);
  let id = await gate('questions');
  assert.equal(run.agents[0].tokens.output, 40, 'final output count comes from the transcript');
  await assert.rejects(engine.answer('KAN-1', id, { answers: [''] }), /every question/);

  steps.push(async function* ({ agent }) {
    yield* agent('analyst', 'READY_FOR_APPROVAL');
    write('openspec/changes/kan-1-hello/proposal.md', '## Why\nBroken\n');
    assert.equal((await engine.uiTool(run, 'request_spec_approval', specArgs)).isError, true, 'an invalid spec is not shown');
    write('openspec/changes/kan-1-hello/proposal.md', '## Why\nThe app must greet people, because the ticket asks for a greeting.\n\n## What Changes\n- Greet\n');
    write('openspec/changes/kan-1-hello/specs/hello/spec.md', SPEC);
    write('openspec/changes/kan-1-hello/tasks.md', '## 1. A\n- [ ] 1.1 Greet and verify it\n');
    const shown = await engine.uiTool(run, 'request_spec_approval', specArgs);
    assert.ok(!shown.isError, shown.content[0].text);
  });
  await engine.answer('KAN-1', id, { answers: ['English'] });
  assert.match(prompts.at(-1) ?? '', /build-ticket|English/);
  id = await gate('spec');
  steps.push(async function* () { write('openspec/changes/kan-1-hello/design.md', 'More'); await engine.uiTool(run, 'request_spec_approval', { ...specArgs, what_changed: 'x' }); });
  await engine.answer('KAN-1', id, { text: 'Add a design' });
  id = await gate('spec');
  assert.equal(run.gate.data.version, 2);

  write('openspec/changes/kan-1-hello/design.md', 'Edited after it was shown');
  await assert.rejects(engine.answer('KAN-1', id, { approve: true }), /changed after/);
  write('openspec/changes/kan-1-hello/design.md', 'More');

  let decision;
  steps.push(async function* ({ hook, agent, options }) {
    git('switch', '-qc', 'KAN-1');
    yield* agent('developer', 'DONE');
    write('openspec/changes/kan-1-hello/tasks.md', '## 1. A\n- [x] 1.1 Greet and verify it\n'); // ticking keeps the approval
    yield* agent('tester', 'FAILED');
    yield* agent('developer', 'DONE'); yield* agent('tester', 'PASSED');
    decision = await options.canUseTool('Bash', { command: 'python3 x' }, {});
    yield* agent('reviewer', 'APPROVED');
    assert.equal(await hook('Bash', { command: 'git commit -m x' }), 'deny');
    write('projects/a.js', '1');
    await engine.uiTool(run, 'request_commit_approval', { summary: '', tests_passed: 1, tests_total: 1, criteria: [], files: [], open_defects: [], risks: [], commit_message: 'KAN-1: Hello', jira_comment: 'c' });
  });
  await engine.answer('KAN-1', id, { approve: true });
  await until(() => run.gate?.type === 'permission', 'permission');
  await engine.answer('KAN-1', run.gate.id, { allow: false, text: 'No python' });
  id = await gate('commit');
  assert.deepEqual([decision.behavior, decision.message, run.round], ['deny', 'No python', 2]);
  assert.match(run.gate.data.git, /projects\/a\.js/);

  steps.push(async function* ({ hook }) {
    assert.equal(await hook('mcp__jira__addCommentToJiraIssue', { issueIdOrKey: 'KAN-1' }), 'deny');
    assert.equal(await hook('Bash', { command: 'git commit -m "KAN-1: Hello"' }), 'allow');
    git('add', 'projects', 'openspec'); git('commit', '-qm', 'KAN-1: Hello');
    await engine.uiTool(run, 'finish', { summary: 'ok', left_undone: [] });
  });
  await engine.answer('KAN-1', id, { commit: true, jira: false });
  await until(() => run.state === 'done', 'done');
  assert.equal(run.result.commit.subject, 'KAN-1: Hello');
  assert.deepEqual([run.result.jira, run.stage, run.agents.length], [false, 6, 7]);

  // Stop, then a server restart while an agent is working.
  steps.push(async function* ({ agent, options }) {
    yield* agent('analyst', 'DONE');
    await new Promise((_, stop) => options.abortController.signal.addEventListener('abort', () => stop(new Error('aborted'))));
  });
  const second = engine.start('KAN-2');
  await until(() => second.agents[0]?.status === 'done', 'second run');
  const again = new Engine({ root, dataDir, query });
  assert.equal(again.runs['KAN-2'].state, 'stopped');
  assert.equal(again.runs['KAN-1'].state, 'done');
  engine.stop('KAN-2');
  assert.equal(second.state, 'stopped');

  steps.push(async function* () { await engine.uiTool(run, 'finish', { summary: 'ok', left_undone: [] }); });
  run = second;
  engine.resume('KAN-2');
  await until(() => second.state === 'done', 'continued run');
  assert.match(prompts.at(-1), /pressed Continue[\s\S]*Spec approval on record: no/);
});
