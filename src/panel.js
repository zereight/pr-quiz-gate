// 크롬 사이드 패널에서 도는 퀴즈 화면. 페이지를 가리지 않아 코드를 보면서 풀 수 있다.
const t = (key, ...args) => chrome.i18n.getMessage(key, args.map(String));
const tab = Number(new URLSearchParams(location.search).get('tab'));
const gateKey = 'gate:' + tab;
const [title, sub, main, foot] = ['title', 'sub', 'main', 'foot'].map((id) => document.getElementById(id));
const close = () => window.close();
let run = 0; // 다시 눌러 새로 시작하면, 먼저 하던 일의 결과는 버린다.
let timer;
document.documentElement.lang = chrome.i18n.getUILanguage();
document.title = 'PR Quiz Gate';

async function ask(type, extra = {}) {
  let res;
  try {
    res = await chrome.runtime.sendMessage({ type, ...extra });
  } catch {
    throw new Error(t('errUpdated'));
  }
  if (!res?.ok) throw new Error(res?.error || t('errNoReply'));
  return res.data;
}

function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c != null));
  return el;
}

// 문제 글의 `코드` 부분을 코드 글꼴로 보여준다. HTML로 해석하지 않는다.
const rich = (text) => h('span', {}, ...text.split(/`([^`\n]+)`/).map((s, i) => (i % 2 ? h('kbd', { textContent: s }) : s)));

function openGate({ pr, action }) {
  const mine = ++run;
  const alive = () => mine === run;
  sub.textContent = pr.key;

  const what = t(action);
  const button = (text, onclick, primary) => h('button', { type: 'button', textContent: text, onclick, className: primary ? 'main' : '' });
  function show(heading, body, ...actions) {
    clearInterval(timer);
    title.textContent = heading;
    main.replaceChildren(...body.map((b) => (typeof b === 'string' ? h('p', { textContent: b }) : b)));
    main.scrollTop = 0;
    foot.replaceChildren(...actions);
    title.focus(); // 바뀐 제목을 화면 낭독기가 읽게 한다.
  }
  function busy(heading, text) {
    const clock = h('p', { className: 'sub', textContent: t('seconds', 0) });
    show(heading, [text, clock], button(t('close'), close));
    const from = Date.now();
    timer = setInterval(() => { clock.textContent = t('seconds', Math.round((Date.now() - from) / 1000)); }, 1000);
  }
  const guard = (step, again = step) => async () => {
    try {
      await step();
    } catch (e) {
      if (!alive()) return;
      show(t('failTitle'), [e.message, t('stillBlocked', what)],
        button(t('openSettings'), () => ask('options').catch(() => {})), button(t('close'), close), button(t('retry'), guard(again), true));
    }
  };

  // 원래 버튼은 페이지가 누른다. 버튼이 사라졌거나 바뀌었으면 다시 눌러 달라고 한다.
  async function proceed(note) {
    const done = await chrome.tabs.sendMessage(tab, { type: 'proceed', key: pr.key, action, note }).catch(() => false);
    if (!alive()) return;
    if (done) close();
    else show(t('passedTitle'), [note, t('pressAgain', what)].filter(Boolean), button(t('close'), close, true));
  }

  const start = guard(async () => {
    busy(t('checkingTitle'), t('checkingText'));
    const s = await ask('status', { pr });
    if (!alive()) return;
    if (s.passed) return proceed(s.note);
    if (!s.configured) {
      return show(t('setupTitle'), [t('setupText', what)], button(t('close'), close), button(t('openSettings'), () => ask('options').catch(() => {}), true));
    }
    if (s.consented) return makeQuiz();
    show(t('consentTitle'), [
      t('consentText'),
      t('consentWhere', s.baseUrl, s.model, pr.repoKey),
      ...(s.relay ? [t('consentRelay')] : []),
      t('consentOnce'),
    ], button(t('cancel'), close), button(t('consentYes'), guard(async () => { await ask('consent', { pr, baseUrl: s.baseUrl }); await makeQuiz(); }), true));
  });

  const makeQuiz = guard(() => loadQuiz(false));
  async function loadQuiz(fresh) {
    busy(t('makingTitle'), t('makingText'));
    const quiz = await ask('quiz', { pr, fresh });
    if (alive()) solve(quiz);
  }

  function solve(quiz) {
    const answers = quiz.questions.map((_, i) => quiz.answers[i] ?? null);
    const count = h('p', { className: 'sub' });
    const submit = button(t('submit'), guard(async () => {
      submit.disabled = true;
      const result = await ask('grade', { pr, id: quiz.id, answers });
      if (alive()) review(result, sets);
    }, makeQuiz), true);
    const update = () => {
      const n = answers.filter((a) => a != null).length;
      count.textContent = t('answered', n, answers.length);
      submit.disabled = n < answers.length;
    };
    const sets = quiz.questions.map((q, i) => h('fieldset', {}, h('legend', {}, (i + 1) + '. ', rich(q.question)),
      ...q.options.map((text, j) => h('label', {},
        h('input', { type: 'radio', name: 'q' + i, checked: answers[i] === j, onchange: () => { answers[i] = j; update(); ask('draft', { pr, id: quiz.id, answers }).catch(() => {}); } }), rich(text)))));
    const partial = [quiz.cut && t('partial', quiz.cut, quiz.files), quiz.notQuizzed].filter(Boolean).join('\n');
    update();
    show(t('solveTitle', what), [partial, ...sets].filter(Boolean), count,
      quiz.missed ? button(t('history'), () => ask('history', { pr }).catch(() => {})) : '',
      button(t('newQuiz'), guard(() => loadQuiz(true), makeQuiz)), button(t('close'), close), submit);
  }

  function review({ passed, results }, sets) {
    sets.forEach((set, i) => {
      const r = results[i];
      set.classList.add('done');
      set.querySelectorAll('label').forEach((label, j) => {
        const input = label.querySelector('input');
        input.disabled = true;
        if (j === r.answer) { label.classList.add('right'); label.append(h('span', { className: 'tag', textContent: t('right') })); }
        else if (input.checked) { label.classList.add('wrong'); label.append(h('span', { className: 'tag', textContent: t('mine') })); }
      });
      set.append(h('div', { className: 'why' }, rich(r.explanation), h('code', { textContent: (r.file ? r.file + '\n' : '') + r.evidence, style: 'white-space: pre-wrap' })));
    });
    const right = results.filter((r) => r.correct).length;
    if (passed) show(t('passedTitle'), sets, button(t('close'), close), button(t('carryOn', what), start, true));
    else show(t('scoreTitle', right, results.length), [t('failedText'), ...sets],
      button(t('close'), close), button(t('newQuiz'), makeQuiz, true));
  }

  start();
}

async function load() {
  const gate = (await chrome.storage.session.get(gateKey))[gateKey];
  if (gate && !run) openGate(gate);
}
// 패널이 열린 채로 승인·머지를 다시 누르면 그 버튼으로 바꾼다. 문제와 고른 답은 남아 있다.
chrome.storage.session.onChanged.addListener((changes) => { if (changes[gateKey]?.newValue) openGate(changes[gateKey].newValue); });
load();
