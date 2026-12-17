/**
 * LipiSync v7 Production Audio & Sync Client
 * Supports 3 Engines seamlessly:
 *   1. LipiSync Python Precision Engine (BS-RoFormer + LRCLIB + stable-ts large-v3 + Librosa Alaap)
 *   2. Groq Cloud Whisper large-v3 + Client-Side Web Audio RMS Vocal Sustain & Alaap Tail Extender
 *   3. Built-in Gemini Audio (15s Overlapping Vocal-DSP Chunks + Client-Side RMS Sustain & Alaap)
 */

export async function searchSongLyricsLRCLIB(query, engineUrl = '') {
  const q = (query || '').trim();
  if (!q) return [];
  const urls = [];
  if (engineUrl) urls.push(`${engineUrl.replace(/\/$/, '')}/api/lrclib/search?q=${encodeURIComponent(q)}`);
  urls.push(`/api/lrclib?q=${encodeURIComponent(q)}`);
  urls.push(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`);

  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      const arr = Array.isArray(data) ? data : data.results || [];
      return arr.slice(0, 8);
    } catch (_) {
      // try next endpoint
    }
  }
  return [];
}

export async function checkEngineHealth(engineUrl) {
  const base = (engineUrl || import.meta.env.VITE_ENGINE_URL || 'http://localhost:8000').replace(/\/$/, '');
  const resp = await fetch(`${base}/api/health`);
  if (!resp.ok) throw new Error('Engine offline');
  return await resp.json();
}

export async function transcribeWithPrecisionEngine({
  file,
  engineUrl,
  language = 'auto',
  contentType = 'song',
  songTitle = '',
  artistName = '',
  referenceLyrics = '',
  geminiKey = '',
}) {
  const base = (engineUrl || import.meta.env.VITE_ENGINE_URL || 'http://localhost:8000').replace(/\/$/, '');
  const form = new FormData();
  form.append('file', file);
  form.append('language', language);
  form.append('content_type', contentType);
  form.append('song_title', songTitle);
  form.append('artist_name', artistName);
  form.append('reference_lyrics', referenceLyrics);
  form.append('auto_fetch_lrclib', 'true');
  form.append('enable_alaap_extend', contentType === 'song' ? 'true' : 'false');

  const headers = {};
  if (geminiKey) headers['X-Gemini-Key'] = geminiKey;

  const resp = await fetch(`${base}/api/transcribe`, {
    method: 'POST',
    headers,
    body: form,
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Engine Error (${resp.status}): ${errText}`);
  }
  return await resp.json();
}

export function deterministicAlaapStretch(text, isDevanagari = false) {
  const clean = (text || '').trim().replace(/[.,!?]+$/, '');
  if (!clean) return clean;
  if (isDevanagari) return `${clean}...`;
  const m = clean.match(/([aeiouAEIOU])([hHyY]?)$/);
  if (m) {
    const stem = clean.slice(0, m.index);
    return `${stem}${m[1].repeat(4)}${m[2]}...`;
  }
  return `${clean}${clean.slice(-1).repeat(2)}...`;
}

/**
 * Extract 16kHz Mono Vocal-Focused PCM + 20ms RMS Envelope in browser via OfflineAudioContext
 */
