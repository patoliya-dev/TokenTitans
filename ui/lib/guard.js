// Decides what an agent may do without asking. Returns 'allow', 'ask' or { deny: reason }.
// This is a guard rail for the workflow's approval rules, not a security sandbox.
import path from 'node:path';

const READ_ONLY = new Set(['ls', 'cat', 'head', 'tail', 'grep', 'rg', 'wc', 'sort', 'uniq', 'cut', 'tr', 'diff', 'pwd', 'echo', 'printf',
  'true', 'false', 'test', '[', '[[', 'cd', 'which', 'date', 'basename', 'dirname', 'realpath', 'stat', 'file', 'sleep', 'jq', 'find', 'sed', 'awk',
  'read', 'export', 'set', 'wait', 'exit', 'lsof', 'ss', 'command', 'type', 'for', 'seq', 'break', 'continue', 'return', 'unset', 'pgrep']);
const BUILD = new Set(['node', 'npm', 'mkdir', 'mktemp', 'touch', 'trap']);
const BRACES_OK = new Set(['ls', 'cat', 'head', 'tail', 'wc', 'grep', 'diff', 'echo', 'mkdir', 'touch']); // no argument of these can do harm
const GIT_READ = new Set(['ls-tree', 'status', 'diff', 'log', 'show', 'rev-parse', 'ls-files', 'blame', 'grep', '--version', 'check-ignore']);
const GIT_NEVER = new Set(['push', 'merge', 'rebase', 'clean', 'reset']);
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', 'time', 'fi', 'done', '{', '}']);
const JIRA_READ = /^mcp__jira__(get|search|fetch|lookup|atlassianUserInfo)/;

const inside = (root, file) => { const r = path.relative(root, file); return r !== '..' && !r.startsWith('../') && !path.isAbsolute(r); };

