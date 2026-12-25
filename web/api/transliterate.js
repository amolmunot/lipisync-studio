// Vercel & local Vite serverless proxy for Modal IndicXlit CTranslate2 endpoint.
// Reads TRANSLIT_API_URL from Vercel Environment Variables or local .env.

const REQUEST_TIMEOUT_MS = 45000;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const targetUrl = String(process.env.TRANSLIT_API_URL || '').trim();
  if (!targetUrl) {
    return res.status(503).json({
      error: 'TRANSLIT_API_URL is not configured in .env or Vercel Environment Variables.',
    });
  }

  const body = req.body || {};
  const words = Array.isArray(body.words) ? body.words : [];
  const lang = String(body.lang || 'hi');
  if (!words.length) {
    return res.status(200).json({ results: {} });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const resp = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ words, lang }),
      signal: controller.signal,
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return res.status(resp.status).json({
        error: data?.error || data?.detail || `IndicXlit HTTP ${resp.status}`,
      });
    }

    return res.status(200).json(data);
  } catch (err) {
    const msg =
      err?.name === 'AbortError'
        ? 'IndicXlit request timed out (Modal cold start).'
        : err?.message || 'IndicXlit endpoint unreachable';
    return res.status(502).json({ error: msg });
  } finally {
    clearTimeout(timer);
  }
}