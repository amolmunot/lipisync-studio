export const config = {
  api: { bodyParser: { sizeLimit: '12mb' } },
};

const REQUEST_TIMEOUT_MS = 45_000;

function withTimeout(ms = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

function interpolateSegmentWords(segment) {
  const text = String(segment?.text || '').trim();
  const start = Number(segment?.start) || 0;
  const end = Math.max(start + 0.05, Number(segment?.end) || start + 0.5);
  const tokens = text.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];

  const totalChars = tokens.reduce((sum, token) => sum + Math.max(1, token.length), 0);
  const span = end - start;
  let cursor = start;
  return tokens.map((token, index) => {
    const share = Math.max(1, token.length) / totalChars * span;
    const wordStart = cursor;
    const wordEnd = index === tokens.length - 1 ? end : Math.min(end, cursor + share);
    cursor = wordEnd;
    return {
      word: token,
      start: Number(wordStart.toFixed(3)),
      end: Number(wordEnd.toFixed(3)),
    };
  });
}

async function callGroq({ apiKey, audioBuf, model, language, prompt }) {
  const fd = new FormData();
  fd.append('file', new Blob([audioBuf], { type: 'audio/wav' }), 'chunk.wav');
  fd.append('model', model);
  fd.append('response_format', 'verbose_json');
  fd.append('temperature', '0');
  fd.append('timestamp_granularities[]', 'word');
  fd.append('timestamp_granularities[]', 'segment');
  if (language) fd.append('language', language);
  if (prompt) fd.append('prompt', prompt);

  const { signal, clear } = withTimeout();
  try {
    const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: fd,
      signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const error = new Error(data?.error?.message || data?.error || `Groq HTTP ${resp.status}`);
      error.status = resp.status;
      throw error;
    }
    return {
      text: data.text || '',
      words: Array.isArray(data.words) ? data.words : [],
      segments: Array.isArray(data.segments) ? data.segments : [],
      _provider: `groq:${model}`,
    };
  } finally {
    clear();
  }
}

