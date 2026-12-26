const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let speed = 1, timer = null, run = null, panelKey = '', homeKey = '', shownStage = -1;

/* ---------- Run engine ---------- */
const newRun = () => ({ script: buildScript(), i: 0, stage: 0, agent: '', items: [], at: 0, round: 1, gate: null, failed: false,
  finished: false, answers: [], requests: [], choice: { commit: true, jira: true }, activity: [], log: [] });

const note = (text, tone = '') => { run.activity.push({ text, tone }); run.log.push(text); };

function apply(step) {
  if (step.stage !== undefined) run.stage = step.stage;
  if (step.do === 'stage') {
    Object.assign(run, { agent: step.agent, items: step.items, at: 0, failed: false });
    if (step.round) run.round = step.round;
    run.log.push(`${step.agent} started`);
  }
  if (step.do === 'tick') { run.log.push(`${run.agent}: ${run.items[run.at]}, done`); run.at++; }
  if (step.do === 'note') note(step.text, step.tone);
  if (step.do === 'fail') { run.failed = true; note(step.text, 'bad'); }
  if (step.do === 'gate') run.gate = step;
  if (step.do === 'done') run.finished = true;
}

function next() {
  clearTimeout(timer);
  if (!run || run.gate || run.finished) return;
  const step = run.script[run.i];
  timer = setTimeout(() => { apply(step); run.i++; render(); next(); }, (step.ms || 300) / speed);
}

function resolveGate(quiet) {
  run.gate = null;
  if (!quiet) { render(); next(); }
}

function start() { run = newRun(); shownStage = -1; panelKey = ''; note('You started KAN-4'); next(); }

// Replays the script without delays, taking the default choice at each gate.
function jump(id) {
  clearTimeout(timer);
  run = newRun(); shownStage = -1; panelKey = ''; note('You started KAN-4');
  while (run.i < run.script.length) {
    const step = run.script[run.i++];
    apply(step);
    if (step.id === id) break;
    if (step.do === 'gate') {
      if (step.gate === 'question') answer(step.q, QUESTIONS[step.q].options[0]);
      if (step.gate === 'spec') note('You approved the spec', 'good');
      if (step.gate === 'blocked') note('You fixed the port problem', 'good');
      run.gate = null;
    }
  }
  if (location.hash === '#/run/KAN-4') render(); else location.hash = '#/run/KAN-4';
  next();
}
const answer = (q, text) => { run.answers[q] = text; note(`You answered: ${text}`); };

/* ---------- Status ---------- */
function status() {
  if (!run) return { id: 'idle', label: 'Not started' };
  if (run.finished) return { id: 'done', label: 'Done' };
  if (run.gate) return { id: 'wait', label: 'Needs you' };
  return { id: 'run', label: 'Running' };
}
const GATE_TEXT = { question: 'The analyst has a question', spec: 'The spec is ready for your approval',
  blocked: 'Testing is blocked', commit: 'Ready to commit, waiting for you' };

/* ---------- Home ---------- */
function renderHome() {
  const s = status(), key = s.id + (run ? run.stage + (run.gate?.gate || '') : '');
  if (homeKey === key && $('.home')) return;
  homeKey = key;
  const card = t => {
    const st = t.live ? s : { id: 'idle', label: 'Not started' };
    const line = !t.live || !run ? `${t.type}, ${t.priority.toLowerCase()} priority`
      : run.finished ? 'All steps finished' : run.gate ? GATE_TEXT[run.gate.gate] : `${run.agent || 'Analyst'} is working: ${STAGES[run.stage]}`;
    const btn = st.id === 'idle' ? `<button class="btn" data-act="start" data-key="${t.key}" aria-label="Start ${t.key}">Start</button>`
      : `<a class="btn ${st.id === 'wait' ? 'amber' : 'quiet'}" href="#/run/${t.key}">${st.id === 'wait' ? 'Answer' : 'Open'}</a>`;
    const mini = st.id === 'idle' ? '' : `<span class="mini" aria-hidden="true">${STAGES.map((_, i) =>
      `<i class="${i < run.stage || run.finished ? 'ok' : i === run.stage ? 'now' : ''}"></i>`).join('')}</span>`;
    return `<li class="ticket ${st.id}"><span class="key">${t.key}</span><div class="t-main"><h2>${t.title}</h2><p>${line}</p>${mini}</div>
      <span class="pill ${st.id}">${st.label}</span>${btn}</li>`;
  };
  view.innerHTML = `<section class="home"><h1>Tickets</h1><p class="lead">Press Start on a ticket. The agents do the work and stop when they need you.</p>
    <ul class="tickets">${TICKETS.map(card).join('')}</ul></section>`;
}