/** Splits a shell command into simple commands, each a list of words. */
export function segments(command) {
  return command
    .replace(/<<-?\s*(['"])(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?=\n|$)/g, '')  // quoted here-documents are plain text
    .replace(/\\\n/g, ' ')
    .replace(/'[^']*'/g, m => (/^'[\w./:=@-]*'$/.test(m) ? m.slice(1, -1) : 'QUOTED'))
    .replace(/"((?:[^"\\]|\\.)*)"/g, (_, s) => (/\$\(|`/.test(s) ? s : /^[\w./:=@$-]*$/.test(s) ? s : 'QUOTED'))
    .replace(/\d?>&\d|&>/g, m => (m === '&>' ? '>' : ''))
    .split(/\$\(|[`;\n|&()]+/)
    .map(s => s.trim().split(/\s+/).filter(Boolean))
    .map(words => {
      while (words.length && (KEYWORDS.has(words[0]) || /^\w+=/.test(words[0]))) words.shift();
      return words;
    })
    .filter(w => w.length);
}

function checkSegment(words, ctx) {
  const [program, ...args] = words;
  if (program === 'xargs' || program === 'timeout') { // judge the command they start
    const at = args.findIndex(a => /^[a-z]/.test(a));
    return at < 0 ? 'ask' : checkSegment(args.slice(at), ctx);
  }
  for (const m of words.join(' ').matchAll(/>+\s*(\S+)/g)) {
    const target = m[1];
    if (target === '/dev/null') continue;
    if (!ctx.approved || !(target.startsWith('/tmp/') || target.startsWith('$'))) return 'ask';
  }
  // Brace expansion can hide an option, as in `find . {-delete,}`.
  if (words.some(w => w !== '{}' && /(^|[^$])\{/.test(w)) && !BRACES_OK.has(program)) return 'ask';
  if (program === 'git') {
    const rest = [...args];
    while (rest[0] === '-C' || rest[0] === '-c') rest.splice(0, 2);
    while (rest[0]?.startsWith('--no-')) rest.shift();
    const sub = rest[0];
    if (GIT_NEVER.has(sub)) return { deny: `git ${sub} is not part of this workflow.` };
    if (sub === 'commit') {
      if (!ctx.commitApproved) return { deny: 'The user has not authorised a commit. Call request_commit_approval first.' };
      if (ctx.branch !== ctx.key) return { deny: `Commit only on the branch ${ctx.key}.` };
      return 'allow';
    }
    if (GIT_READ.has(sub)) return 'allow';
    if (['stash', 'worktree'].includes(sub)) return rest.length === 2 && rest[1] === 'list' ? 'allow' : 'ask';
    if (sub === 'branch' && ['--merged', '--no-merged'].includes(rest[1])) return rest.slice(2).every(a => /^[\w./]/.test(a)) ? 'allow' : 'ask';
    if (sub === 'branch') return rest.slice(1).every(a => ['--show-current', '--list', '-a', '-v'].includes(a) || a === ctx.key) && rest.length > 1 && rest[1].startsWith('-') ? 'allow' : 'ask';
    if (['switch', 'checkout', 'add'].includes(sub)) {
      if (!ctx.approved) return { deny: 'The user has not approved the spec yet.' };
      if (sub === 'add') return 'allow';
      return sub === 'switch' && rest.at(-1) === ctx.key ? 'allow' : 'ask';
    }
    return 'ask';
  }
  if (program === 'openspec') {
    if (args[0] === 'archive' && !ctx.commitApproved) return { deny: 'Archive the spec only after the user authorises the commit.' };
    return ['init', 'update', 'config'].includes(args[0]) ? 'ask' : 'allow';
  }
  if (program === 'curl') {
    const urls = args.filter(a => /^https?:|^\w[\w.-]*\.\w+\//.test(a));
    return ctx.approved && urls.every(u => /^https?:\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(u)) ? 'allow' : 'ask';
  }
  if (program === 'find') return args.some(a => /^-(delete|exec|execdir|ok|fprint)/.test(a)) ? 'ask' : 'allow';
  if (program === 'sed' && args.some(a => /^(-[a-zA-Z]*i|--in-place)/.test(a))) return 'ask';
  if (program === 'awk' && args.some(a => /QUOTED/.test(a)) && /system\s*\(/.test(ctx.raw)) return 'ask';
  if (READ_ONLY.has(program)) return 'allow';
  if (program === 'node' && args.length === 1 && ['--version', '-v'].includes(args[0])) return 'allow';
  if (ctx.approved && program === 'kill') return args.every(a => /^(-\w+|\$\w+|\$!|%\d+)$/.test(a)) ? 'allow' : 'ask';
  if (ctx.approved && BUILD.has(program)) {
    if (program === 'npm' && args.includes('publish')) return { deny: 'Publishing is not part of this workflow.' };
    return 'allow';
  }
  return 'ask';
}

export function decide(tool, input, ctx) {
  if (tool.startsWith('mcp__ui__')) return 'allow';
  if (ctx.gateOpen) return { deny: 'The UI is showing your request to the user. End your turn now and wait for the answer.' };

  if (tool === 'Agent' || tool === 'Task') {
    const type = input.subagent_type;
    if (!['analyst', 'developer', 'tester', 'reviewer'].includes(type)) return { deny: 'Use only the analyst, developer, tester and reviewer agents.' };
    if (type !== 'analyst' && !ctx.approved) return { deny: 'The user has not approved the current spec. Call request_spec_approval first.' };
    return 'allow';
  }
  if (['Write', 'Edit', 'NotebookEdit'].includes(tool)) {
    const file = path.resolve(ctx.cwd || ctx.root, input.file_path || input.notebook_path || '');
    if (!inside(ctx.root, file)) return ctx.approved && file.startsWith('/tmp/') ? 'allow' : 'ask';
    const top = path.relative(ctx.root, file).split(path.sep);
    if (top[0] === 'openspec' && top[1] === 'changes') return 'allow';
    if (!ctx.approved) return { deny: 'No application file may change before the user approves the spec.' };
    return top[0] === 'projects' || file === path.join(ctx.root, 'README.md') ? 'allow' : 'ask';
  }
  if (tool.startsWith('mcp__jira__')) {
    if (JIRA_READ.test(tool)) return 'allow';
    if (tool === 'mcp__jira__addCommentToJiraIssue') {
      if (input.issueIdOrKey !== ctx.key) return { deny: `Comment only on ${ctx.key}.` };
      return ctx.jiraApproved ? 'allow' : { deny: 'The user has not authorised this Jira comment.' };
    }
    return { deny: 'This workflow does not change Jira issues.' };
  }
  if (tool === 'Bash') {
    const command = String(input.command || '');
    const results = segments(command).map(w => checkSegment(w, { ...ctx, raw: command }));
    return results.find(r => r.deny) || (results.every(r => r === 'allow') ? 'allow' : 'ask');
  }
  if (['Read', 'Grep', 'Glob'].includes(tool)) {
    const file = path.resolve(ctx.cwd || ctx.root, input.file_path || input.path || '.');
    if (/(^|\/)\.env(\.(?!example)|$)/.test(file)) return { deny: 'Secret files are not read by this workflow.' };
    return inside(ctx.root, file) || file.startsWith('/tmp/') ? 'allow' : 'ask';
  }
  if (['Skill', 'ToolSearch', 'SendMessage', 'TaskStop', 'TaskOutput', 'BashOutput', 'KillShell', 'TodoWrite'].includes(tool)) return 'allow';
  return 'ask';
}