export async function decodeVocalDspBuffer(file) {
  const arrayBuf = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
  const duration = decoded.duration;
  const targetSr = 16000;
  const offline = new OfflineAudioContext(1, Math.ceil(duration * targetSr), targetSr);

  const src = offline.createBufferSource();
  src.buffer = decoded;

  // Vocal-presence DSP chain (removes heavy sub-bass & hi-hat hiss)
  const hp = offline.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 140;

  const presence = offline.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2400;
  presence.Q.value = 1.1;
  presence.gain.value = 4.5;

  const lp = offline.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 7200;

  const comp = offline.createDynamicsCompressor();
  comp.threshold.value = -22;
  comp.ratio.value = 3;

  src.connect(hp);
  hp.connect(presence);
  presence.connect(lp);
  lp.connect(comp);
  comp.connect(offline.destination);
  src.start(0);

  const rendered = await offline.startRendering();
  ctx.close().catch(() => {});

  const samples = rendered.getChannelData(0);
  // 20ms RMS envelope (320 samples at 16kHz)
  const hop = 320;
  const frameCount = Math.floor(samples.length / hop);
  const rms = new Float32Array(frameCount);
  let maxRms = 1e-6;
  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    const off = i * hop;
    for (let j = 0; j < hop; j++) {
      const v = samples[off + j];
      sum += v * v;
    }
    const r = Math.sqrt(sum / hop);
    rms[i] = r;
    if (r > maxRms) maxRms = r;
  }

  // 160-bar normalized waveform for UI scrubber
  const barCount = Math.min(160, Math.max(1, frameCount));
  const waveform = [];
  const step = frameCount / barCount;
  for (let b = 0; b < barCount; b++) {
    let peak = 0;
    const s = Math.floor(b * step);
    const e = Math.min(frameCount, Math.floor((b + 1) * step));
    for (let k = s; k < e; k++) if (rms[k] > peak) peak = rms[k];
    waveform.push(Number((peak / maxRms).toFixed(3)));
  }

  return { samples, sampleRate: targetSr, duration, rms, maxRms, frameDt: hop / targetSr, waveform };
}

export function encodeWavBlob(samples, sampleRate = 16000) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buf);
  const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let off = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    off += 2;
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/**
 * Client-Side Vocal Sustain & Alaap Tail Extender + Instagram Phrase Continuity
 * Mirrors engine/sustain_alaap.py so Groq & Browser Fallback ALSO solve "Oke Jaanuuuuu..."!
 */
export function applyClientVocalSustainAndAlaap(lines, dsp, isSong = true) {
  if (!lines?.length || !dsp?.rms?.length) return lines || [];
  const { rms, maxRms, frameDt, duration } = dsp;
  const globalThresh = maxRms * 0.12;

  const out = lines.map((l) => ({
    ...l,
    words: (l.words || []).map((w) => ({ ...w, orig_end: w.end, is_alaap: false, alaap_duration: 0, sustain_tail_sec: 0 })),
  }));

  if (isSong) {
    for (let li = 0; li < out.length; li++) {
      const line = out[li];
      const nextLineStart = li + 1 < out.length ? out[li + 1].start : duration;

      for (let wi = 0; wi < line.words.length; wi++) {
        const w = line.words[wi];
        const isLast = wi === line.words.length - 1;
        const hardCap = isLast ? Math.max(w.end, nextLineStart - 0.06) : Math.max(w.end, line.words[wi + 1].start - 0.03);
        const maxScan = Math.min(hardCap, w.end + 5.0, duration);

        if (maxScan > w.end + frameDt * 2) {
          const ws = Math.max(0, Math.floor(w.start / frameDt));
          const we = Math.min(rms.length - 1, Math.floor(w.end / frameDt));
          const cap = Math.min(rms.length - 1, Math.floor(maxScan / frameDt));
          let wordPeak = globalThresh;
          for (let k = ws; k <= we; k++) if (rms[k] > wordPeak) wordPeak = rms[k];
          const localThresh = Math.max(globalThresh, wordPeak * 0.16);

          let drops = 0;
          let lastActive = we;
          for (let f = we; f <= cap; f++) {
            if (rms[f] >= localThresh) {
              lastActive = f;
              drops = 0;
            } else {
              drops++;
              if (drops >= 5) break;
            }
          }
          const extEnd = Math.min(maxScan, lastActive * frameDt + frameDt);
          if (extEnd > w.end + 0.05) w.end = Number(extEnd.toFixed(3));
        }

        const totalDur = Number((w.end - w.start).toFixed(3));
        const tailExt = Number((w.end - w.orig_end).toFixed(3));
        const isAlaap = (isLast && (tailExt >= 0.35 || totalDur >= 0.9)) || (!isLast && totalDur >= 1.25);
        w.is_alaap = isAlaap;
        w.alaap_duration = isAlaap ? totalDur : 0;
        w.sustain_tail_sec = tailExt;
      }

      if (line.words.length) {
        line.start = line.words[0].start;
        line.end = Math.max(line.end, line.words[line.words.length - 1].end);
        line.has_alaap = line.words.some((w) => w.is_alaap);
      }
    }
  }

  // Instagram Phrase Continuity (soft linger + short gap bridge)
  for (let i = 0; i < out.length; i++) {
    const line = out[i];
    if (i + 1 < out.length) {
      const gap = out[i + 1].start - line.end;
      if (gap > 0 && gap <= 1.2) {
        line.display_end = Number((out[i + 1].start - 0.04).toFixed(3));
        line.bridged_gap = true;
      } else if (gap > 1.2) {
        line.display_end = Number(Math.min(line.end + 0.32, out[i + 1].start - 0.05).toFixed(3));
        line.bridged_gap = false;
      } else {
        line.display_end = line.end;
      }
    } else {
      line.display_end = Number(Math.min(duration, line.end + 0.32).toFixed(3));
    }
  }
  return out;
}