/* ---------- Run page ---------- */
function runShell() {
  const t = TICKETS[0];
  view.innerHTML = `<section class="run"><a class="back" href="#/">All tickets</a>
    <div class="run-head"><h1><span class="key">${t.key}</span> ${t.title}</h1><span id="pill" class="pill"></span></div>
    <div class="rail" id="rail"><div class="line"><b></b></div><ol>${STAGES.map(s => `<li><span class="dot"></span><span class="name">${s}</span></li>`).join('')}</ol>
      <div class="token" aria-hidden="true"><span class="ring"></span><span class="face"></span></div></div>
    <p id="round" class="round" hidden></p>
    <div class="cols"><div id="panel" class="panel"></div>
      <aside><h2>What happened</h2><ol id="feed" class="feed"></ol><details><summary>Full log</summary><pre id="log"></pre></details></aside></div></section>`;
  shownStage = -1; panelKey = '';
}

function renderRail() {
  const rail = $('#rail'), token = $('.token', rail), s = status().id, n = STAGES.length;
  const x = i => `${(i + .5) / n * 100}%`;
  rail.className = `rail ${run.failed ? 'bad' : s}`;
  rail.querySelectorAll('li').forEach((li, i) => {
    li.className = i < run.stage || run.finished ? 'ok' : i === run.stage ? 'now' : '';
    i === run.stage ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current');
  });
  $('.line b', rail).style.width = `${run.stage / (n - 1) * 100}%`;
  if (shownStage !== run.stage) {
    const back = shownStage > run.stage, first = shownStage < 0;
    token.style.transition = first || back ? 'none' : '';
    if (back && !calm.matches) {
      const mid = (shownStage + run.stage) / 2;
      token.animate([{ left: x(shownStage), transform: 'translate(-50%,0)' }, { left: x(mid), transform: 'translate(-50%,-46px)' },
        { left: x(run.stage), transform: 'translate(-50%,0)' }], { duration: 1100, easing: 'ease-in-out' });
    }
    token.style.left = x(run.stage);
    shownStage = run.stage;
  }
  const round = $('#round');
  round.hidden = run.round < 2 || run.stage > 3;
  round.textContent = `Round ${run.round} of 3: fixing what the tester found`;
}

