// Unified LLM Proxy + Server Failover Chain (Gemini FIRST)
// Works identically on Vercel (/api/gemini & /api/llm) and locally via Vite middleware.
//
// Failover order when user leaves API key blank:
//   1. Google Gemini (GEMINI_API_KEYS / GEMINI_API_KEY)
//   2. Groq (GROQ_API_KEYS / GROQ_API_KEY)
//   3. Inferway (INFERWAY_API_KEY / INFERWAY_LIVE_API_KEY)
//   4. OpenRouter (OPENROUTER_API_KEY)
//   5. DeepSeek (DEEPSEEK_API_KEY)
//   6. OpenAI (OPENAI_API_KEY)
//   7. Custom OpenAI-Compatible (LLM_API_KEY + LLM_BASE_URL + LLM_MODEL)

const REQUEST_TIMEOUT_MS = 35000;

const PROVIDER_PRESETS = {
  gemini: {
    label: 'gemini',
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    defaultModel: 'gemini-2.5-flash',
  },
  groq: {
    label: 'groq',
    url: 'https://api.groq.com/openai/v1/chat/completions',
    defaultModel: 'openai/gpt-oss-120b',
  },
  inferway: {
    label: 'inferway',
    url: 'https://api.inferway.ai/v1/chat/completions',
    defaultModel: 'qwen/qwen4-35b-a3b-uncensored',
  },
  openrouter: {
    label: 'openrouter',
    url: 'https://openrouter.ai/api/v1/chat/completions',
    defaultModel: 'google/gemini-2.5-flash',
  },
  deepseek: {
    label: 'deepseek',
    url: 'https://api.deepseek.com/v1/chat/completions',
    defaultModel: 'deepseek-chat',
  },
  openai: {
    label: 'openai',
    url: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
  },
  xai: {
    label: 'xai',
    url: 'https://api.x.ai/v1/chat/completions',
    defaultModel: 'grok-2-latest',
  },
  anthropic: {
    label: 'anthropic',
    url: 'https://api.anthropic.com/v1/messages',
    defaultModel: 'claude-3-5-sonnet-latest',
  },
};

function detectProviderFromKey(apiKey) {
  const k = String(apiKey || '').trim();
  if (!k) return null;
  if (k.startsWith('AIza')) return 'gemini';
  if (k.startsWith('gsk_')) return 'groq';
  if (k.startsWith('sk-or-v1-') || k.startsWith('sk-or-')) return 'openrouter';
  if (k.startsWith('sk-ant-')) return 'anthropic';
  if (k.startsWith('xai-')) return 'xai';
  return null; // Ambiguous (e.g. sk-...) -> requires explicit provider_url or falls back to OpenAI
}

function splitKeys(...values) {
  const seen = new Set();
  const out = [];
  for (const val of values) {
    for (const part of String(val || '').split(',')) {
      const key = part.trim();
      if (key && !seen.has(key)) {
        seen.add(key);
        out.push(key);
      }
    }
  }
  return out;
}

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

function validatePublicHttpsUrl(rawUrl) {
  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return { error: 'provider_url must be a valid HTTPS URL.' };
  }
  if (
    parsedUrl.protocol !== 'https:' ||
    parsedUrl.hostname === 'localhost' ||
    parsedUrl.hostname === '127.0.0.1' ||
    parsedUrl.hostname === '::1'
  ) {
    return { error: 'provider_url must be a public HTTPS URL.' };
  }
  return { url: parsedUrl.toString() };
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

