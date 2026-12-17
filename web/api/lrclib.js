// Vercel Serverless Proxy for LRCLIB (avoids any browser User-Agent/CORS quirks)
export default async function handler(req, res) {
  const { q, track_name, artist_name } = req.query;
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (track_name) params.set('track_name', track_name);
  if (artist_name) params.set('artist_name', artist_name);

  if (!params.toString()) {
    return res.status(400).json({ error: 'Provide q or track_name' });
  }

  try {
    const upstream = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
      headers: { 'User-Agent': 'LipiSync-OpenSource/6.0 (https://github.com/lipisync/lipisync)' },
    });
    const data = await upstream.json();
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate');
    return res.status(upstream.status).json(data);
  } catch (err) {
    return res.status(502).json({ error: String(err) });
  }
}
