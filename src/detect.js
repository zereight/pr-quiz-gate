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
  const labelOf = (el) => squash(el.textContent) || squash(el.value) || squash(el.getAttribute('aria-label'));
  const BUTTON = 'button, input[type=submit], [role=button]';
  const SCOPE = 'form, dialog, [role=dialog]';

  const GITHUB_MERGE =
    /^(confirm .*merge.*|merge pull request|(bypass rules and )?(squash and |rebase and )?merge|(enable|confirm) auto-merge.*|merge when ready|add to merge queue|merge without waiting.*)( \(\d+\))?$/i;

  // 리뷰 제출 창에서 "승인"이 골라졌는지 본다. 선택지를 못 찾으면 승인으로 보고 막는다.
  function approveChosen(button) {
    const scope = button.closest(SCOPE) || button.ownerDocument;
    const radios = [...scope.querySelectorAll('input[type=radio]')];
    const checked = radios.filter((r) => r.checked);
    if (!checked.length) return true;
    return checked.some((r) => /^approved?$/i.test(r.value) || /^approve\b/i.test(squash(r.labels?.[0]?.textContent)));
  }

  function commentCommand(button) {
    const scope = button.closest(SCOPE);
    if (!scope) return null;
    const text = [...scope.querySelectorAll('textarea')].map((t) => t.value)
      .concat([...scope.querySelectorAll('[contenteditable=true] p')].map((e) => e.textContent)).join('\n');
    return text.match(/^\s*\/(approve|merge)\b/m)?.[1] || null;
  }

  const RULES = {
    github(button, label) {
      if (/^submit review$/i.test(label)) return approveChosen(button) ? 'approve' : null;
      return GITHUB_MERGE.test(label) ? 'merge' : null;
    },
    gitlab(button, label) {
      const id = button.dataset.testid || '';
      if (id === 'approve-button') return button.classList.contains('btn-default') || /revoke|취소|철회/i.test(label) ? null : 'approve';
      if (id === 'submit-review-button') return approveChosen(button) ? 'approve' : commentCommand(button);
      if (id === 'merge-button' || button.closest('[data-testid=merge-immediately-button]') || button.classList.contains('accept-merge-request')) return 'merge';
      if (/^approve( additionally)?( with saml)?$/i.test(label)) return 'approve';
      if (/^(merge|merge immediately|set to auto-merge|merge when .*)$/i.test(label)) return 'merge';
      return /comment|review|댓글/i.test(id + label) ? commentCommand(button) : null;
    },
    bitbucket(button, label) {
      const names = [label, squash(button.getAttribute('aria-label'))];
      if (names.some((n) => /^(approve( this)?( pull request)?|승인)$/i.test(n))) return 'approve';
      if (names.some((n) => /^(merge( this)?( pull request)?|merge when .*|병합)$/i.test(n))) return 'merge';
      return null;
    },
  };

  function gatedButton(target, platform) {
    const button = target?.closest?.(BUTTON);
    if (!button) return null;
    const action = RULES[platform](button, labelOf(button));
    return action && { button, action };
  }

  // Cmd/Ctrl+Enter로 제출할 때: 같은 입력창 안의 승인·머지 버튼을 찾는다.
  function gatedShortcut(target, platform) {
    const scope = target?.closest?.(SCOPE);
    if (!scope) return null;
    for (const b of scope.querySelectorAll(BUTTON)) {
      const hit = gatedButton(b, platform);
      if (hit) return hit;
    }
    return null;
  }

  globalThis.PRQuizDetect = { parsePr, gatedButton, gatedShortcut };
})();
