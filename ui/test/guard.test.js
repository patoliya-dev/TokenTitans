import assert from 'node:assert/strict';
import test from 'node:test';
import { decide } from '../lib/guard.js';

const root = '/repo', base = { root, cwd: root, key: 'KAN-4', branch: 'KAN-4', approved: false, commitApproved: false, jiraApproved: false, gateOpen: false };
const ok = { ...base, approved: true }, all = { ...ok, commitApproved: true, jiraApproved: true };
const bash = (command, ctx) => { const r = decide('Bash', { command }, ctx); return r.deny ? 'deny' : r; };
const use = (tool, input, ctx) => { const r = decide(tool, input, ctx); return r.deny ? 'deny' : r; };

test('before approval: only reading and spec files', () => {
  for (const c of ['git status --porcelain -uno', 'ls projects && node --version', 'openspec validate kan-4-x --strict 2>&1 | tail -5', 'find . -type f | xargs ls -l', "grep -rn 'git push' ."]) assert.equal(bash(c, base), 'allow', c);
  for (const c of ['npm test', 'node -e "1"', 'echo x > projects/a.js', 'python3 x.py', 'cat $(python3 x)', 'sed -i s/a/b/ f', 'find . -delete', 'ls | xargs rm']) assert.equal(bash(c, base), 'ask', c);
  assert.equal(bash('git switch -c KAN-4', base), 'deny');
  assert.equal(use('Write', { file_path: 'openspec/changes/kan-4-x/proposal.md' }, base), 'allow');
  assert.equal(use('Write', { file_path: '/repo/projects/a/app.js' }, base), 'deny');
  assert.equal(use('Agent', { subagent_type: 'analyst' }, base), 'allow');
  for (const a of ['developer', 'tester', 'reviewer', 'general-purpose']) assert.equal(use('Agent', { subagent_type: a }, base), 'deny');
});

test('harmless commands do not ask, and look-alikes still do', () => {
  for (const c of ['git branch --no-merged develop', 'git ls-tree -r --name-only KAN-4 -- projects', 'git stash list; git worktree list', 'wc -w openspec/changes/kan-4-x/{proposal,design}.md',
    'for f in a b; do cat $f; done', '{ git status; ls; }']) assert.equal(bash(c, base), 'allow', c);
  for (const c of ['git branch --no-merged develop -D x', 'git branch -D KAN-4', 'git stash', 'git stash drop', 'git worktree add x', 'find . {-delete,}', 'sed {-i,s/a/b/} f', '{rm,-rf,projects}', '{ rm -rf projects; }',
    'f() { rm -rf projects; }', 'for f in a; do rm $f; done', 'for f in $(rm x); do ls; done']) assert.equal(bash(c, base), 'ask', c);
  assert.equal(bash('mkdir -p projects/a/{src/{routes,services},test}', ok), 'allow');
  for (const c of ['git {push,origin}', 'openspec {archive,x}', 'npm {publish,x}', 'pkill node']) assert.equal(bash(c, all), 'ask', c);
});

test('after approval: build commands run, saving still needs its own approval', () => {
  for (const c of ['npm test --prefix projects/todo-api', 'git switch -c KAN-4', 'PORT=9 node src/server.js > /tmp/o.log 2>&1 &\nsleep 1; curl -s http://localhost:9/todos; kill $!']) assert.equal(bash(c, ok), 'allow', c);
  for (const c of ['git commit -m x', 'ls; git -C . commit -m x', 'openspec archive kan-4-x --yes', 'git push', 'echo $(git push)', 'timeout 5 git push', 'git reset --hard', 'npm publish']) assert.equal(bash(c, ok), 'deny', c);
  for (const c of ['curl https://example.com', 'curl http://localhost.evil.com', 'rm -rf projects', 'bash -c "git push"', 'npx thing', 'git switch main']) assert.equal(bash(c, ok), 'ask', c);
  assert.equal(use('Edit', { file_path: 'projects/a/app.js' }, ok), 'allow');
  for (const f of ['.claude/settings.json', 'ui/server.js', '../other', 'projects/../CLAUDE.md']) assert.equal(use('Edit', { file_path: f }, ok), 'ask', f);
  assert.equal(use('Read', { file_path: '.env' }, ok), 'deny');
});

test('commit and Jira need their own approval, on the right branch and ticket', () => {
  assert.equal(bash('git add projects openspec README.md && git commit -m "KAN-4: x"', all), 'allow');
  assert.equal(bash('git commit -m x', { ...all, branch: 'develop' }), 'deny');
  assert.equal(bash('git push', all), 'deny');
  const post = 'mcp__jira__addCommentToJiraIssue';
  assert.equal(use(post, { issueIdOrKey: 'KAN-4' }, ok), 'deny');
  assert.equal(use(post, { issueIdOrKey: 'KAN-4' }, all), 'allow');
  assert.equal(use(post, { issueIdOrKey: 'KAN-5' }, all), 'deny');
  assert.equal(use('mcp__jira__transitionJiraIssue', {}, all), 'deny');
  assert.equal(use('mcp__jira__getJiraIssue', {}, base), 'allow');
});

test('nothing runs while a request is open', () => assert.equal(use('Read', { file_path: 'a' }, { ...all, gateOpen: true }), 'deny'));
