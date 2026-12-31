(() => {
  const { parsePr, gatedButton, gatedShortcut } = globalThis.PRQuizDetect;
  const t = (key, ...args) => chrome.i18n.getMessage(key, args.map(String));
  let replaying = false; // 통과 뒤 원래 버튼을 대신 누르는 동안만 true
  let ui = null; // 열려 있는 퀴즈 창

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

  function currentPr() {
    const pr = parsePr(location.href);
    if (!pr) return null;
    const body = document.querySelector('.js-comment-body, [data-testid="issue-body"] .markdown-body, .detail-page-description .md, .markdown-body');
    return { ...pr, title: document.title, description: body?.textContent.trim().slice(0, 6000) || '' };
  }

  function intercept(event, find) {
    if (replaying) return;
    const pr = parsePr(location.href);
    if (!pr) return;
    const hit = find(event.composedPath()[0], pr.platform);
    if (!hit) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!ui) openGate(currentPr(), hit);
  }

  // 페이지 코드보다 먼저 잡으려고 window의 캡처 단계에 건다.
  addEventListener('click', (e) => intercept(e, gatedButton), true);
  addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) intercept(e, gatedShortcut);
  }, true);

  // 뒤에 있는 리뷰 창이 "바깥을 눌렀다"고 보고 닫히지 않게, 페이지보다 먼저 받아 멈춘다. 브라우저의 기본 동작은 그대로다.
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'touchstart', 'keydown', 'keyup', 'focusin']) {
    addEventListener(type, (e) => { if (ui && e.composedPath()[0] === ui.host) e.stopImmediatePropagation(); }, true);
  }

  function h(tag, props = {}, ...children) {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children.filter((c) => c != null));
    return el;
  }

  // 문제 글의 `코드` 부분을 코드 글꼴로 보여준다. HTML로 해석하지 않는다.
  const rich = (text) => h('span', {}, ...text.split(/`([^`\n]+)`/).map((s, i) => (i % 2 ? h('kbd', { textContent: s }) : s)));

  const CSS = `
    :host { all: initial; }
    dialog { color-scheme: light dark; --fg: light-dark(#1c2024, #edeef0); --sub: light-dark(#60646c, #b0b4ba); --bg: light-dark(#fff, #18191b);
      --line: light-dark(#d9d9e0, #43484e); --soft: light-dark(#f4f5f7, #212225); --main: light-dark(#0b62d6, #70b8ff); --on-main: light-dark(#fff, #111113);
      --good: light-dark(#18794e, #3dd68c); --bad: light-dark(#ce2c31, #ff9592);
      font: 15px/1.6 system-ui, sans-serif; color: var(--fg); background: var(--bg); border: 1px solid var(--line); border-radius: 12px;
      width: min(680px, calc(100vw - 32px)); max-height: calc(100vh - 48px); padding: 0; box-sizing: border-box; overflow: hidden; }
    dialog[open] { display: flex; flex-direction: column; }
    dialog::backdrop { background: rgb(0 0 0 / .5); }
    header { padding: 20px 24px 0; } h2:focus { outline: none; } h2 { font-size: 18px; line-height: 1.4; margin: 0; }
    .sub { color: var(--sub); font-size: 13px; margin: 4px 0 0; overflow-wrap: anywhere; }
    main { padding: 16px 24px; overflow: auto; overflow-wrap: anywhere; } main p { margin: 0 0 12px; white-space: pre-line; }
    footer { display: flex; gap: 8px; align-items: center; padding: 14px 24px; border-top: 1px solid var(--line); }
    footer .sub { margin: 0 auto 0 0; }
    fieldset { border: 0; padding: 0; margin: 0 0 24px; min-width: 0; } legend { font-weight: 600; padding: 0; margin-bottom: 8px; }
    label { display: flex; gap: 10px; align-items: baseline; padding: 8px 12px; border: 1px solid var(--line); border-radius: 8px; margin-top: 6px; cursor: pointer; }
    label:hover { background: var(--soft); } label:has(:checked) { border-color: var(--main); background: var(--soft); }
    label:has(:focus-visible), button:focus-visible { outline: 2px solid var(--main); outline-offset: 2px; }
    input { accent-color: var(--main); margin: 0; flex: none; }
    fieldset.done label { cursor: default; } label.right { border-color: var(--good) !important; } label.wrong { border-color: var(--bad) !important; }
    .tag { margin-left: auto; font-size: 13px; font-weight: 600; white-space: nowrap; } .right .tag { color: var(--good); } .wrong .tag { color: var(--bad); }
    .why { background: var(--soft); border-radius: 8px; padding: 10px 12px; margin-top: 8px; font-size: 14px; }
    code { display: block; font: 12.5px/1.5 ui-monospace, monospace; color: var(--sub); margin-top: 6px; }
    kbd { font: .9em ui-monospace, monospace; background: var(--soft); border: 1px solid var(--line); border-radius: 4px; padding: 0 4px; }
    button { font: inherit; font-weight: 600; padding: 7px 16px; border-radius: 8px; border: 1px solid var(--line); background: transparent; color: inherit; cursor: pointer; }
    button.main { background: var(--main); border-color: var(--main); color: var(--on-main); } button:disabled { opacity: .45; cursor: default; }
  `;

  function openGate(pr, hit) {
    const host = h('pr-quiz-gate');
    const root = host.attachShadow({ mode: 'closed' });
    const title = h('h2', { id: 'title', tabIndex: -1 });
    const sub = h('p', { className: 'sub', textContent: pr.key });
    const main = h('main');
    const foot = h('footer');
    const dialog = h('dialog', {}, h('header', {}, title, sub), main, foot);
    dialog.setAttribute('aria-labelledby', 'title');
    root.append(h('style', { textContent: CSS }), dialog);
    host.addEventListener('click', (e) => e.stopPropagation());
    document.documentElement.append(host);
    dialog.showModal();
    let timer;
    const close = () => dialog.close();
    dialog.addEventListener('close', () => { clearInterval(timer); host.remove(); ui = null; });
    ui = { host };

    const what = t(hit.action);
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
        if (!dialog.open) return;
        show(t('failTitle'), [e.message, t('stillBlocked', what)],
          button(t('openSettings'), () => ask('options').catch(() => {})), button(t('close'), close), button(t('retry'), guard(again), true));
      }
    };

    function proceed() {
      close();
      if (!hit.button.isConnected) {
        toast(t('pressAgain', what));
        return;
      }
      replaying = true;
      try { hit.button.click(); } finally { replaying = false; }
    }

    const start = guard(async () => {
      busy(t('checkingTitle'), t('checkingText'));
      const s = await ask('status', { pr });
      if (!dialog.open) return;
      if (s.passed) {
        if (s.note) toast(s.note);
        return proceed();
      }
      if (!s.configured) {
        return show(t('setupTitle'), [t('setupText', what)], button(t('close'), close), button(t('openSettings'), () => { close(); ask('options').catch(() => {}); }, true));
      }
      if (s.consented) return makeQuiz();
      show(t('consentTitle'), [
        t('consentText'),
        t('consentWhere', s.baseUrl, s.model, pr.repoKey),
        ...(s.relay ? [t('consentRelay')] : []),
        t('consentOnce'),
      ], button(t('cancel'), close), button(t('consentYes'), guard(async () => { await ask('consent', { pr, baseUrl: s.baseUrl }); await makeQuiz(); }), true));
    });

    const makeQuiz = guard(async () => {
      busy(t('makingTitle'), t('makingText'));
      const quiz = await ask('quiz', { pr });
      if (dialog.open) solve(quiz);
    });

    function solve(quiz) {
      const answers = Array(quiz.questions.length).fill(null);
      const count = h('p', { className: 'sub' });
      const submit = button(t('submit'), guard(async () => {
        submit.disabled = true;
        const result = await ask('grade', { pr, id: quiz.id, answers });
        if (dialog.open) review(result, sets);
      }, makeQuiz), true);
      const update = () => {
        const n = answers.filter((a) => a != null).length;
        count.textContent = t('answered', n, answers.length);
        submit.disabled = n < answers.length;
      };
      const sets = quiz.questions.map((q, i) => h('fieldset', {}, h('legend', {}, (i + 1) + '. ', rich(q.question)),
        ...q.options.map((text, j) => h('label', {},
          h('input', { type: 'radio', name: 'q' + i, onchange: () => { answers[i] = j; update(); } }), rich(text)))));
      const partial = [quiz.cut && t('partial', quiz.cut, quiz.files), quiz.notQuizzed].filter(Boolean).join('\n');
      update();
      show(t('solveTitle', what), [partial, ...sets].filter(Boolean), count, button(t('close'), close), submit);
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
        button(t('readCode'), close), button(t('newQuiz'), makeQuiz, true));
    }

    start();
  }

  function toast(text) {
    const host = h('pr-quiz-gate');
    const box = h('div', { textContent: text, role: 'status' });
    box.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:min(480px,90vw);padding:12px 18px;border-radius:8px;background:#1c2024;color:#fff;font:14px/1.5 system-ui,sans-serif;box-shadow:0 4px 16px rgb(0 0 0/.3)';
    host.attachShadow({ mode: 'closed' }).append(box);
    document.documentElement.append(host);
    setTimeout(() => host.remove(), 6000);
  }
})();
