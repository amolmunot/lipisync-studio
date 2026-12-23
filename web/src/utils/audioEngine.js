function getEngineApiBase(engineUrl) {
  const base = String(engineUrl || '').trim().replace(/\/+$/, '').replace(/\/api$/i, '');
  return `${base}/api`;
}

function normalizeLrclibRows(rows, query) {
  return (Array.isArray(rows) ? rows : []).map((row, i) => ({
    id: row.id || i,
    trackName: row.trackName || row.name || query,
    artistName: row.artistName || '',
    duration: row.duration || 0,
    syncedLyrics: row.syncedLyrics || '',
    plainLyrics: row.plainLyrics || '',
  }));
}

export async function checkEngineHealth(engineUrl) {
  if (!engineUrl) throw new Error('No engine URL');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch(`${getEngineApiBase(engineUrl)}/health`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function searchSongLyricsLRCLIB(query, engineUrl = '') {
  if (engineUrl) {
    try {
      const r = await fetch(`${getEngineApiBase(engineUrl)}/lrclib/search?q=${encodeURIComponent(query)}`);
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d?.results)) return d.results;
      }
    } catch {}
  }

  try {
    const proxyRes = await fetch(`/api/lrclib?q=${encodeURIComponent(query)}`);
    if (proxyRes.ok) return normalizeLrclibRows(await proxyRes.json(), query);
  } catch {}

  const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error(`LRCLIB HTTP ${res.status}`);
  return normalizeLrclibRows(await res.json(), query);
}

export async function transcribeWithPrecisionEngine({
  file, engineUrl, language, contentType, songTitle, referenceLyrics,
  geminiKey, geminiModel, skipEnrichment = false,
}) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('language', language || 'auto');
  fd.append('content_type', contentType || 'song');
  if (songTitle) fd.append('song_title', songTitle);
  if (referenceLyrics) fd.append('reference_lyrics', referenceLyrics);
  fd.append('skip_enrichment', skipEnrichment ? 'true' : 'false');
  const headers = {
    ...(geminiKey ? { 'X-Gemini-Key': geminiKey } : {}),
    ...(geminiModel ? { 'X-Gemini-Model': geminiModel } : {}),
  };

  const res = await fetch(`${getEngineApiBase(engineUrl)}/transcribe`, {
    method: 'POST',
    headers,
    body: fd,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(txt || `Python engine HTTP ${res.status}`);
  }
  return await res.json();
}

export function deterministicAlaapStretch(text, isDeva = false) {
  const base = String(text || '').trim().replace(/\.+$/, '');
  if (!base) return isDeva ? 'आऽऽ...' : 'Aaah...';
  if (isDeva) return base.endsWith('ऽ') ? `${base}...` : `${base}ऽ...`;
  return `${base}...`;
}

export async function generateAiVibeStyle({ vibe, sampleLyrics, engineUrl = '', geminiKey = '', geminiModel = '' }) {
  if (engineUrl) {
    const r = await fetch(`${getEngineApiBase(engineUrl)}/vibe-style`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(geminiKey ? { 'X-Gemini-Key': geminiKey } : {}),
        ...(geminiModel ? { 'X-Gemini-Model': geminiModel } : {}),
      },
      body: JSON.stringify({ vibe, sample_lyrics: sampleLyrics }),
    });
    if (r.ok) {
      const data = await r.json();
      return data?.style || data;
    }
  }
  throw new Error('Falling back to Gemini proxy');
}
