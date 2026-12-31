import { PROVIDERS, getSettings } from './settings.js';
import { addSite, listSites, removeSite } from './sites.js';

const $ = (id) => document.getElementById(id);
const t = (key, ...args) => chrome.i18n.getMessage(key, args.map(String));
document.documentElement.lang = chrome.i18n.getUILanguage();
document.title = t('settingsTitle');
for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);

const form = $('form');
const f = form.elements;
f.provider.append(new Option(t('oChoose'), ''), ...Object.entries(PROVIDERS).map(([id, p]) => new Option(p.name || t('oCustom'), id)));

function showProvider() {
  const id = f.provider.value;
  $('urlRow').hidden = id !== 'custom';
  $('keyRow').hidden = ['', 'ollama', 'magpie'].includes(id);
  $('ollama').hidden = id !== 'ollama';
  $('magpie').hidden = id !== 'magpie';
  $('keyLink').hidden = !PROVIDERS[id]?.keyUrl;
  $('keyLink').href = PROVIDERS[id]?.keyUrl || '';
  f.apiKey.required = Boolean(PROVIDERS[id]?.keyUrl);
}

for (const [k, v] of Object.entries(await getSettings())) if (f[k]) f[k].value = v;
showProvider();

f.provider.addEventListener('change', () => {
  f.baseUrl.value = PROVIDERS[f.provider.value]?.baseUrl || '';
  f.baseUrl.setCustomValidity('');
  f.apiKey.value = ''; // 다른 업체로 키가 넘어가지 않게 한다.
  f.model.value = '';
  $('models').replaceChildren();
  $('loadMsg').textContent = '';
  $('saved').textContent = '';
  showProvider();
});

function readForm() {
  const s = Object.fromEntries(new FormData(form));
  return { ...s, baseUrl: s.baseUrl.trim().replace(/\/+$/, ''), apiKey: s.apiKey.trim(), model: s.model.trim(), count: Number(s.count) };
}

function allow(url) {
  const { protocol, hostname } = new URL(url);
  return chrome.permissions.request({ origins: [protocol + '//' + hostname + '/*'] });
}

// 키와 코드가 암호화 없이 네트워크를 지나지 않게 한다. 이 컴퓨터 안의 서버는 괜찮다.
f.baseUrl.addEventListener('input', () => {
  const { protocol, hostname } = URL.parse(f.baseUrl.value) || {};
  const safe = protocol !== 'http:' || /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(hostname);
  f.baseUrl.setCustomValidity(safe ? '' : t('oHttps'));
});

async function ask(type, settings) {
  const res = await chrome.runtime.sendMessage({ type, settings });
  if (!res?.ok) throw new Error(res?.error || t('errNoReply'));
  return res.data;
}

$('load').addEventListener('click', async () => {
  if (![f.provider, f.baseUrl, f.apiKey].every((el) => el.reportValidity())) return;
  const s = readForm();
  if (!await allow(s.baseUrl)) { $('loadMsg').textContent = t('oDenied'); return; }
  $('loadMsg').textContent = '…';
  try {
    const models = await ask('models', s);
    $('models').replaceChildren(...models.map((id) => new Option(id, id)));
    $('loadMsg').textContent = t('oLoaded', models.length);
    f.model.focus();
  } catch (e) {
    $('loadMsg').textContent = e.message;
  }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const s = readForm();
  if (!await allow(s.baseUrl)) { $('saved').textContent = t('oDenied'); return; }
  await chrome.storage.local.set({ settings: s });
  $('saved').textContent = t('oTesting');
  $('saved').textContent = await ask('test', s).then(() => t('oWorks'), (err) => t('oFailed', err.message));
});

async function renderSites() {
  $('sites').replaceChildren(...(await listSites()).map((origin) => {
    const li = document.createElement('li');
    const remove = document.createElement('button');
    remove.textContent = t('oRemove');
    remove.onclick = () => removeSite(origin).then(renderSites);
    li.append(origin, remove);
    return li;
  }));
}
renderSites();

$('site').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { protocol, hostname } = new URL(e.target.elements.url.value);
  if (!await allow(e.target.elements.url.value)) { $('siteMsg').textContent = t('oDenied'); return; }
  try {
    await addSite(protocol + '//' + hostname);
    e.target.reset();
    $('siteMsg').textContent = t('oAdded');
  } catch (err) {
    $('siteMsg').textContent = t('oAddFail', err.message);
  }
  renderSites();
});
