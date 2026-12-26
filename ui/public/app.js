const STAGES = ['Analyse', 'Approve spec', 'Build', 'Test', 'Review', 'Approve commit', 'Done'];
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view'), calm = matchMedia('(prefers-reduced-motion: reduce)');
let state = null, skew = 0, panelKey = '', homeKey = '', shownStage = -1, shownKey = '', failed = '';
const now = () => Date.now() + skew;
const routeKey = () => location.hash.match(/^#\/run\/([A-Z0-9_-]+)$/)?.[1];

/* ---------- Numbers ---------- */
const time = ms => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`; };
const num = n => n < 1000 ? String(n) : n < 1e6 ? `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)}k` : `${(n / 1e6).toFixed(2)}M`;
const agentMs = a => (a.endedAt || now()) - a.startedAt;
const sumTokens = r => [r.coordinator, ...r.agents].reduce((t, a) => { for (const k in t) t[k] += a.tokens[k]; return t; }, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
function times(r) {
  const waited = r.waitedMs + (r.gate ? now() - r.gate.since : 0);
  const work = (r.endedAt || now()) - r.startedAt - r.idleMs - waited;
  return { waited, work, coordinator: Math.max(0, work - r.agents.reduce((s, a) => s + agentMs(a), 0)) };
}

/* ---------- Server ---------- */
async function post(url, body = {}) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
}
const events = new EventSource('/api/events');
events.onmessage = e => { state = JSON.parse(e.data); skew = state.now - Date.now(); $('#conn').textContent = ''; render(); };
events.onerror = () => { $('#conn').textContent = 'Connection lost. Is the server running?'; };
async function refresh() {
  failed = '';
  try { await post('/api/tickets/refresh'); } catch (e) { failed = e.message; render(); }
}

/* ---------- Models ---------- */
const ROLES = { coordinator: 'Coordinator', analyst: 'Analyst', developer: 'Developer', tester: 'Tester', reviewer: 'Reviewer' };
const modelName = id => state.models.list.find(m => m.id === id || m.value === id)?.name || String(id || '').replace(/^claude-/, '').replace(/-\d{8}$/, '').replace(/^(\w)(\w*)-(\d+)-?(\d*)$/, (_, a, b, c, d) => `${a.toUpperCase()}${b} ${c}${d && `.${d}`}`);
const FALLBACK = ['opus', 'sonnet', 'haiku', 'fable'].map(value => ({ value, name: value[0].toUpperCase() + value.slice(1) }));
function modelsForm() {
  const { chosen, list, fallback } = state.models, choices = list.length ? list : FALLBACK;
  const first = r => r === 'coordinator' ? `Default${fallback ? ` (${modelName(fallback)})` : ''}` : 'Automatic (by ticket size)';
  return `<section class="models"><h2>Models</h2><p class="why">A change applies to the next agent that starts. An agent that is already working keeps its model.</p><div class="model-row">${Object.entries(ROLES).map(([r, name]) =>
    `<label>${name}<select data-role="${r}"><option value="">${esc(first(r))}</option>${choices.map(m => `<option value="${esc(m.value)}" ${[m.value, m.id].includes(chosen[r]) ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>`).join('')}</div></section>`;
}
function renderModels() {
  const box = $('#models'), key = JSON.stringify(state.models);
  if (box && box.dataset.v !== key && !box.contains(document.activeElement)) { box.innerHTML = modelsForm(); box.dataset.v = key; }
}

/* ---------- Status ---------- */
const LABEL = { running: ['run', 'Running'], waiting: ['wait', 'Needs you'], done: ['done', 'Done'], stopped: ['stop', 'Stopped'] };
const status = r => { const [id, label] = r ? LABEL[r.state] : ['idle', 'Not started']; return { id, label }; };
const GATE_TEXT = { questions: 'The agents have questions', spec: 'The spec is ready for your approval', blocked: 'The work is blocked', commit: 'Ready to commit, waiting for you',
  permission: 'An agent asks for permission', message: 'The agent stopped and needs a reply', error: 'The run hit an error' };

/* ---------- Home ---------- */
function renderHome() {
  const items = [...state.tickets.items], loading = state.tickets.loading;
  for (const r of Object.values(state.runs)) if (!items.some(t => t.key === r.key)) items.push({ key: r.key, title: r.title || r.key, type: 'Not in the open list', priority: '', status: '' });
  const order = { wait: 0, run: 1, stop: 2, idle: 3, done: 4 };
  items.sort((a, b) => order[status(state.runs[a.key]).id] - order[status(state.runs[b.key]).id]);
  const key = JSON.stringify([items, loading, failed, Object.values(state.runs).map(r => [r.key, r.state, r.stage, r.gate?.type])]);
  if (key === homeKey && $('.home')) return;
  homeKey = key; panelKey = ''; shownKey = '';
  const card = t => {
    const r = state.runs[t.key], s = status(r);
    const line = !r ? [t.type, t.priority && `${t.priority} priority`, t.status].filter(Boolean).join(', ')
      : r.gate ? GATE_TEXT[r.gate.type] : r.state === 'running' ? `Working: ${STAGES[r.stage]}` : r.state === 'done' ? `${time(times(r).work)} of work, ${num(sumTokens(r).output)} output tokens` : `Stopped at ${STAGES[r.stage]}`;
    const btn = r ? `<a class="btn ${s.id === 'wait' ? 'amber' : 'quiet'}" href="#/run/${t.key}">${s.id === 'wait' ? 'Answer' : 'Open'}</a>` : `<button class="btn" data-act="start" data-key="${esc(t.key)}" aria-label="Start ${esc(t.key)}">Start</button>`;
    const reset = r?.state === 'stopped' ? `<button class="btn quiet" data-act="reset" data-key="${esc(t.key)}" aria-label="Reset ${esc(t.key)}">Reset</button>` : '';
    const mini = r ? `<span class="mini" aria-hidden="true">${STAGES.map((_, i) => `<i class="${i < r.stage || r.state === 'done' ? 'ok' : i === r.stage ? 'now' : ''}"></i>`).join('')}</span>` : '';
    return `<li class="ticket ${s.id}"><span class="key">${esc(t.key)}</span><div class="t-main"><h2>${esc(t.title)}</h2><p>${esc(line)}</p>${mini}</div><span class="pill ${s.id}">${s.label}</span><div class="t-btns">${reset}${btn}</div></li>`;
  };
  const skeleton = '<li class="ticket skel" aria-hidden="true"><i></i><div class="t-main"><i></i><i></i></div><i></i><i></i></li>'.repeat(5);
  view.innerHTML = `<section class="home"><div class="home-head"><h1>Tickets</h1><button class="btn quiet" data-act="refresh" ${loading ? 'disabled' : ''}>${loading ? '<span class="spin" aria-hidden="true"></span>Loading from Jira' : 'Refresh from Jira'}</button></div>
    <p class="lead">Press Start on a ticket. The agents do the work and stop when they need you.</p>
    <div id="models"></div>
    ${failed ? `<p class="notice" role="alert">${esc(failed)}</p>` : ''}
    <ul class="tickets ${loading ? 'loading-list' : ''}" aria-busy="${loading}">${items.map(card).join('') + (loading && !state.tickets.at ? skeleton : '') || '<li class="empty">No open tickets found.</li>'}</ul></section>`;
}

/* ---------- Run page ---------- */
function runShell(r) {
  view.innerHTML = `<section class="run"><a class="back" href="#/">All tickets</a>
    <div class="run-head"><h1><span class="key">${esc(r.key)}</span> <span id="title"></span></h1><div class="head-side"><button class="link" data-act="stop" id="stop">Stop run</button><span id="pill" class="pill"></span></div></div>
    <div class="stats" id="stats"></div>
    <div class="rail" id="rail"><div class="line"><b></b></div><ol>${STAGES.map(s => `<li><span class="dot"></span><span class="name">${s}</span></li>`).join('')}</ol>
      <div class="token" aria-hidden="true"><span class="ring"></span><span class="face"></span></div></div>
    <p id="round" class="round" hidden></p>
    <div class="cols"><div id="panel" class="panel"></div><aside><h2>What happened</h2><ol id="feed" class="feed"></ol><details id="reports"><summary>Full agent reports</summary><div></div></details></aside></div>
    <section class="usage"><h2>Time and tokens for each agent</h2><div class="scroll"><table><thead><tr><th>Agent</th><th>Model</th><th>Status</th><th>Time</th><th>Input</th><th>Output</th><th>Read from cache</th></tr></thead><tbody id="rows"></tbody><tfoot id="total"></tfoot></table></div>
      <p>Output is what the agent wrote. Input is new text it read. Cache is text it read again, which costs much less. Output for a running agent is too low until it finishes.</p></section><div id="models"></div></section>`;
  shownStage = -1; panelKey = ''; shownKey = r.key + r.startedAt;
  $('#reports').addEventListener('toggle', async e => {
    if (!e.target.open) return;
    const all = await (await fetch(`/api/runs/${r.key}/reports`)).json();
    $('div', e.target).innerHTML = all.filter(a => a.text).map(a => `<h3>${esc(a.name)}</h3><pre>${esc(a.text)}</pre>`).join('') || '<p>No agent has finished yet.</p>';
  });
}

function renderRail(r) {
  const rail = $('#rail'), token = $('.token', rail), s = status(r).id, n = STAGES.length, x = i => `${(i + .5) / n * 100}%`;
  rail.className = `rail ${r.failed && r.state === 'running' ? 'bad' : s}`;
  rail.querySelectorAll('li').forEach((li, i) => {
    li.className = i < r.stage || r.state === 'done' ? 'ok' : i === r.stage ? 'now' : '';
    i === r.stage ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current');
  });
  $('.line b', rail).style.width = `${r.stage / (n - 1) * 100}%`;
  if (shownStage !== r.stage) {
    const back = shownStage > r.stage;
    token.style.transition = shownStage < 0 || back ? 'none' : '';
    if (back && !calm.matches) token.animate([{ left: x(shownStage), transform: 'translate(-50%,0)' }, { left: x((shownStage + r.stage) / 2), transform: 'translate(-50%,-46px)' }, { left: x(r.stage), transform: 'translate(-50%,0)' }], { duration: 1100, easing: 'ease-in-out' });
    token.style.left = x(r.stage); shownStage = r.stage;
  }
  $('#round').hidden = r.round < 2 || r.stage < 2 || r.stage > 4;
  $('#round').textContent = `Round ${r.round} of 3: fixing what was found`;
}

function renderNumbers(r) {
  const t = times(r), sum = sumTokens(r), input = a => num(a.tokens.input + a.tokens.cacheWrite);
  $('#stats').innerHTML = `<div><b>${time(t.work)}</b>agents working</div><div><b>${time(t.waited)}</b>waiting for you</div><div><b>${num(sum.input + sum.cacheWrite)}</b>input tokens</div><div><b>${num(sum.output)}</b>output tokens</div><div><b>${num(sum.cacheRead)}</b>read from cache</div>`;
  const RESULT = { READY_FOR_APPROVAL: 'Spec ready', NEEDS_CLARIFICATION: 'Has questions', DONE: 'Finished', PASSED: 'Tests pass', FAILED: 'Found defects', APPROVED: 'Approved', CHANGES_REQUESTED: 'Asked for fixes', BLOCKED: 'Blocked', ANALYSIS_FAILED: 'Failed' };
  const row = (name, st, ms, a, live) => `<tr class="${live ? 'live' : ''}"><td>${esc(name)}</td><td>${name === 'Total' ? '' : esc(modelName(a.model || r.model))}</td><td>${st}</td><td>${time(ms)}</td><td>${input(a)}</td><td>${num(a.tokens.output)}</td><td>${num(a.tokens.cacheRead)}</td></tr>`;
  const count = {};
  $('#rows').innerHTML = r.agents.map(a => {
    count[a.type] = (count[a.type] || 0) + 1;
    return row(count[a.type] > 1 ? `${a.name}, run ${count[a.type]}` : a.name, a.status === 'running' ? 'Running' : a.status === 'stopped' ? 'Stopped' : RESULT[a.result] || 'Finished', agentMs(a), a, a.status === 'running');
  }).join('') + row('Coordinator', 'Runs the steps', t.coordinator, r.coordinator);
  $('#total').innerHTML = row('Total', '', t.work, { tokens: sum });
}

const list = (a, none = 'None') => a?.length ? `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>${none}</p>`;
const criteria = c => `<dl class="ac">${c.map(x => `<dt>${esc(x.id)}</dt><dd>${esc(x.text)}${x.passed === false ? ' <span class="fail">Not met</span>' : ''}</dd>`).join('')}</dl>`;
const TABS = {
  Summary: d => `<p>${esc(d.summary)}</p><h3>What will be built</h3>${list(d.will_build)}<h3>Not included</h3><p>${esc(d.not_included)}</p>`,
  Criteria: d => criteria(d.criteria),
  Risks: d => `<h3>Risks</h3>${list(d.risks)}<h3>Assumptions</h3>${list(d.assumptions)}`,
  Tasks: d => `<ol class="tasks">${d.tasks.map(t => `<li>${esc(t)}</li>`).join('')}</ol>`,
  'Full spec': () => '<p>Loading</p>',
};
const replyForm = (label, button) => `<form data-form="reply"><label for="rep">${label}</label><textarea id="rep" name="text" rows="3"></textarea><div class="actions"><button class="btn">${button}</button></div></form>`;

const PANELS = {
  questions: d => `<p class="eyebrow">The agents need an answer</p><h2 tabindex="-1">${d.questions.length > 1 ? `${d.questions.length} questions before the work can go on` : 'One question before the work can go on'}</h2>
    <form data-form="questions">${d.questions.map((q, i) => `<fieldset class="q" data-q="${i}"><legend>${esc(q.question)}</legend><p class="why">${esc(q.why)}</p>
      ${q.options.map((o, j) => `<label class="opt"><input type="radio" name="q${i}" value="${j}" required><span>${esc(o)}</span></label>`).join('')}
      ${q.options.length ? `<label class="opt"><input type="radio" name="q${i}" value="own" required><span>Something else</span></label>` : ''}
      <textarea rows="2" aria-label="Your own answer" placeholder="Type your answer" ${q.options.length ? 'hidden' : 'required'}></textarea></fieldset>`).join('')}
      <label class="opt"><input type="checkbox" name="jira"><span>Also post these questions to Jira as a comment</span></label>
      <div class="actions stick"><button class="btn">Send answers</button></div></form>`,
  spec: d => `<p class="eyebrow">Your approval is needed</p><h2 tabindex="-1">Is this the right plan?</h2><p class="why">No code is written until you approve.${d.version > 1 ? ` This is version ${d.version}.` : ''}</p>
    ${d.what_changed ? `<p class="changed"><strong>What changed:</strong> ${esc(d.what_changed)}</p>` : ''}
    ${d.earlyChanges ? `<p class="changed"><strong>Check this:</strong> these app files already differ from Git: <code>${esc(d.earlyChanges)}</code></p>` : ''}
    <div class="tabs" role="tablist" aria-label="Spec">${Object.keys(TABS).map((t, i) => `<button role="tab" id="tab-${i}" aria-controls="tabbody" aria-selected="${!i}" tabindex="${i ? -1 : 0}" data-tab="${t}">${t}</button>`).join('')}</div>
    <div id="tabbody" class="tabbody" role="tabpanel" aria-labelledby="tab-0" tabindex="0">${TABS.Summary(d)}</div>
    <form data-form="changes" hidden><label for="chg">What should change?</label><textarea id="chg" name="text" rows="3" required></textarea><div class="actions"><button class="btn">Send to analyst</button><button type="button" class="btn quiet" data-act="cancel">Cancel</button></div></form>
    <div class="actions stick" id="decide"><button class="btn green" data-act="approve">Approve and build</button><button class="btn quiet" data-act="change">Request changes</button></div>`,
  blocked: d => `<p class="eyebrow">The work cannot continue</p><h2 tabindex="-1">${esc(d.title)}</h2><p class="why">${esc(d.cause)}</p><h3>How to fix it</h3><ol class="tasks">${d.how_to_fix.map(x => `<li>${esc(x)}</li>`).join('')}</ol>${replyForm('Message for the agents (optional)', 'Retry')}`,
  message: d => `<p class="eyebrow">The agent stopped</p><h2 tabindex="-1">It needs a reply</h2><p class="prose">${esc(d.text)}</p>${replyForm('Your reply', 'Send')}`,
  error: d => `<p class="eyebrow">Something went wrong</p><h2 tabindex="-1">The run hit an error</h2><p class="prose">${esc(d.text)}</p>${replyForm('Message for the agents (optional)', 'Retry')}`,
  permission: d => `<p class="eyebrow">Permission is needed</p><h2 tabindex="-1">Allow this action?</h2><p class="why">${esc(d.title)}</p><pre class="cmd">${esc(d.detail)}</pre>
    <div class="actions"><button class="btn" data-act="allow">Allow once</button><button class="btn quiet" data-act="always">Allow this exact action again</button><button class="btn quiet" data-act="deny">Refuse</button></div>`,
  commit: d => `<p class="eyebrow">Your approval is needed</p><h2 tabindex="-1">The work is finished. Save it?</h2><p class="why">${esc(d.summary)}</p>
    <form data-form="commit"><div class="facts"><div><b>${d.tests_passed} of ${d.tests_total}</b> tests pass</div><div><b>${d.criteria.filter(c => c.passed).length} of ${d.criteria.length}</b> criteria met</div></div>
    <h3>Criteria</h3>${criteria(d.criteria)}<h3>Changed files</h3><dl class="files">${d.files.map(f => `<dt>${esc(f.path)}</dt><dd>${esc(f.note)}</dd>`).join('')}</dl>
    <details><summary>Changes reported by Git</summary><pre>${esc(d.git || 'No changes')}</pre></details>
    ${d.open_defects.length ? `<h3>Known smaller defects</h3>${list(d.open_defects)}` : ''}${d.risks.length ? `<h3>Risks</h3>${list(d.risks)}` : ''}
    <h3>Choose what to do</h3><label class="opt"><input type="checkbox" name="commit" checked><span>Commit on branch ${esc(d.branch)}<small>${esc(d.commit_message)}</small></span></label>
    <label class="opt"><input type="checkbox" name="jira" checked><span>Post a comment to Jira<small class="prose">${esc(d.jira_comment)}</small></span></label>
    <div class="actions"><button class="btn green" id="finish">Commit and post</button></div></form>`,
  done: (_, r) => { const x = r.result; return `<p class="eyebrow">Finished</p><h2 tabindex="-1">${esc(r.key)} is done</h2><p class="why">${esc(x.summary)}</p><ul class="results">
    <li class="${x.commit ? 'ok' : ''}">${x.commit ? `Committed ${esc(x.commit.id)} on branch ${esc(r.key)}. It was not pushed.` : x.commitWanted ? '<span class="fail">You approved a commit, but it was not found in Git</span>' : 'Not committed. The changes are still in your folder.'}</li>
    <li class="${x.jira ? 'ok' : ''}">${x.jira ? 'Comment posted to Jira' : x.jiraWanted ? '<span class="fail">You approved a Jira comment, but it was not posted</span>' : 'No comment was posted to Jira'}</li></ul>
    ${x.left_undone.length ? `<h3>Left to do</h3>${list(x.left_undone)}` : ''}<div class="actions"><a class="btn" href="#/">Back to tickets</a></div>`; },
  stopped: () => `<p class="eyebrow">Stopped</p><h2 tabindex="-1">This run is not active</h2><p class="why">Files that the agents changed are still in your folder. Continue goes on from the last step.</p>
    <div class="actions"><button class="btn" data-act="resume">Continue</button><button class="btn quiet" data-act="reset">Reset ticket</button></div>`,
  work: () => `<p class="eyebrow" id="where"></p><h2 id="who"></h2><p class="why" id="live"></p><ul class="acts" id="acts"></ul><div id="todo"></div>`,
};

function renderPanel(r) {
  const kind = r.state === 'done' ? 'done' : r.state === 'stopped' ? 'stopped' : r.gate ? r.gate.type : 'work';
  const last = r.agents.at(-1), active = last?.status === 'running' ? last : null;
  const key = kind === 'work' ? `work${r.stage}${r.round}${active ? last.startedAt : ''}` : kind + (r.gate?.id || r.endedAt), panel = $('#panel');
  if (key !== panelKey) {
    panelKey = key;
    panel.inert = false;
    panel.className = `panel ${kind === 'work' || kind === 'stopped' ? '' : kind === 'done' ? 'done' : 'gate'}`;
    panel.innerHTML = PANELS[kind](r.gate?.data, r);
    void panel.offsetWidth; panel.classList.add('enter');
    if (kind !== 'work') $('h2', panel).focus({ preventScroll: true });
  }
  if (kind !== 'work') return;
  $('#where').textContent = STAGES[r.stage];
  $('#who').textContent = r.failed ? 'Problems were found. They go back to the developer.' : active ? `The ${active.type} is working` : 'Preparing the next step';
  $('#live').textContent = active ? `${time(agentMs(active))}, ${active.tools} actions, ${num(active.tokens.input + active.tokens.cacheWrite + active.tokens.cacheRead)} tokens read so far` : r.now;
  const acts = r.actions.slice(-6).reverse().map(a => `<li>${esc(a.text)}</li>`).join('');
  if ($('#acts').innerHTML !== acts) $('#acts').innerHTML = acts;
  const todo = r.stage === 2 && r.tasks.length ? `<h3>Tasks: ${r.tasks.filter(t => t.done).length} of ${r.tasks.length} finished</h3><ul class="check">${r.tasks.map(t => `<li class="${t.done ? 'ok' : ''}">${esc(t.text.split(/,? and verify /)[0])}</li>`).join('')}</ul>` : '';
  if ($('#todo').dataset.v !== todo) { $('#todo').innerHTML = todo; $('#todo').dataset.v = todo; }
}

let feedLast = 0;
function renderFeed(r, fresh) {
  if (fresh) feedLast = 0;
  for (const a of r.activity.filter(a => a.at > feedLast)) {
    const li = document.createElement('li'); li.className = a.tone; li.textContent = a.text; li.title = new Date(a.at).toLocaleTimeString(); $('#feed').prepend(li);
  }
  feedLast = r.activity.at(-1)?.at || 0;
}

function render() {
  if (!state) return;
  const waiting = Object.values(state.runs).find(r => r.state === 'waiting');
  document.title = waiting ? `Needs you: ${waiting.key}` : 'TokenTitans';
  const r = state.runs[routeKey()];
  if (!r) { renderHome(); return renderModels(); }
  homeKey = '';
  const fresh = !$('.run') || shownKey !== r.key + r.startedAt;
  if (fresh) runShell(r);
  const s = status(r);
  $('#title').textContent = r.title; $('#pill').className = `pill ${s.id}`; $('#pill').textContent = s.label;
  $('#stop').hidden = !['running', 'waiting'].includes(r.state);
  renderRail(r); renderNumbers(r); renderPanel(r); renderFeed(r, fresh); renderModels();
}
setInterval(() => { const r = state?.runs[routeKey()]; if (r && ['running', 'waiting'].includes(r.state) && $('.run')) { renderNumbers(r); renderPanel(r); } }, 1000);

/* ---------- Input ---------- */
let toastTimer;
function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 6000); }
async function send(action, body) {
  const key = routeKey(), p = $('#panel');
  p.inert = true; p.classList.remove('enter'); p.classList.add('leave');
  try { await post(`/api/runs/${key}/${action}`, body && { ...body, gate: state.runs[key].gate?.id }); }
  catch (e) { p.inert = false; p.classList.remove('leave'); toast(e.message); }
}
const ACTIONS = {
  async start(el) {
    const { key } = el.dataset;
    el.disabled = true;
    try { await post(`/api/runs/${key}/start`); location.hash = `#/run/${key}`; } catch (e) { el.disabled = false; toast(e.message); }
  },
  refresh,
  async reset(el) {
    const key = el.dataset.key || routeKey(), d = $('#dialog');
    const left = await (await fetch(`/api/runs/${key}/leftovers`)).json(), n = left.files.length, canDelete = n > 0 && !left.inGit;
    d.innerHTML = `<form method="dialog" data-key="${esc(key)}"><h2>Reset ${esc(key)}?</h2><p class="why">The ticket goes back to "Not started". Its history, time and token numbers are removed.</p>
      ${canDelete ? `<label class="opt"><input type="checkbox" name="draft" checked><span>Also delete the draft spec (${n} file${n > 1 ? 's' : ''})<small>${left.folders.map(f => `openspec/changes/${esc(f)}`).join(', ')}. This cannot be undone.</small></span></label>` : ''}
      ${n && left.inGit ? '<p class="changed">The spec files are already in Git, so they stay. A new run will go on from them.</p>' : ''}
      ${left.branch ? `<p class="changed">The branch ${esc(key)} and its code also stay. A new run will go on from them.</p>` : ''}
      <div class="actions"><button class="btn" value="reset">${canDelete ? 'Reset and delete draft' : 'Reset ticket'}</button><button class="btn quiet" value="cancel" formnovalidate>Cancel</button></div></form>`;
    d.returnValue = ''; d.showModal();
  },
  stop() { if (confirm('Stop this run? Files that were already changed stay as they are.')) post(`/api/runs/${routeKey()}/stop`).catch(e => toast(e.message)); },
  resume() { send('resume'); },
  approve() { send('answer', { approve: true }); },
  allow() { send('answer', { allow: true }); },
  always() { send('answer', { allow: true, always: true }); },
  deny() { send('answer', { allow: false }); },
  change() { $('[data-form=changes]').hidden = false; $('#decide').hidden = true; $('#chg').focus(); },
  cancel() { $('[data-form=changes]').hidden = true; $('#decide').hidden = false; $('[data-act=change]').focus(); },
};
async function selectTab(tab) {
  tab.parentElement.querySelectorAll('[role=tab]').forEach(b => { b.setAttribute('aria-selected', b === tab); b.tabIndex = b === tab ? 0 : -1; });
  const body = $('#tabbody'), r = state.runs[routeKey()];
  body.setAttribute('aria-labelledby', tab.id); body.innerHTML = TABS[tab.dataset.tab](r.gate.data);
  if (tab.dataset.tab !== 'Full spec') return;
  const files = await (await fetch(`/api/runs/${r.key}/spec`)).json();
  if (tab.getAttribute('aria-selected') === 'true') body.innerHTML = files.map(f => `<details class="spec-file"><summary>${esc(f.path)}</summary><pre>${esc(f.text)}</pre></details>`).join('');
}
document.addEventListener('click', e => {
  const act = e.target.closest('[data-act]'), tab = e.target.closest('[data-tab]');
  if (act) ACTIONS[act.dataset.act](act);
  if (tab) selectTab(tab);
});
document.addEventListener('keydown', e => {
  const tab = e.target.closest?.('[data-tab]');
  if (!tab || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const all = [...tab.parentElement.children], to = all.at((all.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : -1)) % all.length);
  selectTab(to); to.focus();
});
document.addEventListener('change', e => {
  const form = e.target.form, q = e.target.closest('.q'), role = e.target.dataset.role;
  if (role) post('/api/models', { role, model: e.target.value }).then(() => toast('Model saved. It applies to the next agent that starts.'), err => toast(err.message));
  if (e.target.name === 'draft') $('[value=reset]', form).textContent = e.target.checked ? 'Reset and delete draft' : 'Reset, keep draft';
  if (q && e.target.type === 'radio') { const own = $('textarea', q); own.hidden = e.target.value !== 'own'; own.required = !own.hidden; if (!own.hidden) own.focus(); }
  if (form?.dataset.form === 'commit') { const c = form.commit.checked, j = form.jira.checked; $('#finish').textContent = c && j ? 'Commit and post' : c ? 'Commit only' : j ? 'Post to Jira only' : 'Finish without saving'; }
});
document.addEventListener('submit', e => {
  const f = e.target, type = f.dataset.form;
  if (f.method === 'dialog') {
    if (e.submitter.value === 'reset') post(`/api/runs/${f.dataset.key}/reset`, { deleteDraft: !!f.draft?.checked }).then(() => { location.hash = '#/'; toast(`${f.dataset.key} was reset`); }, err => toast(err.message));
    return;
  }
  e.preventDefault();
  if (type === 'questions') {
    const qs = state.runs[routeKey()].gate.data.questions;
    const answers = [...f.querySelectorAll('.q')].map((el, i) => { const v = $('input:checked', el)?.value; return v === undefined || v === 'own' ? $('textarea', el).value.trim() : qs[i].options[v]; });
    send('answer', { answers, postToJira: f.jira.checked });
  }
  if (type === 'changes' || type === 'reply') send('answer', { text: f.text.value });
  if (type === 'commit') send('answer', { commit: f.commit.checked, jira: f.jira.checked });
});
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