/**
 * Timestamp-Locked Dual-Script & Strict Alaap-Only Enrichment via Vercel /api/transliterate or Gemini key
 */
export async function enrichScriptsStrictAlaap(lines, language = 'auto', geminiKey = '') {
  if (!lines.length) return lines;
  const compact = lines.map((l, li) => ({
    l: li,
    w: l.words.map((w, wi) => ({ i: wi, t: w.raw || w.en, alaap: !!w.is_alaap, hold: w.alaap_duration || 0 })),
  }));

  const prompt = `You are LipiSync Bilingual Lyric & Alaap Typography Engine (language=${language}).
Return strict JSON array with exact same indices l & i:
[{"l":0,"w":[{"i":0,"en":"Hinglish/English","hi":"Devanagari","mix":"en|hi","scale":1.0}]}]
RULES:
1. Natural Hinglish in "en", authentic (or phonetic) Devanagari in "hi".
2. STRICT ALAAP RULE: NEVER modify or add "..." to words where alaap=false. ONLY if alaap=true, stretch the trailing vowel + "..." (e.g. Jaanu -> Jaanuuuu..., जानू -> जानू...).
3. Do NOT disturb other lyrics or merge/split words.
INPUT: ${JSON.stringify(compact)}`;

  let aiMap = {};
  try {
    const endpoint = geminiKey
      ? `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`
      : `/api/transliterate`;
    const body = geminiKey
      ? { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }
      : { contents: [{ parts: [{ text: prompt }] }], model: 'gemini-2.5-flash', responseMimeType: 'application/json' };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
      const parsed = JSON.parse(raw.replace(/^```(?:json)?|```$/g, '').trim());
      for (const item of parsed) {
        aiMap[item.l] = {};
        for (const wi of item.w || []) aiMap[item.l][wi.i] = wi;
      }
    }
  } catch (_) {
    // Graceful deterministic fallback below
  }

  return lines.map((line, li) => ({
    ...line,
    words: line.words.map((w, wi) => {
      const ai = aiMap[li]?.[wi] || {};
      const baseText = w.raw || w.en || '';
      let en = String(ai.en || baseText).trim();
      let hi = String(ai.hi || baseText).trim();
      if (w.is_alaap) {
        if (!en.endsWith('...')) en = deterministicAlaapStretch(en, false);
        if (!hi.endsWith('...')) hi = deterministicAlaapStretch(hi, true);
      } else {
        if (en.endsWith('...') && !baseText.endsWith('...')) en = en.replace(/\.+$/, '');
        if (hi.endsWith('...') && !baseText.endsWith('...')) hi = hi.replace(/\.+$/, '');
      }
      return {
        ...w,
        id: w.id || `w_${li}_${wi}`,
        en,
        hi,
        raw: baseText,
        script: ai.mix === 'hi' ? 'hi' : 'en',
        scale: Number(ai.scale || (w.is_alaap ? 1.38 : 1.0)),
      };
    }),
  }));
}

/**
 * Engine Option 2: Groq Cloud Whisper large-v3 + Client-Side RMS Sustain & Strict Alaap
 */
