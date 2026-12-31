(() => {
  const { parsePr, gatedButton, gatedShortcut } = globalThis.PRQuizDetect;
  const t = (key, ...args) => chrome.i18n.getMessage(key, args.map(String));
  let replaying = false; // 통과 뒤 원래 버튼을 대신 누르는 동안만 true
  let pending = null; // 퀴즈를 기다리는 버튼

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
    pending = { ...hit, key: pr.key };
    // 사이드 패널은 사용자가 누른 직후에만 열 수 있어, 다른 일을 기다리지 않고 바로 알린다.
    openPanel(currentPr(), hit.action);
  }

  async function openPanel(pr, action) {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'gate', pr, action });
      if (!res?.ok) toast(res?.error || t('errNoReply'));
    } catch {
      toast(t('errUpdated'));
    }
  }

  // 페이지 코드보다 먼저 잡으려고 window의 캡처 단계에 건다.
  addEventListener('click', (e) => intercept(e, gatedButton), true);
  addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) intercept(e, gatedShortcut);
  }, true);

  // 퀴즈를 푸는 동안 페이지를 옮기거나 버튼이 다른 일로 바뀌었으면 누르지 않는다.
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (m?.type !== 'proceed') return;
    const hit = pending;
    const pr = parsePr(location.href);
    const same = hit?.button.isConnected && hit.key === m.key && pr?.key === m.key && hit.action === m.action
      && gatedButton(hit.button, pr.platform)?.action === m.action;
    reply(Boolean(same));
    if (!same) return;
    pending = null;
    if (m.note) toast(m.note);
    replaying = true;
    try { hit.button.click(); } finally { replaying = false; }
  });

  function toast(text) {
    const host = document.createElement('pr-quiz-gate');
    const box = Object.assign(document.createElement('div'), { textContent: text, role: 'status' });
    box.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:min(480px,90vw);padding:12px 18px;border-radius:8px;background:#1c2024;color:#fff;font:14px/1.5 system-ui,sans-serif;box-shadow:0 4px 16px rgb(0 0 0/.3)';
    host.attachShadow({ mode: 'closed' }).append(box);
    document.documentElement.append(host);
    setTimeout(() => host.remove(), 6000);
  }
})();
