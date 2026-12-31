const t = (key, ...args) => chrome.i18n.getMessage(key, args.map(String));
const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};
document.documentElement.lang = chrome.i18n.getUILanguage();
document.title = t('history');
for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);

const mark = (q, j) => (j === q.answer ? t('right') : j === q.mine ? t('mine') : '');

const question = (q) => h('section', {},
  h('h3', { textContent: q.question }),
  h('ul', {}, ...q.options.map((text, j) => h('li', { className: j === q.answer ? 'right' : j === q.mine ? 'wrong' : '' },
    h('span', { textContent: text }), h('b', { textContent: mark(q, j) })))),
  h('p', { textContent: q.explanation }),
  h('pre', { textContent: (q.file ? q.file + '\n' : '') + q.evidence }));

async function render() {
  const only = decodeURIComponent(location.hash.slice(1));
  const all = (await chrome.storage.local.get('history')).history || [];
  const list = all.filter((a) => !only || a.key === only).reverse();
  $('all').hidden = !only;
  $('clear').hidden = !all.length;
  $('list').replaceChildren(...(list.length ? list.map((a) => h('article', {},
    h('h2', {}, h('a', { href: a.url, target: '_blank', rel: 'noreferrer', textContent: a.key })),
    h('small', { textContent: new Date(a.at).toLocaleString(chrome.i18n.getUILanguage()) + ' · ' + t('scoreTitle', a.right, a.total) }),
    ...a.wrong.map(question))) : [h('p', { textContent: t('historyEmpty') })]));
}

$('clear').addEventListener('click', async () => {
  if (!confirm(t('historyClearAsk'))) return;
  await chrome.storage.local.set({ history: [] });
  render();
});
addEventListener('hashchange', render);
render();