const list = a => `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
const TABS = {
  Summary: () => `<p>${SPEC.summary}</p><h3>What will be built</h3>${list(SPEC.changes)}<h3>Not included</h3><p>${SPEC.outOfScope}</p>`,
  Criteria: () => `<dl class="ac">${SPEC.criteria.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`,
  Risks: () => `<h3>Risks</h3>${list(SPEC.risks)}<h3>Assumptions</h3>${list(SPEC.assumptions)}
    <h3>Your answers</h3>${list(QUESTIONS.map((q, i) => `${q.q} ${run.answers[i] || ''}`))}`,
  Tasks: () => `<ol class="tasks">${TASKS.map(t => `<li>${t}</li>`).join('')}</ol>`,
};

const PANELS = {
  question(g) {
    const q = QUESTIONS[g.q];
    return `<p class="eyebrow">Question ${g.q + 1} of ${QUESTIONS.length} from the analyst</p><h2 tabindex="-1">${q.q}</h2><p class="why">${q.why}</p>
      <form data-form="question"><fieldset><legend class="sr">Your answer</legend>
      ${q.options.map((o, i) => `<label class="opt"><input type="radio" name="a" value="${esc(o)}" ${i ? '' : 'checked'}><span>${o}</span></label>`).join('')}
      <label class="opt"><input type="radio" name="a" value=""><span>Something else</span></label></fieldset>
      <textarea name="own" rows="2" aria-label="Your own answer" placeholder="Type your answer" hidden></textarea>
      <div class="actions"><button class="btn">Send answer</button></div></form>`;
  },
  spec() {
    const v = run.requests.length + 1, tabs = Object.keys(TABS);
    return `<p class="eyebrow">Your approval is needed</p><h2 tabindex="-1">Is this the right plan?</h2>
      <p class="why">No code is written until you approve.${v > 1 ? ` This is version ${v}.` : ''}</p>
      ${v > 1 ? `<p class="changed"><strong>You asked for:</strong> ${esc(run.requests.at(-1))}<br><small>In the real version, the edited parts of the spec are highlighted here.</small></p>` : ''}
      <div class="tabs" role="tablist" aria-label="Spec">${tabs.map((t, i) => `<button role="tab" id="tab-${t}" aria-controls="tabbody" aria-selected="${!i}" tabindex="${i ? -1 : 0}" data-tab="${t}">${t}</button>`).join('')}</div>
      <div id="tabbody" class="tabbody" role="tabpanel" aria-labelledby="tab-Summary" tabindex="0">${TABS.Summary()}</div>
      <form data-form="changes" hidden><label for="chg">What should change?</label><textarea id="chg" name="text" rows="3" required></textarea>
        <div class="actions"><button class="btn">Send to analyst</button><button type="button" class="btn quiet" data-act="cancel">Cancel</button></div></form>
      <div class="actions stick" id="decide"><button class="btn green" data-act="approve">Approve and build</button><button class="btn quiet" data-act="change">Request changes</button></div>`;
  },
  blocked() {
    return `<p class="eyebrow">The tester cannot continue</p><h2 tabindex="-1">Port 8080 is already in use</h2>
      <p class="why">Another program on your computer is using the port that the app needs. Your code is not the problem.</p>
      <h3>How to fix it</h3><ol class="tasks"><li>Find the program: <code>lsof -i :8080</code></li><li>Close it</li><li>Press Retry</li></ol>
      <div class="actions"><button class="btn" data-act="retry">Retry</button></div>`;
  },
  commit() {
    return `<p class="eyebrow">Your approval is needed</p><h2 tabindex="-1">The work is finished. Save it?</h2>
      <form data-form="commit"><div class="facts"><div><b>58</b> tests pass</div><div><b>8 of 8</b> criteria met</div><div><b>Approved</b> by reviewer</div></div>
      <h3>Changed files</h3><dl class="files">${FILES.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
      <h3>Choose what to do</h3>
      <label class="opt"><input type="checkbox" name="commit" checked><span>Commit on branch KAN-4<small>${COMMIT_MSG}</small></span></label>
      <label class="opt"><input type="checkbox" name="jira" checked><span>Post a comment to Jira<small>${JIRA_MSG}</small></span></label>
      <div class="actions stick"><button class="btn green" id="finish">Commit and post</button></div></form>`;
  },
  done() {
    const c = run.choice;
    return `<p class="eyebrow">Finished</p><h2 tabindex="-1">KAN-4 is done</h2><ul class="results">
      <li class="${c.commit ? 'ok' : 'skip'}">${c.commit ? 'Committed on branch KAN-4. It was not pushed.' : 'Not committed. The changes are still in your folder.'}</li>
      <li class="${c.jira ? 'ok' : 'skip'}">${c.jira ? 'Comment posted to Jira' : 'No comment was posted to Jira'}</li></ul>
      <div class="actions"><a class="btn" href="#/">Back to tickets</a><button class="btn quiet" data-act="restart">Run the demo again</button></div>`;
  },
  work() {
    return `<p class="eyebrow">${STAGES[run.stage]}</p><h2 id="now" aria-live="polite"></h2><p class="why" id="count"></p>
      <ul class="check">${run.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`;
  },
};

function renderPanel() {
  const kind = run.finished ? 'done' : run.gate ? run.gate.gate : 'work';
  const key = kind === 'work' ? `work${run.stage}${run.round}${run.items[0]}` : `${kind}${run.gate?.q ?? ''}${run.requests.length}`;
  const panel = $('#panel');
  if (key !== panelKey) {
    panelKey = key;
    panel.className = `panel ${kind === 'work' ? '' : kind === 'done' ? 'done' : 'gate'}`;
    panel.innerHTML = PANELS[kind](run.gate);
    void panel.offsetWidth; // restarts the entry animation
    panel.classList.add('enter');
    if (kind !== 'work') $('h2', panel).focus({ preventScroll: true });
  }
  if (kind !== 'work') return;
  panel.querySelectorAll('.check li').forEach((li, i) =>
    li.className = i < run.at ? 'ok' : i > run.at ? '' : run.failed ? 'bad' : 'now');
  $('#now').textContent = run.failed ? 'The tester found a defect' : run.at < run.items.length ? run.items[run.at] || '' : 'Finishing this step';
  $('#count').textContent = run.failed ? 'It goes back to the developer to fix.' : run.items.length ? `${run.agent}: ${run.at} of ${run.items.length} finished` : 'Starting';
}

function renderFeed() {
  const feed = $('#feed');
  run.activity.slice(feed.children.length).forEach(a => {
    const li = document.createElement('li');
    li.className = a.tone; li.textContent = a.text; feed.prepend(li);
  });
  $('#log').textContent = run.log.join('\n');
}

function render() {
  const s = status();
  document.title = s.id === 'wait' ? 'Needs you: KAN-4' : 'TokenTitans';
  if (location.hash !== '#/run/KAN-4' || !run) return renderHome();
  homeKey = '';
  if (!$('.run') || $('#feed').children.length > run.activity.length) runShell();
  $('#pill').className = `pill ${s.id}`; $('#pill').textContent = s.label;
  renderRail(); renderPanel(); renderFeed();
}

/* ---------- Input ---------- */
let toastTimer;
function toast(text) {
  const t = $('#toast'); t.textContent = text; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3500);
}
function leave(then) {
  const p = $('#panel');
  p.inert = true; p.classList.add('leave');
  setTimeout(() => { p.inert = false; then(); }, calm.matches ? 0 : 320);
}
const ACTIONS = {
  start(el) {
    if (el.dataset.key !== 'KAN-4') return toast('Only KAN-4 runs in this demo.');
    start(); location.hash = '#/run/KAN-4';
  },
  restart() { start(); view.innerHTML = ''; render(); },
  approve() { leave(() => { note('You approved the spec', 'good'); resolveGate(); }); },
  retry() { leave(() => { note('You fixed the port problem', 'good'); resolveGate(); }); },
  change() { $('[data-form=changes]').hidden = false; $('#decide').hidden = true; $('#chg').focus(); },
  cancel() { $('[data-form=changes]').hidden = true; $('#decide').hidden = false; $('[data-act=change]').focus(); },
};
function selectTab(tab) {
  tab.parentElement.querySelectorAll('[role=tab]').forEach(b => { b.setAttribute('aria-selected', b === tab); b.tabIndex = b === tab ? 0 : -1; });
  $('#tabbody').innerHTML = TABS[tab.dataset.tab]();
  $('#tabbody').setAttribute('aria-labelledby', tab.id);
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
  const form = e.target.form;
  if (form?.dataset.form === 'question' && e.target.name === 'a') {
    form.own.hidden = form.a.value !== ''; form.own.required = !form.own.hidden;
    if (!form.own.hidden) form.own.focus();
  }
  if (form?.dataset.form === 'commit') {
    const c = form.commit.checked, j = form.jira.checked;
    $('#finish').textContent = c && j ? 'Commit and post' : c ? 'Commit only' : j ? 'Post to Jira only' : 'Finish without saving';
  }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.form === 'question') {
    const text = f.a.value || f.own.value.trim();
    if (!text) return f.own.focus();
    leave(() => { answer(run.gate.q, text); resolveGate(); });
  }
  if (f.dataset.form === 'changes') {
    const text = f.text.value.trim();
    if (!text) return f.text.focus();
    leave(() => { run.requests.push(text); note(`You asked for a change: ${text}`); run.script.splice(run.i, 0, ...revisionSteps()); resolveGate(); });
  }
  if (f.dataset.form === 'commit') {
    const choice = { commit: f.commit.checked, jira: f.jira.checked };
    leave(() => {
      run.choice = choice;
      if (choice.commit) note('Committed on branch KAN-4', 'good');
      if (choice.jira) note('Comment posted to Jira', 'good');
      if (!choice.commit && !choice.jira) note('You finished without saving');
      resolveGate();
    });
  }
});
$('#jump').innerHTML = JUMPS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
$('#jump').addEventListener('change', e => { if (e.target.value) jump(e.target.value); e.target.value = ''; });
$('#speed').addEventListener('change', e => { speed = +e.target.value; next(); });
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
render();
