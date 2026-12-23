export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const endpoint = (process.env.TRANSLIT_API_URL || '').trim();
  if (!endpoint) {
    return res.status(503).json({
      error: 'TRANSLIT_API_URL not configured in Vercel environment variables.',
    });
  }

  const { words = [], lang = 'hi' } = req.body || {};
  if (!Array.isArray(words) || words.length === 0) {
    return res.status(200).json({ results: {}, count: 0 });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.TRANSLIT_SECRET) {
      headers.Authorization = `Bearer ${process.env.TRANSLIT_SECRET}`;
    }

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ words: words.slice(0, 600), lang }),
      signal: controller.signal,
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data?.detail || data?.error || `IndicXlit HTTP ${upstream.status}`,
      });
    }
    return res.status(200).json(data);
  } catch (err) {
    return res.status(502).json({
      error: err?.message || 'IndicXlit Modal endpoint unreachable',
    });
  } finally {
    clearTimeout(timer);
  }
}
