// 주소에서 PR을 알아내고, 누른 버튼이 승인·머지인지 판별한다.
// 콘텐츠 스크립트(일반 스크립트)와 테스트에서 함께 쓰므로 전역에 붙인다.
(() => {
  const PATHS = [
    ['github', /^\/([^/]+\/[^/]+)\/pull\/(\d+)(?:\/|$)/],
    ['gitlab', /^\/(.+?)\/-\/merge_requests\/(\d+)(?:\/|$)/],
    ['bitbucket', /^\/([^/]+\/[^/]+)\/pull-requests\/(\d+)(?:\/|$)/],
  ];

  function parsePr(href) {
    const { origin, host, pathname } = new URL(href);
    for (const [platform, re] of PATHS) {
      const m = pathname.match(re);
      if (!m) continue;
      const [, repo, number] = m;
      return { platform, origin, repo, number, repoKey: host + '/' + repo, key: host + '/' + repo + '#' + number };
    }
    return null;
  }

  const squash = (s) => (s || '').replace(/\s+/g, ' ').trim();

  // GitHub는 버튼 안에 단축키 표시(⌘⏎)를 함께 넣는다. 그 글자는 이름에서 뺀다.
  function labelOf(el) {
    const copy = el.cloneNode(true);
    copy.querySelectorAll('kbd, [data-component=trailingVisual]').forEach((k) => k.remove());
    return squash(copy.textContent) || squash(el.value) || squash(el.getAttribute('aria-label'));
  }

  const BUTTON = 'button, input[type=submit], [role=button]';
  const SCOPE = 'form, dialog, [role=dialog]';

  const GITHUB_MERGE = new RegExp('^(' + [
    'confirm .*(merge|enqueue).*',
    'merge pull request',
    '(bypass rules and )?(squash and |rebase and )?merge( stack)?',
    'enqueue (stack|pull request)',
    'queue and force solo merge',
    'enable auto-merge.*',
    'merge when ready',
    'add to merge queue',
    'merge without waiting.*',
  ].join('|') + ')( \\([^)]*\\))?$', 'i');

  // 리뷰 제출 창에서 "승인"이 골라졌는지 본다. 선택지를 못 찾으면 승인으로 보고 막는다.
  function approveChosen(button) {
    // 버튼과 선택지가 서로 다른 묶음에 있을 수 있어, 선택지가 나올 때까지 바깥으로 넓혀 찾는다.
    let scope = button.parentElement;
    while (scope && !scope.querySelector('input[type=radio]')) scope = scope.parentElement;
    const checked = [...(scope?.querySelectorAll('input[type=radio]') || [])].filter((r) => r.checked);
    if (!checked.length) return true;
    return checked.some((r) => /^approved?$/i.test(r.value) || /^approve\b/i.test(squash(r.labels?.[0]?.textContent)));
  }

  // GitLab은 댓글에 적은 명령으로도 승인·머지가 된다.
  function commentCommand(button) {
    const scope = button.closest(SCOPE);
    if (!scope) return null;
    const text = [...scope.querySelectorAll('textarea')].map((t) => t.value)
      .concat([...scope.querySelectorAll('[contenteditable=true] p')].map((e) => e.textContent)).join('\n');
    if (/^\s*\/merge\b/m.test(text)) return 'merge';
    return /^\s*\/(approve|submit_review\s+approved?)\b/m.test(text) ? 'approve' : null;
  }

  const GITLAB_MERGE = '[data-testid=merge-button], [data-testid=merge-immediately-button], [data-testid*=merge-now-], [data-testid=process-merge-train], .accept-merge-request';
  const GITLAB_POST = /^(comment-button|comment-now-button|add-comment-now-button|reply-comment-button|start-review-button|add-to-review-button|close-reopen-button)$/;

  const RULES = {
    github(button, label) {
      if (/^submit review$/i.test(label) || button.dataset.telemetryAction === 'pull_requests.review.submit') {
        return approveChosen(button) ? 'approve' : null;
      }
      return GITHUB_MERGE.test(label) ? 'merge' : null;
    },
    gitlab(button, label) {
      const id = button.dataset.testid || '';
      // 승인 취소 버튼은 같은 이름표를 쓰지만 색(btn-default)이 다르다. 화면 언어와 상관없이 구별된다.
      if (id === 'approve-button') return button.classList.contains('btn-default') || /revoke|취소|철회/i.test(label) ? null : 'approve';
      if (id === 'submit-review-button') return approveChosen(button) ? 'approve' : commentCommand(button);
      if (button.closest(GITLAB_MERGE)) return 'merge';
      if (/^approve( additionally)?( with saml)?$/i.test(label)) return 'approve';
      if (/^(merge|merge immediately|merge now\b.*|set to auto-merge|merge when .*)$/i.test(label)) return 'merge';
      if (GITLAB_POST.test(id) || /^(comment|reply|add comment now|start a review|add to review|댓글)/i.test(label)) return commentCommand(button);
      return null;
    },
    bitbucket(button, label) {
      const names = [label, squash(button.getAttribute('aria-label'))];
      if (names.some((n) => /^(approve( this)?( pull request)?|승인)$/i.test(n))) return 'approve';
      if (names.some((n) => /^(merge( this)?( pull request)?|merge when .*|add to merge queue|병합)$/i.test(n))) return 'merge';
      // 창을 여는 버튼은 두고, 창 안에서 제출하는 버튼만 본다.
      if (/^(finish|submit|publish) review$/i.test(label) && button.closest(SCOPE)) return approveChosen(button) ? 'approve' : null;
      return null;
    },
  };

  function gatedButton(target, platform) {
    const button = target?.closest?.(BUTTON);
    if (!button) return null;
    const action = RULES[platform](button, labelOf(button));
    return action && { button, action };
  }

  function gatedInside(scope, platform, accept = () => true) {
    for (const b of scope.querySelectorAll(BUTTON)) {
      const hit = gatedButton(b, platform);
      if (hit && accept(b)) return hit;
    }
    return null;
  }

  // Cmd/Ctrl+Enter로 제출할 때: 같은 입력창 안의 승인·머지 버튼을 찾는다.
  function gatedShortcut(target, platform) {
    const scope = target?.closest?.(SCOPE);
    if (scope) return gatedInside(scope, platform);
    // GitHub의 머지 확인 칸은 form이 아니다. 다른 입력창이 섞이기 전까지만 바깥으로 넓혀 찾는다.
    const accept = (b) => /^(confirm|submit) /i.test(labelOf(b));
    for (let el = target; el?.querySelectorAll && el.querySelectorAll('textarea').length <= 1; el = el.parentElement) {
      const hit = gatedInside(el, platform, accept);
      if (hit) return hit;
    }
    return null;
  }

  globalThis.PRQuizDetect = { parsePr, gatedButton, gatedShortcut };
})();
