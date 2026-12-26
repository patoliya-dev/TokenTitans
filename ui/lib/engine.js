// Runs /build-ticket through the Claude Agent SDK and turns its events into state for the UI.
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createSdkMcpServer, tool, query as sdkQuery } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { decide } from './guard.js';
import { changeDir, exec, leftovers, readChange, readTasks, specHash, stillSaved } from './spec.js';
import { Models } from './models.js';
import { UsageMeter, empty } from './usage.js';

export const KEY = /^[A-Z][A-Z0-9_]*-[0-9]+$/;
const STAGE = { analyst: 0, spec: 1, developer: 2, tester: 3, reviewer: 4, commit: 5, done: 6 };
const NAME = { analyst: 'Analyst', developer: 'Developer', tester: 'Tester', reviewer: 'Reviewer' };

const INSTRUCTIONS = `You are running inside the TokenTitans web UI. The user does not see your chat text, only what you send with the mcp__ui__ tools. The workflow in the build-ticket skill still applies in full. Where it says to show something, ask or stop for the user, do this instead:
- Agent returned NEEDS_CLARIFICATION, or a requirement question came up later: call ask_questions with every question.
- Step 2 (approval gate): call request_spec_approval.
- Anything BLOCKED, or a failed check in step 0: call report_blocked.
- Step 5: call request_commit_approval.
- End of step 6, also when nothing was authorised: call finish.
After each of these calls, end your turn at once. The user's decision arrives as the next user message, sent by the UI when the user presses a button; it is the user's explicit answer in this conversation. Never decide for the user.
Write every text for the UI in short, simple English with no Markdown. Start agents in the foreground (run_in_background: false), one at a time. The folder ui/ is this control panel; it is not part of any ticket, so tell the agents to ignore it.`;

// Variables of a surrounding Claude Code session must not leak into the runs.
export const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDECODE$|CLAUDE_|AI_AGENT)/.test(k)));
export const jiraServers = root => JSON.parse(fs.readFileSync(path.join(root, '.mcp.json'), 'utf8')).mcpServers;

const list = z.array(z.string());
const TOOLS = {
  ask_questions: ['Show the open questions to the user.', {
    questions: z.array(z.object({ question: z.string(), why: z.string().describe('Why it matters, one sentence'), options: list.max(4).describe('Suggested answers, may be empty') })).min(1).max(8) }],
  request_spec_approval: ['Ask the user to approve the current spec.', {
    change: z.string().describe('Folder name inside openspec/changes'), ticket_title: z.string(), summary: z.string().describe('1-2 sentences'),
    will_build: list, not_included: z.string(), criteria: z.array(z.object({ id: z.string(), text: z.string() })), risks: list, assumptions: list,
    what_changed: z.string().optional().describe('Only for a revised spec: what is different now') }],
  report_blocked: ['Tell the user why the work cannot continue.', {
    title: z.string().describe('The problem in a few words'), cause: z.string(), how_to_fix: list.describe('Steps for the user') }],
  request_commit_approval: ['Ask the user to authorise the commit and the Jira comment.', {
    summary: z.string(), tests_passed: z.number().int(), tests_total: z.number().int(), criteria: z.array(z.object({ id: z.string(), text: z.string(), passed: z.boolean() })),
    files: z.array(z.object({ path: z.string(), note: z.string() })), open_defects: list, risks: list, commit_message: z.string(), jira_comment: z.string() }],
  finish: ['Report the end of the run.', { summary: z.string(), left_undone: list }],
};

export class Engine extends EventEmitter {
  constructor({ root, dataDir, query = sdkQuery, model }) {
    super();
    Object.assign(this, { root, dataDir, query, runs: {}, live: {} });
    fs.mkdirSync(dataDir, { recursive: true });
    this.models = new Models(dataDir, model);
    for (const f of fs.readdirSync(dataDir).filter(f => f.endsWith('.json'))) {
      try {
        const run = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
        this.runs[run.key] = run;
        if (run.state === 'running' || run.gate?.type === 'permission') this.#halt(run, 'The UI server was restarted');
      } catch { console.error(`Skipped unreadable run file ${f}`); }
    }
  }