async function callGeminiNative({ apiKey, model, messages, wantsJson, providerLabel }) {
  const promptText = messages.map((m) => String(m?.content || '')).join('\n\n').trim();
  const safeModel = encodeURIComponent(model || 'gemini-2.5-flash');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const payload = {
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 8192,
        ...(wantsJson ? { responseMimeType: 'application/json' } : {}),
      },
    };
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg =
        data?.error?.message || data?.error || `${providerLabel} HTTP ${resp.status}`;
      const err = new Error(msg);
      err.status = resp.status;
      throw err;
    }
    const text = cleanAssistantText(
      data?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('')
    );
    if (!text) throw new Error(`${providerLabel} returned empty content`);
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function callAnthropic({ apiKey, model, messages, providerLabel }) {
  const systemMsg = messages.find((m) => m.role === 'system')?.content || '';
  const userMessages = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || ''),
    }));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: model || PROVIDER_PRESETS.anthropic.defaultModel,
        max_tokens: 4096,
        temperature: 0.1,
        ...(systemMsg ? { system: String(systemMsg) } : {}),
        messages: userMessages,
      }),
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg =
        data?.error?.message || data?.error || `${providerLabel} HTTP ${resp.status}`;
      const err = new Error(msg);
      err.status = resp.status;
      throw err;
    }
    const text = cleanAssistantText(
      (data?.content || []).map((b) => b?.text || '').join('')
    );
    if (!text) throw new Error(`${providerLabel} returned empty content`);
    return text;
  } finally {
    clearTimeout(timer);
  }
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

  const customProviderUrl = String(body.provider_url || '').trim();
  const customApiKey = String(
    req.headers['x-llm-key'] ||
      req.headers['x-gemini-key'] ||
      body.api_key ||
      ''
  ).trim();
  const customModel = String(body.model || '').trim();

  const attempts = [];

  // 1) If the user explicitly entered an API key, auto-detect its provider and call it directly.
  if (customApiKey) {
    if (customProviderUrl) {
      const check = validatePublicHttpsUrl(customProviderUrl);
      if (check.error) return res.status(400).json({ error: check.error });
      const label = `custom:${customModel || 'openai-compatible'}`;
      attempts.push({
        provider: 'custom',
        model: customModel || 'gpt-4o-mini',
        label,
        run: () =>
          callOpenAICompat({
            url: check.url,
            apiKey: customApiKey,
            model: customModel || 'gpt-4o-mini',
            messages,
            wantsJson,
            providerLabel: label,
          }),
      });
    } else {
      const detected = detectProviderFromKey(customApiKey);
      if (!detected) {
        return res.status(400).json({
          error:
            'Could not auto-detect provider from this API key prefix (e.g. sk- is shared by OpenAI, DeepSeek, and others). Please specify the Provider URL.',
        });
      }
      const preset = PROVIDER_PRESETS[detected];
      const model = customModel || preset.defaultModel;
      const label = `${preset.label}:${model}`;
      if (detected === 'gemini') {
        attempts.push({
          provider: 'gemini',
          model,
          label,
          run: () =>
            callGeminiNative({
              apiKey: customApiKey,
              model,
              messages,
              wantsJson,
              providerLabel: label,
            }),
        });
      } else if (detected === 'anthropic') {
        attempts.push({
          provider: 'anthropic',
          model,
          label,
          run: () =>
            callAnthropic({
              apiKey: customApiKey,
              model,
              messages,
              providerLabel: label,
            }),
        });
      } else {
        attempts.push({
          provider: detected,
          model,
          label,
          run: () =>
            callOpenAICompat({
              url: preset.url,
              apiKey: customApiKey,
              model,
              messages,
              wantsJson,
              providerLabel: label,
            }),
        });
      }
    }
  } else {
    // 2) Server Failover Chain (API key input left blank) — GEMINI FIRST
    const geminiKeys = splitKeys(process.env.GEMINI_API_KEYS, process.env.GEMINI_API_KEY);
    const geminiModel = (process.env.GEMINI_MODEL || '').trim() || PROVIDER_PRESETS.gemini.defaultModel;
    for (const key of geminiKeys) {
      const label = `gemini:${geminiModel}`;
      attempts.push({
        provider: 'gemini',
        model: geminiModel,
        label,
        run: () =>
          callGeminiNative({
            apiKey: key,
            model: geminiModel,
            messages,
            wantsJson,
            providerLabel: label,
          }),
      });
    }

    const groqKeys = splitKeys(
      req.headers['x-groq-key'],
      process.env.GROQ_API_KEYS,
      process.env.GROQ_API_KEY
    );
    for (const key of groqKeys) {
      const groqPrimary = (process.env.GROQ_MODEL || '').trim() || 'openai/gpt-oss-120b';
      const groqJsonFirst = wantsJson
        ? [
            { model: 'qwen/qwen3.8-27b', effort: 'none', jsonFmt: false },
            { model: groqPrimary, effort: 'low', jsonFmt: true },
          ]
        : [
            { model: groqPrimary, effort: 'low', jsonFmt: false },
            { model: 'qwen/qwen3.8-27b', effort: 'none', jsonFmt: false },
          ];
      groqJsonFirst.push({ model: 'openai/gpt-oss-20b', effort: 'low', jsonFmt: wantsJson });

      for (const spec of groqJsonFirst) {
        const label = `groq:${spec.model}`;
        attempts.push({
          provider: 'groq',
          model: spec.model,
          label,
          run: () =>
            callOpenAICompat({
              url: PROVIDER_PRESETS.groq.url,
              apiKey: key,
              model: spec.model,
              messages,
              wantsJson: spec.jsonFmt,
              reasoningEffort: spec.effort,
              providerLabel: label,
            }),
        });
      }
    }

    // Supports both INFERWAY_API_KEY and INFERWAY_LIVE_API_KEY
    const inferwayKeys = splitKeys(
      process.env.INFERWAY_API_KEY,
      process.env.INFERWAY_LIVE_API_KEY
    );
    const inferwayModel =
      (process.env.INFERWAY_MODEL || '').trim() || PROVIDER_PRESETS.inferway.defaultModel;
    for (const key of inferwayKeys) {
      const label = `inferway:${inferwayModel}`;
      attempts.push({
        provider: 'inferway',
        model: inferwayModel,
        label,
        run: () =>
          callOpenAICompat({
            url: PROVIDER_PRESETS.inferway.url,
            apiKey: key,
            model: inferwayModel,
            messages,
            wantsJson,
            reasoningEffort: 'none',
            providerLabel: label,
          }),
      });
    }

    const openrouterKeys = splitKeys(process.env.OPENROUTER_API_KEY);
    const openrouterModel =
      (process.env.OPENROUTER_MODEL || '').trim() || PROVIDER_PRESETS.openrouter.defaultModel;
    for (const key of openrouterKeys) {
      const label = `openrouter:${openrouterModel}`;
      attempts.push({
        provider: 'openrouter',
        model: openrouterModel,
        label,
        run: () =>
          callOpenAICompat({
            url: PROVIDER_PRESETS.openrouter.url,
            apiKey: key,
            model: openrouterModel,
            messages,
            wantsJson,
            providerLabel: label,
          }),
      });
    }

    const deepseekKeys = splitKeys(process.env.DEEPSEEK_API_KEY);
    const deepseekModel =
      (process.env.DEEPSEEK_MODEL || '').trim() || PROVIDER_PRESETS.deepseek.defaultModel;
    for (const key of deepseekKeys) {
      const label = `deepseek:${deepseekModel}`;
      attempts.push({
        provider: 'deepseek',
        model: deepseekModel,
        label,
        run: () =>
          callOpenAICompat({
            url: PROVIDER_PRESETS.deepseek.url,
            apiKey: key,
            model: deepseekModel,
            messages,
            wantsJson,
            providerLabel: label,
          }),
      });
    }

    const openaiKeys = splitKeys(process.env.OPENAI_API_KEY);
    const openaiModel =
      (process.env.OPENAI_MODEL || '').trim() || PROVIDER_PRESETS.openai.defaultModel;
    for (const key of openaiKeys) {
      const label = `openai:${openaiModel}`;
      attempts.push({
        provider: 'openai',
        model: openaiModel,
        label,
        run: () =>
          callOpenAICompat({
            url: PROVIDER_PRESETS.openai.url,
            apiKey: key,
            model: openaiModel,
            messages,
            wantsJson,
            providerLabel: label,
          }),
      });
    }

    const customEnvKey = (process.env.LLM_API_KEY || '').trim();
    const customEnvUrl = (process.env.LLM_BASE_URL || '').trim();
    const customEnvModel = (process.env.LLM_MODEL || '').trim() || 'gpt-4o-mini';
    if (customEnvKey && customEnvUrl) {
      const check = validatePublicHttpsUrl(customEnvUrl);
      if (!check.error) {
        const label = `custom_env:${customEnvModel}`;
        attempts.push({
          provider: 'custom_env',
          model: customEnvModel,
          label,
          run: () =>
            callOpenAICompat({
              url: check.url,
              apiKey: customEnvKey,
              model: customEnvModel,
              messages,
              wantsJson,
              providerLabel: label,
            }),
        });
      }
    }
  }

  if (!attempts.length) {
    return res.status(401).json({
      error:
        'No LLM provider configured. Add an API key in Model Settings or configure GEMINI_API_KEY / GROQ_API_KEY / INFERWAY_LIVE_API_KEY in .env or Vercel.',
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
        _usedProvider: attempt.provider,
        _usedModel: attempt.model,
        _attempts: [...errors, `${attempt.label}: OK`],
      });
    } catch (err) {
      if (err.status === 429) sawRateLimit = true;
      errors.push(`${attempt.label}: ${err.message}`);
    }
  }

  return res.status(sawRateLimit ? 429 : 502).json({
    error: `All LLM providers failed — ${errors.join(' | ')}`,
    _attempts: errors,
  });
}