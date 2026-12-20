export async function checkEngineHealth(engineUrl) {
  if (!engineUrl) throw new Error('No engine URL');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch(`${engineUrl.replace(/\/$/, '')}/health`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function searchSongLyricsLRCLIB(query, engineUrl = '') {
  if (engineUrl) {
    try {
      const r = await fetch(`${engineUrl.replace(/\/$/, '')}/lrclib/search?q=${encodeURIComponent(query)}`);
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d?.results)) return d.results;
      }
    } catch {}
  }
  const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error(`LRCLIB HTTP ${res.status}`);
  const rows = await res.json();
  return (Array.isArray(rows) ? rows : []).map((row, i) => ({
    id: row.id || i,
    trackName: row.trackName || row.name || query,
    artistName: row.artistName || '',
    duration: row.duration || 0,
    syncedLyrics: row.syncedLyrics || '',
    plainLyrics: row.plainLyrics || '',
  }));
}

export async function transcribeWithPrecisionEngine({
  file, engineUrl, language, contentType, songTitle, referenceLyrics, geminiKey,
}) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('language', language || 'auto');
  fd.append('content_type', contentType || 'song');
  if (songTitle) fd.append('song_title', songTitle);
  if (referenceLyrics) fd.append('reference_lyrics', referenceLyrics);
  if (geminiKey) fd.append('gemini_key', geminiKey);

  const res = await fetch(`${engineUrl.replace(/\/$/, '')}/transcribe`, {
    method: 'POST',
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

export async function generateAiVibeStyle({ vibe, sampleLyrics, engineUrl = '', geminiKey = '' }) {
  if (engineUrl) {
    const r = await fetch(`${engineUrl.replace(/\/$/, '')}/vibe-style`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vibe, sample_lyrics: sampleLyrics, gemini_key: geminiKey }),
    });
    if (r.ok) return await r.json();
  }
  throw new Error('Falling back to Gemini proxy');
}
