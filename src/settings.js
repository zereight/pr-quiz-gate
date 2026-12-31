// 모델 이름은 자주 바뀌므로 적어 두지 않고, 업체의 모델 목록에서 고르게 한다.
export const PROVIDERS = {
  openai: { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', keyUrl: 'https://platform.openai.com/api-keys' },
  anthropic: { name: 'Anthropic (Claude)', baseUrl: 'https://api.anthropic.com/v1', keyUrl: 'https://console.anthropic.com/settings/keys' },
  gemini: { name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyUrl: 'https://aistudio.google.com/apikey' },
  openrouter: { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyUrl: 'https://openrouter.ai/keys' },
  ollama: { name: 'Ollama', baseUrl: 'http://localhost:11434/v1' },
  magpie: { name: 'Magpie', baseUrl: 'http://127.0.0.1:3425/v1' },
  custom: { baseUrl: '' },
};

export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  const language = new Intl.DisplayNames(['en'], { type: 'language' }).of(chrome.i18n.getUILanguage());
  return { provider: '', baseUrl: '', model: '', apiKey: '', count: 3, language, ...settings };
}