  /* ----- state helpers ----- */
  save(run) {
    const file = path.join(this.dataDir, `${run.key}.json`);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(run)); fs.renameSync(`${file}.tmp`, file);
    this.emit('change');
  }
  note(run, text, tone = '') { run.activity.push({ at: Date.now(), text, tone }); if (run.activity.length > 200) run.activity.shift(); }
  setGate(run, type, data) {
    run.gate = { id: randomUUID(), type, data, since: Date.now() };
    this.save(run);
  }
  #clearGate(run) {
    if (run.gate) run.waitedMs += Date.now() - run.gate.since;
    run.gate = null;
  }
  #halt(run, why, state = 'stopped') {
    this.#clearGate(run);
    run.state = state; run.endedAt = Date.now(); run.now = '';
    for (const a of run.agents) if (a.status === 'running') { a.status = 'stopped'; a.endedAt = Date.now(); }
    this.note(run, why, state === 'done' ? 'good' : '');
    this.save(run);
  }
  #get(key) { const run = this.runs[key]; if (!run) throw new Error('This ticket has no run.'); return run; }

  /* ----- user actions ----- */
  start(key, title = '') {
    if (!KEY.test(key)) throw new Error('That is not a valid ticket key.');
    const busy = Object.values(this.runs).find(r => ['running', 'waiting'].includes(r.state));
    if (busy) throw new Error(`${busy.key} is still in progress. Finish or stop it first.`);
    const run = { key, title, state: 'running', stage: 0, round: 1, failed: false, gate: null, change: null, sessionId: null, model: '',
      approval: { spec: null, version: 0, commit: false, jira: false }, posted: false, startedAt: Date.now(), endedAt: null, waitedMs: 0, idleMs: 0,
      coordinator: { tokens: empty() }, agents: [], activity: [], actions: [], now: 'Starting', result: null };
    this.runs[key] = run;
    this.note(run, `You started ${key}`);
    this.#turn(run, `/build-ticket ${key}`);
    return run;
  }

  stop(key) {
    const run = this.#get(key);
    if (!['running', 'waiting'].includes(run.state)) throw new Error('This run is not active.');
    const live = this.live[key];
    delete this.live[key];
    live?.abort.abort();
    for (const p of live?.asks || []) p.resolve({ behavior: 'deny', message: 'The user stopped the run.' });
    this.#halt(run, 'You stopped the run');
  }

  resume(key) {
    const run = this.#get(key);
    if (run.state !== 'stopped') throw new Error('Only a stopped run can continue.');
    const busy = Object.values(this.runs).find(r => ['running', 'waiting'].includes(r.state));
    if (busy) throw new Error(`${busy.key} is still in progress. Finish or stop it first.`);
    if (!run.sessionId) return this.start(key, run.title);
    run.idleMs += Date.now() - run.endedAt; run.endedAt = null;
    this.note(run, 'You continued the run');
    this.#turn(run, `The run was interrupted and the user pressed Continue. Check the real state of the files and the branch, then go on from the right step. If you were waiting for a user decision, ask for it again with the UI tool. Spec approval on record: ${this.approved(run) ? 'yes, for the current spec' : 'no'}.`);
  }

  /** Forgets a run. Deletes its draft spec only on request, and never anything that is in Git. */
  async reset(key, deleteDraft) {
    const run = this.#get(key);
    if (this.live[key] || ['running', 'waiting'].includes(run.state)) throw new Error('Stop the run first.');
    const left = await leftovers(this.root, key);
    if (deleteDraft && left.files.length) {
      if (left.inGit) throw new Error('The spec is already in Git, so it was not deleted. Remove it with Git if you want.');
      for (const f of left.folders) fs.rmSync(changeDir(this.root, f), { recursive: true });
    }
    this.#forget(key);
  }
  #forget(key) { delete this.runs[key]; fs.rmSync(path.join(this.dataDir, `${key}.json`), { force: true }); this.emit('change'); }

  /** A stopped or finished run whose work was removed by hand goes back to "Not started". */
  async syncWithFiles() {
    for (const run of Object.values(this.runs).filter(r => ['stopped', 'done'].includes(r.state))) {
      const { state } = run, left = await leftovers(this.root, run.key);
      if (left.files.length || left.branch) { run.hadFiles = true; continue; }
      if (state === 'done' && await stillSaved(this.root, run.key, run.result?.commit?.id)) continue;
      if ((run.hadFiles || run.change) && this.runs[run.key] === run && run.state === state) this.#forget(run.key);
    }
  }

  async answer(key, gateId, reply) {
    const run = this.#get(key), gate = run.gate;
    if (!gate || gate.id !== gateId) throw new Error('This request is no longer open.');
    const text = v => String(v ?? '').trim().slice(0, 8000);

    if (gate.type === 'permission') {
      const live = this.live[key], ask = live.asks.shift();
      if (reply.always) live.always.add(ask.id);
      this.note(run, reply.allow ? `You allowed: ${gate.data.title}` : `You refused: ${gate.data.title}`);
      this.#clearGate(run);
      run.state = 'running';
      ask.resolve(reply.allow ? { behavior: 'allow', updatedInput: ask.input } : { behavior: 'deny', message: text(reply.text) || 'The user refused this action.' });
      this.#nextAsk(run);
      return this.save(run);
    }
    if (this.live[key]) throw new Error('The agent is still finishing its step. Try again in a moment.');

    let prompt;
    if (gate.type === 'questions') {
      const answers = gate.data.questions.map((q, i) => ({ q: q.question, a: text(reply.answers?.[i]) }));
      if (answers.some(x => !x.a)) throw new Error('Answer every question.');
      run.approval.jira = !!reply.postToJira;
      for (const x of answers) this.note(run, `You answered: ${x.a}`);
      prompt = `The user's answers:\n${answers.map(x => `Q: ${x.q}\nA: ${x.a}`).join('\n')}\nPost the questions as one Jira comment: ${reply.postToJira ? 'yes' : 'no'}.\nContinue the workflow.`;
    } else if (gate.type === 'spec' && reply.approve) {
      if (specHash(this.root, run.change) !== gate.data.hash) throw new Error('The spec files changed after they were shown. Request changes, so the new version is shown.');
      run.approval.spec = gate.data.hash;
      this.note(run, 'You approved the spec', 'good');
      prompt = `The user pressed Approve for the spec openspec/changes/${run.change}/ as shown (version ${run.approval.version}). This is the user's explicit approval. Continue with step 3.`;
    } else if (gate.type === 'spec') {
      if (!text(reply.text)) throw new Error('Write what should change.');
      this.note(run, `You asked for a change: ${text(reply.text)}`);
      prompt = `The user did not approve the spec. They ask for this change:\n${text(reply.text)}`;
    } else if (gate.type === 'commit') {
      run.approval.commit = !!reply.commit; run.approval.jira = !!reply.jira; run.posted = false;
      this.note(run, reply.commit || reply.jira ? `You approved: ${[reply.commit && 'commit', reply.jira && 'Jira comment'].filter(Boolean).join(' and ')}` : 'You finished without saving');
      prompt = `The user's decision for step 6: archive the spec and commit: ${reply.commit ? 'yes' : 'no'}. Post the Jira comment: ${reply.jira ? 'yes' : 'no'}. Do only what is authorised, with the commit message and comment that were shown, then call finish.`;
    } else {
      this.note(run, text(reply.text) ? `You replied: ${text(reply.text)}` : 'You pressed Retry');
      prompt = text(reply.text) ? `The user replied:\n${text(reply.text)}\nContinue the workflow.` : 'The user says the problem is fixed. Check it again and continue the workflow.';
    }
    this.#clearGate(run);
    this.#turn(run, prompt);
  }

  approved(run) { return !!run.approval.spec && (specHash(this.root, run.change) ?? run.approval.spec) === run.approval.spec; }

  /* ----- tools the coordinator calls ----- */
  async uiTool(run, name, data) {
    const say = (text, isError) => ({ content: [{ type: 'text', text }], isError });
    const shown = 'Shown to the user. End your turn now.';
    if (run.gate) return say('Another request is already waiting for the user. End your turn now.', true);
    if (name === 'ask_questions') {
      this.note(run, `The agents have ${data.questions.length} question${data.questions.length > 1 ? 's' : ''}`);
      this.setGate(run, 'questions', data);
    }
    if (name === 'request_spec_approval') {
      const { change } = data;
      if (!/^[a-z0-9-]+$/.test(change) || !change.startsWith(`${run.key.toLowerCase()}-`)) return say(`The change name must start with ${run.key.toLowerCase()}-.`, true);
      const hash = specHash(this.root, change);
      if (!hash) return say('That change folder has no files.', true);
      const check = await exec(this.root, 'openspec', ['validate', change, '--type', 'change', '--strict', '--no-interactive']);
      if (!check.ok) return say(`Validation failed, so it was not shown to the user:\n${check.out}\n${check.err}`, true);
      const dirty = await exec(this.root, 'git', ['status', '--porcelain', '--', 'projects', 'README.md']);
      run.change = change; run.stage = STAGE.spec; run.title ||= data.ticket_title;
      run.approval.version++;
      this.note(run, 'The spec is ready and passed validation', 'good');
      this.setGate(run, 'spec', { ...data, hash, version: run.approval.version, tasks: readTasks(this.root, change).map(t => t.text), earlyChanges: dirty.out });
    }
    if (name === 'report_blocked') { this.note(run, `Blocked: ${data.title}`, 'bad'); this.setGate(run, 'blocked', data); }
    if (name === 'request_commit_approval') {
      if (!this.approved(run)) return say('The current spec is not approved. Call request_spec_approval first.', true);
      const [diff, fresh, branch] = await Promise.all([exec(this.root, 'git', ['diff', '--stat', 'HEAD', '--', 'projects', 'openspec', 'README.md']),
        exec(this.root, 'git', ['ls-files', '--others', '--exclude-standard', '--', 'projects', 'openspec']), exec(this.root, 'git', ['branch', '--show-current'])]);
      run.stage = STAGE.commit;
      this.setGate(run, 'commit', { ...data, branch: branch.out, git: [diff.out, ...fresh.out.split('\n').filter(Boolean).map(f => `new file: ${f}`)].join('\n').trim() });
    }
    if (name === 'finish') {
      let commit = null;
      if (run.approval.commit) {
        const log = await exec(this.root, 'git', ['log', '-1', '--format=%h%x09%ct%x09%s', run.key]);
        const [id, time, subject] = log.out.split('\t');
        if (log.ok && subject?.startsWith(run.key) && time * 1000 >= run.startedAt - 1000) commit = { id, subject };
      }
      run.result = { ...data, commit, commitWanted: run.approval.commit, jira: run.posted, jiraWanted: run.approval.jira };
      if (commit) this.note(run, `Committed ${commit.id} on branch ${run.key}`, 'good');
      this.save(run);
    }
    return say(shown);
  }

  /* ----- one turn of the coordinator ----- */
  async #turn(run, prompt) {
    const live = this.live[run.key] = { abort: new AbortController(), asks: [], always: new Set(), tasks: new Map(), meter: new UsageMeter(), pendingComment: null, transcripts: new Set() };
    const current = () => this.live[run.key] === live;
    run.state = 'running'; run.now = 'Starting';
    this.save(run);
    let lastText = '', error = '', close;
    const closed = new Promise(r => { close = r; });
    // The input stays open until the turn and its background agents have ended.
    const input = async function* () {
      yield { type: 'user', message: { role: 'user', content: prompt }, parent_tool_use_id: null };
      await closed;
    };
    const ticker = setInterval(() => { if (run.stage >= 2) this.emit('change'); }, 3000);
    let idle;
    try {
      const uiServer = createSdkMcpServer({ name: 'ui', alwaysLoad: true, tools: Object.entries(TOOLS).map(([name, [about, shape]]) =>
        tool(name, about, shape, args => this.uiTool(run, name, args))) });
      const stream = this.query({ prompt: input(), options: {
        cwd: this.root, env: cleanEnv(), abortController: live.abort, ...(this.models.chosen.coordinator && { model: this.models.chosen.coordinator }), ...(run.sessionId && { resume: run.sessionId }),
        settingSources: ['project', 'local'], strictMcpConfig: true, mcpServers: { ...jiraServers(this.root), ui: uiServer },
        systemPrompt: { type: 'preset', preset: 'claude_code', append: INSTRUCTIONS }, permissionMode: 'default',
        disallowedTools: ['AskUserQuestion', 'EnterPlanMode', 'ExitPlanMode', 'EnterWorktree', 'CronCreate', 'ScheduleWakeup', 'WebSearch', 'WebFetch'],
        hooks: { PreToolUse: [{ hooks: [i => this.#before(run, live, i)] }], SubagentStop: [{ hooks: [async i => { this.#agentText(run, live, i); return {}; }] }],
          Stop: [{ hooks: [async i => { live.transcripts.add(i.transcript_path); return {}; }] }] },
        canUseTool: (name, toolInput, o) => this.#ask(run, live, name, toolInput, o),
      } });
      for await (const m of stream) {
        if (!current()) break;
        clearTimeout(idle);
        if (m.type === 'assistant' && !m.parent_tool_use_id) lastText = m.message.content.filter(c => c.type === 'text').map(c => c.text).join('\n') || lastText;
        if (m.type === 'assistant' && m.error) error = m.error;
        if (m.type === 'result') {
          if (m.is_error) error = m.result || m.errors?.join('\n') || m.subtype; else error = '';
          const busy = [...live.tasks.values()].some(a => a.status === 'running');
          if (!busy || m.is_error) idle = setTimeout(close, 1500); // a finished background agent may still start another turn
        }
        this.#event(run, live, m);
        this.save(run);
      }
    } catch (e) { error = e.message; } finally { clearInterval(ticker); clearTimeout(idle); close(); }
    if (!current()) return;
    for (const f of live.transcripts) live.meter.reconcile(f);
    delete this.live[run.key];
    if (run.result) { run.stage = STAGE.done; return this.#halt(run, `${run.key} is finished`, 'done'); }
    run.state = 'waiting'; run.now = '';
    for (const a of run.agents) if (a.status === 'running') { a.status = 'stopped'; a.endedAt = Date.now(); }
    if (!run.gate) this.setGate(run, error ? 'error' : 'message', { text: error || lastText || 'The agent stopped without a message.' });
    this.save(run);
  }

  #event(run, live, m) {
    if (m.type === 'system' && m.subtype === 'init') {
      run.sessionId = m.session_id; run.model = m.model;
      const jira = m.mcp_servers.find(s => s.name === 'jira');
      if (jira && !['connected', 'pending'].includes(jira.status)) this.note(run, 'Jira is not connected. Run claude, then /mcp, and sign in.', 'bad');
    }
    if (m.type === 'system' && m.subtype === 'task_started' && (NAME[m.subagent_type] || live.known?.[m.task_id])) {
      const type = m.subagent_type || live.known[m.task_id];
      (live.known ||= {})[m.task_id] = type;
      if (type === 'developer' && run.failed) run.round++;
      const row = { id: m.task_id, use: m.tool_use_id, type, name: NAME[type], status: 'running', startedAt: Date.now(), endedAt: null, tools: 0, tokens: empty(), result: '' };
      run.agents.push(row); live.tasks.set(m.task_id, row);
      Object.assign(run, { stage: STAGE[type], failed: false, actions: [], now: 'Starting' });
      this.note(run, `${NAME[type]} started`);
    }
    if (m.type === 'system' && m.subtype === 'task_notification') this.#agentEnd(run, live, m.task_id, m.status);
    if (m.type === 'system' && m.subtype === 'task_updated' && ['completed', 'failed', 'killed'].includes(m.patch.status)) this.#agentEnd(run, live, m.task_id, m.patch.status);
    if (m.type === 'assistant') {
      const row = live.tasks.get(m.agent_id) || [...live.tasks.values()].findLast(a => m.parent_tool_use_id && a.use === m.parent_tool_use_id);
      if (m.message.model && !m.message.model.startsWith('<')) (row || run.coordinator).model = m.message.model;
      live.meter.add(row || run.coordinator, m.message);
      for (const c of m.message.content) if (c.type === 'tool_use') {
        if (row) row.tools++;
        const text = describe(c.name, c.input, this.root);
        if (!text) continue;
        run.now = text; run.actions.push({ at: Date.now(), who: row?.name || 'Coordinator', text });
        if (run.actions.length > 40) run.actions.shift();
      }
    }
    if (m.type === 'user' && Array.isArray(m.message.content)) for (const c of m.message.content) {
      if (c.type === 'tool_result' && c.tool_use_id === live.pendingComment) {
        live.pendingComment = null;
        if (c.is_error) this.note(run, 'The Jira comment failed', 'bad');
        else { run.posted = true; this.note(run, 'Comment posted to Jira', 'good'); }
        run.approval.jira = false;
      }
    }
  }

  #agentText(run, live, i) {
    if (i.agent_transcript_path) { live.transcripts.add(i.agent_transcript_path); live.meter.reconcile(i.agent_transcript_path); }
    const row = live.tasks.get(i.agent_id);
    if (!row || !i.last_assistant_message) return;
    row.result = i.last_assistant_message.match(/^\W*Status:\W*([A-Z_]+)/m)?.[1] || '';
    row.report = i.last_assistant_message.slice(0, 12000);
  }

  #agentEnd(run, live, id, status) {
    const row = live.tasks.get(id);
    if (!row || row.status !== 'running') return;
    if (row.type === 'analyst') leftovers(this.root, run.key).then(l => { if (l.files.length) run.hadFiles = true; });
    row.status = status === 'completed' ? 'done' : 'stopped'; row.endedAt = Date.now();
    run.failed = ['FAILED', 'CHANGES_REQUESTED'].includes(row.result);
    const said = { READY_FOR_APPROVAL: 'finished the spec', NEEDS_CLARIFICATION: 'needs answers', DONE: 'finished', PASSED: 'says all tests pass', APPROVED: 'approved the change',
      FAILED: 'found defects', CHANGES_REQUESTED: 'asked for fixes', BLOCKED: 'is blocked', ANALYSIS_FAILED: 'could not finish' }[row.result] || (row.status === 'done' ? 'finished' : 'stopped');
    this.note(run, `${row.name} ${said}`, run.failed || ['BLOCKED', 'ANALYSIS_FAILED'].includes(row.result) ? 'bad' : ['DONE', 'PASSED', 'APPROVED', 'READY_FOR_APPROVAL'].includes(row.result) ? 'good' : '');
    run.now = 'Choosing the next step'; run.actions = [];
  }

  /* ----- permissions ----- */
  async #before(run, live, i) {
    const out = (permissionDecision, permissionDecisionReason, extra) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason, ...extra } });
    try {
      if (this.live[run.key] !== live) return out('deny', 'The run was stopped.');
      const branch = i.tool_name === 'Bash' && /\bcommit\b/.test(i.tool_input.command) ? (await exec(this.root, 'git', ['branch', '--show-current'])).out : '';
      const verdict = decide(i.tool_name, i.tool_input, { root: this.root, cwd: i.cwd, key: run.key, branch, approved: this.approved(run),
        commitApproved: run.approval.commit, jiraApproved: run.approval.jira && !live.pendingComment, gateOpen: run.gate && run.gate.type !== 'permission' });
      if (verdict.deny) return out('deny', verdict.deny);
      if (i.tool_name === 'mcp__jira__addCommentToJiraIssue') live.pendingComment = i.tool_use_id;
      if (NAME[i.tool_input?.subagent_type]) {
        const updatedInput = i.tool_input, chosen = this.models.chosen[i.tool_input.subagent_type];
        return out('allow', 'Allowed by the workflow rules', { updatedInput: chosen ? { ...updatedInput, model: chosen } : updatedInput });
      }
      return verdict === 'allow' ? out('allow', 'Allowed by the workflow rules') : {};
    } catch (e) { return out('deny', `The permission check failed: ${e.message}`); }
  }

  #ask(run, live, name, input, { signal }) {
    const id = `${name}:${JSON.stringify(input)}`;
    if (live.always.has(id)) return Promise.resolve({ behavior: 'allow', updatedInput: input });
    return new Promise(resolve => {
      const ask = { id, name, input, resolve };
      live.asks.push(ask);
      signal?.addEventListener('abort', () => {
        const at = live.asks.indexOf(ask);
        if (at < 0) return;
        live.asks.splice(at, 1);
        if (at === 0 && run.gate?.type === 'permission') { this.#clearGate(run); run.state = 'running'; this.#nextAsk(run); this.save(run); }
        resolve({ behavior: 'deny', message: 'Cancelled' });
      });
      this.#nextAsk(run);
    });
  }
  #nextAsk(run) {
    const ask = this.live[run.key]?.asks[0];
    if (!ask || run.gate) return;
    run.state = 'waiting';
    this.setGate(run, 'permission', { title: describe(ask.name, ask.input, this.root) || ask.name, tool: ask.name,
      detail: ask.input.command || ask.input.file_path || JSON.stringify(ask.input, null, 2) });
  }

  view() {
    return Object.fromEntries(Object.entries(this.runs).map(([k, r]) => [k, { ...r, agents: r.agents.map(({ report, use, ...a }) => a),
      tasks: r.change && r.stage >= 2 && r.stage < 6 ? readTasks(this.root, r.change) : [], busy: !!this.live[k] }]));
  }
  specFiles(key) { const r = this.#get(key); return r.change ? readChange(this.root, r.change) : []; }
  reports(key) { return this.#get(key).agents.map(a => ({ name: a.name, text: a.report || '' })); }
}

/** One plain line about a tool call. */
export function describe(name, input = {}, root = '') {
  const file = f => String(f || '').replace(`${root}/`, '');
  if (name === 'Read') return `Reading ${file(input.file_path)}`;
  if (name === 'Write') return `Writing ${file(input.file_path)}`;
  if (name === 'Edit') return `Editing ${file(input.file_path)}`;
  if (name === 'Grep' || name === 'Glob') return `Searching for ${input.pattern}`;
  if (name === 'Bash') return input.description || `Running ${String(input.command).slice(0, 80)}`;
  if (name === 'Agent' || name === 'Task') return `Starting the ${input.subagent_type}`;
  if (name === 'SendMessage') return 'Continuing an agent';
  if (name === 'Skill') return `Using the ${input.skill} guide`;
  if (name === 'mcp__jira__addCommentToJiraIssue') return 'Posting the Jira comment';
  if (name.startsWith('mcp__jira__')) return 'Reading Jira';
  if (name.startsWith('mcp__ui__') || name === 'ToolSearch') return '';
  return `Using ${name}`;
}
