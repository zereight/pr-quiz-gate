import { readFileSync } from 'node:fs';

// 테스트에서 background.js를 Node로 돌리기 위한 최소한의 chrome API.
const area = () => {
  const data = {};
  return { data, get: async (k) => (k in data ? { [k]: structuredClone(data[k]) } : {}), set: async (o) => { Object.assign(data, structuredClone(o)); }, remove: async (k) => { delete data[k]; } };
};
const messages = JSON.parse(readFileSync(new URL('../_locales/' + (process.env.PRQ_LANG || 'en') + '/messages.json', import.meta.url)));
globalThis.location = { origin: 'chrome-extension://test' };
let listener;
let installed;
export const install = (reason) => installed({ reason });
globalThis.chrome = {
  storage: { local: area(), session: area() },
  i18n: { getUILanguage: () => process.env.PRQ_LANG || 'en', getMessage: (k, a = []) => messages[k].message.replace(/\$(\d)/g, (_, n) => a[n - 1]) },
  runtime: { onInstalled: { addListener: (f) => { installed = f; } }, onMessage: { addListener: (f) => { listener = f; } }, openOptionsPage: async () => {}, getPlatformInfo() {}, getContexts: async () => [], getURL: (p) => location.origin + '/' + p },
  tabs: { opened: [], create: async ({ url }) => { chrome.tabs.opened.push(url); } },
  sidePanel: { opened: [], setOptions: async () => {}, open: async ({ tabId }) => { if (chrome.sidePanel.broken) throw new Error('no gesture'); chrome.sidePanel.opened.push(tabId); } },
  windows: { opened: [], create: async ({ url }) => { chrome.windows.opened.push(url); } },
  scripting: { scripts: [], getRegisteredContentScripts: async () => chrome.scripting.scripts, registerContentScripts: async (s) => { chrome.scripting.scripts.push(...s); }, unregisterContentScripts: async ({ ids }) => { chrome.scripting.scripts = chrome.scripting.scripts.filter((s) => !ids.includes(s.id)); } },
  permissions: { remove: async () => true },
  action: { onClicked: { addListener() {} } },
};
export const send = (message, origin = message.type === 'gate' ? message.pr.origin : location.origin) => new Promise((resolve) => { listener(message, { origin, tab: { id: 1 } }, resolve) || resolve(undefined); });
