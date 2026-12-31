import { readFileSync } from 'node:fs';

// 테스트에서 background.js를 Node로 돌리기 위한 최소한의 chrome API.
const area = () => {
  const data = {};
  return { data, get: async (k) => (k in data ? { [k]: structuredClone(data[k]) } : {}), set: async (o) => { Object.assign(data, structuredClone(o)); }, remove: async (k) => { delete data[k]; } };
};
const messages = JSON.parse(readFileSync(new URL('../_locales/' + (process.env.PRQ_LANG || 'en') + '/messages.json', import.meta.url)));
globalThis.location = { origin: 'chrome-extension://test' };
let listener;
globalThis.chrome = {
  storage: { local: area(), session: area() },
  i18n: { getUILanguage: () => process.env.PRQ_LANG || 'en', getMessage: (k, a = []) => messages[k].message.replace(/\$(\d)/g, (_, n) => a[n - 1]) },
  runtime: { onInstalled: { addListener() {} }, onMessage: { addListener: (f) => { listener = f; } }, openOptionsPage: async () => {}, getPlatformInfo() {} },
  action: { onClicked: { addListener() {} } },
};
export const send = (message, origin = location.origin) => new Promise((resolve) => { listener(message, { origin }, resolve) || resolve(undefined); });
