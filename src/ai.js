// OpenAI 호환 AI 서버와 주고받는다.
export class AppError extends Error {
  constructor(key, ...args) {
    super(key);
    this.key = key;
    this.args = args;
  }
}

function headers({ provider, apiKey }, path) {
  const h = { 'Content-Type': 'application/json' };
  if (!apiKey) return h;
  if (provider === 'anthropic') h['anthropic-dangerous-direct-browser-access'] = 'true';
  // Anthropic은 채팅만 OpenAI 방식(Bearer)이고 모델 목록은 자체 방식이다.
  if (provider === 'anthropic' && path === '/models') Object.assign(h, { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' });
  else h.Authorization = 'Bearer ' + apiKey;
  return h;
}

async function call(settings, path, init) {
  const res = await fetch(settings.baseUrl + path, { ...init, headers: headers(settings, path), credentials: 'omit' });
  if (!res.ok) throw new AppError('errAi', res.status, (await res.text()).slice(0, 200));
  return res.text();
}

// 응답을 조각으로 받는다. 첫 응답이 30초 넘게 없으면 크롬이 서비스 워커를 끝내기 때문이다.
export async function chat(settings, messages, signal) {
  const body = await call(settings, '/chat/completions', {
    method: 'POST',
    body: JSON.stringify({ model: settings.model, messages, stream: true }),
    signal,
  });
  if (!/^data:/m.test(body)) return JSON.parse(body).choices[0].message.content;
  const chunks = body.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).filter((l) => l && l !== '[DONE]').map((l) => JSON.parse(l));
  // 200으로 시작한 뒤 스트림 안에서 오류를 알리는 서버가 있다.
  const failed = chunks.find((c) => c.error);
  if (failed) throw new AppError('errAi', 200, String(failed.error.message || JSON.stringify(failed.error)).slice(0, 200));
  return chunks.map((c) => c.choices?.[0]?.delta?.content || '').join('');
}

const NOT_CHAT = /embed|whisper|tts|dall-e|image|moderation|audio|realtime|transcribe|sora|veo|imagen/i;

export async function listModels(settings) {
  const { data = [] } = JSON.parse(await call(settings, '/models', { signal: AbortSignal.timeout(20_000) }));
  return data.map((m) => m.id).filter((id) => !NOT_CHAT.test(id)).sort();
}
