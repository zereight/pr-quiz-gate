// 사용자가 추가한 회사용 사이트. 크롬은 확장이 업데이트되면 등록을 지우므로 목록을 따로 저장해 두고 되살린다.
const local = chrome.storage.local;
const script = (origin) => ({ id: new URL(origin).hostname, matches: [origin + '/*'], js: ['src/detect.js', 'src/content.js'], runAt: 'document_start' });

export const listSites = async () => (await local.get('sites')).sites || [];

export async function addSite(origin) {
  await chrome.scripting.registerContentScripts([script(origin)]);
  await local.set({ sites: [...await listSites(), origin] });
}

export async function removeSite(origin) {
  await chrome.scripting.unregisterContentScripts({ ids: [script(origin).id] }).catch(() => {});
  await local.set({ sites: (await listSites()).filter((s) => s !== origin) });
  await chrome.permissions.remove({ origins: [origin + '/*'] }).catch(() => {});
}

export async function restoreSites() {
  const have = new Set((await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id));
  const missing = (await listSites()).map(script).filter((s) => !have.has(s.id));
  if (missing.length) await chrome.scripting.registerContentScripts(missing);
}
