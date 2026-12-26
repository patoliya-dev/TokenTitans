// Reads an OpenSpec change folder and runs small Git and OpenSpec checks.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const exec = (root, cmd, args) => new Promise(resolve =>
  execFile(cmd, args, { cwd: root, timeout: 30000, maxBuffer: 4e6 }, (error, stdout, stderr) =>
    resolve({ ok: !error, out: stdout.trimEnd(), err: (stderr || error?.message || '').trim() })));

export const changeDir = (root, name) => path.join(root, 'openspec/changes', name);

export function readChange(root, name) {
  const dir = changeDir(root, name);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.md')).sort()
    .map(f => ({ path: f, text: fs.readFileSync(path.join(dir, f), 'utf8') }));
}

/** Fingerprint of what the user approves. Ticked boxes in tasks.md do not change it. */
export function specHash(root, name) {
  const files = readChange(root, name);
  if (!files.length) return null;
  const h = createHash('sha256');
  for (const f of files) h.update(`${f.path}\0${f.text.replace(/^(\s*- )\[[ xX]\]/gm, '$1[ ]')}\0`);
  return h.digest('hex');
}

/** What a ticket has left in the workspace. Empty folders do not count. */
export async function leftovers(root, key) {
  const changes = path.join(root, 'openspec/changes'), prefix = `${key.toLowerCase()}-`;
  const folders = fs.existsSync(changes) ? fs.readdirSync(changes, { withFileTypes: true }).filter(d => d.isDirectory() && d.name.startsWith(prefix)).map(d => d.name) : [];
  const files = folders.flatMap(name => fs.readdirSync(path.join(changes, name), { recursive: true, withFileTypes: true })
    .filter(f => !f.isDirectory()).map(f => path.relative(root, path.join(f.parentPath, f.name))));
  const [tracked, branch] = await Promise.all([
    folders.length ? exec(root, 'git', ['ls-files', '--', ...folders.map(f => `openspec/changes/${f}`)]) : { ok: true, out: '' },
    exec(root, 'git', ['rev-parse', '--verify', '--quiet', `refs/heads/${key}`])]);
  return { folders, files, inGit: !tracked.ok || !!tracked.out, branch: branch.ok };
}

/** Whether a finished ticket's work is still in the repository: on any branch, also after a squash merge, and not reverted. */
export async function stillSaved(root, key, commit) {
  const archive = path.join(root, 'openspec/changes/archive'), name = new RegExp(`^(\\d{4}-\\d\\d-\\d\\d-)?${key.toLowerCase()}-`);
  if (fs.existsSync(archive) && fs.readdirSync(archive, { withFileTypes: true }).some(d => d.isDirectory() && name.test(d.name)
    && fs.readdirSync(path.join(archive, d.name), { recursive: true, withFileTypes: true }).some(f => !f.isDirectory()))) return true;
  const log = await exec(root, 'git', ['log', '--branches', '--remotes', 'HEAD', '--format=%H%x09%s']);
  if (!log.ok) return true; // unknown, so keep the run
  const found = log.out.split('\n').map(l => l.split('\t')).filter(([id, subject]) => (commit && id.startsWith(commit)) || subject?.startsWith(`${key}:`)).map(([id]) => id);
  for (const id of found) {
    const undone = await exec(root, 'git', ['log', '--branches', '--remotes', 'HEAD', '--format=%H', '-1', '--fixed-strings', `--grep=This reverts commit ${id}`]);
    if (!undone.ok || !undone.out) return true;
  }
  return false;
}

export function readTasks(root, name) {
  try {
    return [...fs.readFileSync(path.join(changeDir(root, name), 'tasks.md'), 'utf8').matchAll(/^\s*- \[([ xX])\] (.+)$/gm)]
      .map(m => ({ done: m[1] !== ' ', text: m[2] }));
  } catch { return []; }
}
