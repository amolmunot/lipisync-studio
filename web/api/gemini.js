// Drop-in replacement: Inferway Qwen4 35B-A3B Uncensored (1.5M free tokens/day)
//   -> Groq openai/gpt-oss-120b -> Groq qwen/qwen3.8-27b -> Groq openai/gpt-oss-20b

const REQUEST_TIMEOUT_MS = 35000;

function extractPromptAndJsonFlag(body) {
  if (body?.payload?.contents) {
    const parts = body.payload.contents.flatMap((c) => c?.parts || []);
    const text = parts.map((p) => p?.text || '').join('\n').trim();
    const wantsJson =
      body.payload?.generationConfig?.responseMimeType === 'application/json';
    return {
      messages: [{ role: 'user', content: text }],
      wantsJson,
    };
  }
  if (Array.isArray(body?.messages)) {
    return {
      messages: body.messages,
      wantsJson: Boolean(body.wantsJson),
    };
  }
  return { messages: [], wantsJson: false };
}

function cleanAssistantText(raw) {
  return String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
}

async function callOpenAICompat({
  url,
  apiKey,
  model,
  messages,
  wantsJson,
  reasoningEffort,
  providerLabel,
}) {
  const sendRequest = async (includeResponseFormat) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const payload = {
        model,
        messages,
        temperature: 0.1,
        max_tokens: 8192,
      };
      if (reasoningEffort) payload.reasoning_effort = reasoningEffort;
      if (includeResponseFormat) {
        payload.response_format = { type: 'json_object' };
      }

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const data = await resp.json().catch(() => ({}));
      return { resp, data };
    } finally {
      clearTimeout(timer);
    }
  };

  let { resp, data } = await sendRequest(wantsJson);

  if (wantsJson && !resp.ok && (resp.status === 400 || resp.status === 422)) {
    const errText = JSON.stringify(data || '');
    if (/response_format|json_object|unsupported/i.test(errText)) {
      ({ resp, data } = await sendRequest(false));
    }
  }

  if (!resp.ok) {
    const msg =
      data?.error?.message || data?.error || `${providerLabel} HTTP ${resp.status}`;
    const err = new Error(msg);
    err.status = resp.status;
    throw err;
  }

  const text = cleanAssistantText(data?.choices?.[0]?.message?.content);
  if (!text) {
    throw new Error(`${providerLabel} returned empty content`);
  }
  return text;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = req.body || {};
  const { messages, wantsJson } = extractPromptAndJsonFlag(body);
  if (!messages.length || !messages.some((m) => String(m.content || '').trim())) {
    return res.status(400).json({ error: 'Missing prompt or messages' });
  }

  const inferwayKey = (process.env.INFERWAY_API_KEY || '').trim();
  const customProviderUrl = String(body.provider_url || '').trim();
  const customApiKey = String(
    req.headers['x-llm-key'] || req.headers['x-gemini-key'] || ''
  ).trim();
  const customModel = String(body.model || '').trim();
  const groqKeys = [
    req.headers['x-groq-key'],
    ...(process.env.GROQ_API_KEYS || '').split(','),
    process.env.GROQ_API_KEY,
  ]
    .map((k) => String(k || '').trim())
    .filter((k, i, arr) => k && arr.indexOf(k) === i);

  const attempts = [];
  if (customProviderUrl && customApiKey) {
    let parsedUrl;
    try {
      parsedUrl = new URL(customProviderUrl);
    } catch {
      return res.status(400).json({ error: 'provider_url must be a valid HTTPS URL.' });
    }
    if (
      parsedUrl.protocol !== 'https:' ||
      parsedUrl.hostname === 'localhost' ||
      parsedUrl.hostname === '127.0.0.1' ||
      parsedUrl.hostname === '::1'
    ) {
      return res.status(400).json({ error: 'provider_url must be a public HTTPS URL.' });
    }
    attempts.push({
      label: `custom:${customModel || 'openai-compatible'}`,
      run: () =>
        callOpenAICompat({
          url: parsedUrl.toString(),
          apiKey: customApiKey,
          model: customModel || 'qwen/qwen3.8-27b',
          messages,
          wantsJson,
          reasoningEffort: 'none',
          providerLabel: 'custom OpenAI-compatible provider',
        }),
    });
  }
  const addGroqAttempt = (
    key,
    label,
    model,
    reasoningEffort,
    requestJsonFormat = wantsJson
  ) => {
    attempts.push({
      label,
      run: () =>
        callOpenAICompat({
          url: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: key,
          model,
          messages,
          wantsJson: requestJsonFormat,
          reasoningEffort,
          providerLabel: label,
        }),
    });
  };
  const addInferwayAttempt = () => {
    if (!inferwayKey) return;
    attempts.push({
      label: 'inferway:qwen4-35b-a3b-uncensored',
      run: () =>
        callOpenAICompat({
          url: 'https://api.inferway.ai/v1/chat/completions',
          apiKey: inferwayKey,
          model: 'qwen/qwen4-35b-a3b-uncensored',
          messages,
          wantsJson,
          reasoningEffort: 'none',
          providerLabel: 'inferway:qwen4-35b-a3b-uncensored',
        }),
    });
  };

  if (!wantsJson) addInferwayAttempt();

  for (const key of groqKeys) {
    if (wantsJson) {
      addGroqAttempt(key, 'groq:qwen/qwen3.8-27b', 'qwen/qwen3.8-27b', 'none', false);
      addGroqAttempt(key, 'groq:openai/gpt-oss-120b', 'openai/gpt-oss-120b', 'low');
    } else {
      addGroqAttempt(key, 'groq:openai/gpt-oss-120b', 'openai/gpt-oss-120b', 'low');
      addGroqAttempt(key, 'groq:qwen/qwen3.8-27b', 'qwen/qwen3.8-27b', 'none');
    }
    addGroqAttempt(key, 'groq:openai/gpt-oss-20b', 'openai/gpt-oss-20b', 'low');
  }
  if (wantsJson) addInferwayAttempt();

  if (!attempts.length) {
    return res.status(401).json({
      error:
        'No LLM provider configured. Add an API key in Model Settings or configure INFERWAY_API_KEY/GROQ_API_KEY in Vercel.',
    });
  }

  const errors = [];
  let sawRateLimit = false;

  for (const attempt of attempts) {
    try {
      const text = await attempt.run();
      res.setHeader('X-LipiSync-Provider', attempt.label);
      return res.status(200).json({
        candidates: [{ content: { parts: [{ text }] } }],
        _provider: attempt.label,
      });
    } catch (err) {
      if (err.status === 429) sawRateLimit = true;
      errors.push(`${attempt.label}: ${err.message}`);
    }
  }

  return res.status(sawRateLimit ? 429 : 502).json({
    error: `All LLM providers failed — ${errors.join(' | ')}`,
  });
}