export async function transcribeWithGroqWhisper({ file, groqKey = '', geminiKey = '', language = 'auto', contentType = 'song' }) {
  const dsp = await decodeVocalDspBuffer(file);
  const wavBlob = encodeWavBlob(dsp.samples, dsp.sampleRate);

  const form = new FormData();
  form.append('file', wavBlob, 'vocals_16k.wav');
  form.append('model', 'whisper-large-v3');
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');
  form.append('timestamp_granularities[]', 'segment');
  if (language === 'hindi' || language === 'hinglish') form.append('language', 'hi');
  else if (language === 'english') form.append('language', 'en');
  else if (language === 'punjabi') form.append('language', 'pa');

  const url = groqKey ? 'https://api.groq.com/openai/v1/audio/transcriptions' : '/api/groq-whisper';
  const headers = groqKey ? { Authorization: `Bearer ${groqKey}` } : {};

  const resp = await fetch(url, { method: 'POST', headers, body: form });
  if (!resp.ok) throw new Error(`Groq Whisper failed (${resp.status}): ${await resp.text()}`);
  const data = await resp.json();

  const rawWords = data.words || [];
  const grouped = [];
  let bucket = [];
  for (let i = 0; i < rawWords.length; i++) {
    const rw = rawWords[i];
    const token = (rw.word || '').trim();
    if (!token) continue;
    const prev = bucket[bucket.length - 1];
    if (bucket.length >= 6 || (prev && rw.start - prev.end > 0.85)) {
      grouped.push(bucket);
      bucket = [];
    }
    bucket.push({
      id: `gw_${i}`,
      en: token,
      hi: token,
      raw: token,
      script: 'en',
      scale: 1,
      start: Number(rw.start.toFixed(3)),
      end: Number(Math.max(rw.start + 0.08, rw.end).toFixed(3)),
    });
  }
  if (bucket.length) grouped.push(bucket);

  let lines = grouped.map((words, idx) => ({
    id: `line_${idx + 1}`,
    start: words[0].start,
    end: words[words.length - 1].end,
    words,
  }));

  lines = applyClientVocalSustainAndAlaap(lines, dsp, contentType === 'song');
  lines = await enrichScriptsStrictAlaap(lines, language, geminiKey);

  return {
    duration: dsp.duration,
    waveform: dsp.waveform,
    lines,
    pipeline: {
      separator: 'web_audio_vocal_dsp',
      alignment_mode: 'groq_whisper_large_v3',
      alaap_words_detected: lines.reduce((acc, l) => acc + l.words.filter((w) => w.is_alaap).length, 0),
    },
  };
}

export async function generateAiVibeStyle({ vibe, sampleLyrics, engineUrl = '', geminiKey = '' }) {
  // Try Python engine first
  if (engineUrl) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (geminiKey) headers['X-Gemini-Key'] = geminiKey;
      const res = await fetch(`${engineUrl.replace(/\/$/, '')}/api/vibe-style`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ vibe, sample_lyrics: sampleLyrics }),
      });
      if (res.ok) {
        const d = await res.json();
        if (d.style) return d.style;
      }
    } catch (_) {}
  }

  // Fallback to Vercel /api/transliterate or direct Gemini
  const prompt = `Pick best Reels lyric style JSON for vibe="${vibe}" lyrics="${sampleLyrics}".
Keys: fontPairId (editorial_romance|modern_pop|handwritten_diary|bollywood_cinema|street_hype|minimal_indie|royal_shayari|retro_lofi),
revealMode (buildup_highlight|word_pop|word_buildup|karaoke_line|typewriter|dual_script_echo),
wordTransition (silk_fade|smooth_rise|blur_dissolve|elastic_pop|mask_wipe_up|glide_right|flip_3d),
motionEffect (none|wobble|lofi_float|neon_pulse|heartbeat),
sizingStyle (en_small_hi_big|en_big_hi_small|uniform|top_big_bottom_small|last_word_bigger|hero_emphasizer|crescendo|random_editorial),
alaapVisualEffect (ethereal_bloom|letter_stretch|golden_shimmer|aura_pulse),
primaryColor (hex), accentColor (hex), moodTag (2 words).`;

  const endpoint = geminiKey
    ? `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`
    : `/api/transliterate`;
  const body = geminiKey
    ? { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.4 } }
    : { contents: [{ parts: [{ text: prompt }] }], model: 'gemini-2.5-flash', responseMimeType: 'application/json' };

  const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error('AI Vibe request failed');
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  return JSON.parse(text.replace(/^```(?:json)?|```$/g, '').trim());
}