async function callCloudflare({ accountId, apiToken, audioBase64, language, prompt }) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/openai/whisper-large-v3-turbo`;
  const body = { audio: audioBase64, task: 'transcribe' };
  if (language) body.language = language;
  if (prompt) body.initial_prompt = prompt.slice(0, 600);

  const { signal, clear } = withTimeout();
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal,
    });
    const raw = await resp.json().catch(() => ({}));
    if (!resp.ok || raw?.success === false) {
      const error = new Error(raw?.errors?.[0]?.message || raw?.error || `Cloudflare HTTP ${resp.status}`);
      error.status = resp.status;
      throw error;
    }

    const result = raw?.result || raw;
    const segments = (Array.isArray(result?.segments) ? result.segments : []).map((segment) => ({
      start: Number(segment.start) || 0,
      end: Number(segment.end) || 0,
      text: String(segment.text || '').trim(),
    }));
    const words = [];
    for (const segment of result?.segments || []) {
      if (Array.isArray(segment.words) && segment.words.length) {
        words.push(...segment.words.map((word) => ({
          word: String(word.word || word.text || '').trim(),
          start: Number(word.start) || 0,
          end: Number(word.end) || 0,
        })));
      } else {
        words.push(...interpolateSegmentWords(segment));
      }
    }
    if (!words.length && result?.text) {
      words.push(...interpolateSegmentWords({ text: result.text, start: 0, end: 10 }));
    }

    return {
      text: result?.text || segments.map((segment) => segment.text).join(' ').trim(),
      words,
      segments,
      _provider: 'cloudflare:whisper-large-v3-turbo',
    };
  } finally {
    clear();
  }
}

async function callDeepgram({ apiKey, audioBuf, language }) {
  const params = new URLSearchParams({
    model: 'nova-3',
    smart_format: 'true',
    punctuate: 'true',
    utterances: 'true',
  });
  const normalizedLanguage = String(language || '').trim().toLowerCase();
  if (normalizedLanguage === 'en') {
    params.set('language', 'en');
  } else if (normalizedLanguage === 'hi') {
    params.set('language', 'multi');
    params.append('language_hint', 'hi');
    params.append('language_hint', 'en');
  } else {
    params.set('language', 'multi');
  }

  const { signal, clear } = withTimeout();
  try {
    const resp = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
      method: 'POST',
      headers: {
        Authorization: `Token ${apiKey}`,
        'Content-Type': 'audio/wav',
      },
      body: audioBuf,
      signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const error = new Error(data?.err_msg || data?.error || `Deepgram HTTP ${resp.status}`);
      error.status = resp.status;
      throw error;
    }

    const alternative = data?.results?.channels?.[0]?.alternatives?.[0] || {};
    const words = (Array.isArray(alternative.words) ? alternative.words : []).map((word) => ({
      word: String(word.punctuated_word || word.word || '').trim(),
      start: Number(word.start) || 0,
      end: Number(word.end) || 0,
    }));
    const utterances = Array.isArray(data?.results?.utterances) ? data.results.utterances : [];
    const segments = utterances.length
      ? utterances.map((utterance) => ({
          start: Number(utterance.start) || 0,
          end: Number(utterance.end) || 0,
          text: String(utterance.transcript || '').trim(),
        }))
      : words.length
        ? [{ start: words[0].start, end: words.at(-1).end, text: String(alternative.transcript || '').trim() }]
        : [];

    return {
      text: String(alternative.transcript || '').trim(),
      words,
      segments,
      _provider: 'deepgram:nova-3',
    };
  } finally {
    clear();
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { audioBase64, model = 'whisper-large-v3', language = '', prompt = '' } = req.body || {};
  if (!audioBase64) return res.status(400).json({ error: 'Missing audioBase64' });

  const audioBuf = Buffer.from(audioBase64, 'base64');
  const groqKeys = [
    req.headers['x-groq-key'],
    ...(process.env.GROQ_API_KEYS || '').split(','),
    process.env.GROQ_API_KEY,
  ]
    .map((key) => String(key || '').trim())
    .filter((key, index, keys) => key && keys.indexOf(key) === index);

  const cfAccountId = String(process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const cfApiToken = String(process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const deepgramKey = String(process.env.DEEPGRAM_API_KEY || '').trim();
  const attempts = [];

  for (const apiKey of groqKeys) {
    attempts.push({ name: `groq:${model}`, run: () => callGroq({ apiKey, audioBuf, model, language, prompt }) });
    if (model !== 'whisper-large-v3-turbo') {
      attempts.push({
        name: 'groq:whisper-large-v3-turbo',
        run: () => callGroq({ apiKey, audioBuf, model: 'whisper-large-v3-turbo', language, prompt }),
      });
    }
  }

  if (cfAccountId && cfApiToken) {
    attempts.push({
      name: 'cloudflare:whisper-large-v3-turbo',
      run: () => callCloudflare({ accountId: cfAccountId, apiToken: cfApiToken, audioBase64, language, prompt }),
    });
  }

  if (deepgramKey) {
    attempts.push({ name: 'deepgram:nova-3', run: () => callDeepgram({ apiKey: deepgramKey, audioBuf, language }) });
  }

  if (!attempts.length) {
    return res.status(401).json({
      error: 'No transcription provider configured. Add GROQ_API_KEY, CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN, or DEEPGRAM_API_KEY.',
    });
  }

  const errors = [];
  let sawRateLimit = false;
  for (const attempt of attempts) {
    try {
      const result = await attempt.run();
      res.setHeader('X-LipiSync-Provider', result._provider);
      return res.status(200).json(result);
    } catch (error) {
      if (error.status === 429) sawRateLimit = true;
      errors.push(`${attempt.name}: ${error.message}`);
    }
  }

  return res.status(sawRateLimit ? 429 : 502).json({
    error: `All transcription providers failed — ${errors.join(' | ')}`,
  });
}
