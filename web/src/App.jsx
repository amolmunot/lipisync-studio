import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles, Upload, Play, Pause, Download, Type, Wand2,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, ShieldCheck, Search, Edit3, X,
  Cpu, Flame, Plus, Trash2, Save, Replace, Film, FileJson, FileText, Copy, Check,
  Music, Mic
} from 'lucide-react';
import {
  LATIN_FONTS, DEVANAGARI_FONTS, FONT_PAIRS, TEMPLATES, REVEAL_MODES, WORD_TRANSITIONS,
  MOTION_EFFECTS, SIZING_STYLES, ALAAP_VISUAL_EFFECTS, SCRIPT_MODES, loadGoogleFont
} from './data/templates';
import { DEMO_OKE_JAANU } from './data/demos';
import {
  searchSongLyricsLRCLIB, transcribeWithPrecisionEngine,
  checkEngineHealth, deterministicAlaapStretch, generateAiVibeStyle
} from './utils/audioEngine';
import {
  exportSRT, exportVTT, exportProjectJSON, exportWebMVideo,
  downloadTextFile, getWordDisplayText
} from './utils/exporters';

const GROQ_KEY_STORAGE = 'lipisync_groq_api_key';

// ============================================================================
// CLIENT-SIDE AUDIO, CHUNKING, LRCLIB & PROXY HELPERS
// ============================================================================

function mapLanguageToIso(hint) {
  if (hint === 'hindi') return 'hi';
  if (hint === 'english') return 'en';
  if (hint === 'punjabi') return 'pa';
  return ''; // 'auto' & 'hinglish' let Whisper auto-detect
}

function encodeMono16kWav(samples, sampleRate = 16000) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (o, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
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
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return buffer;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function decodeAudioToMono16k(file, isSong = false) {
  const arrayBuf = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    const duration = decoded.duration;
    const TARGET_RATE = 16000;
    const targetLen = Math.max(1, Math.ceil(duration * TARGET_RATE));

    let mono16k;
    try {
      const offline = new OfflineAudioContext(1, targetLen, TARGET_RATE);
      const src = offline.createBufferSource();
      src.buffer = decoded;

      // Voiceover gets a gentle 85 Hz HPF only; Song gets vocal presence EQ
      const hpf = offline.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = isSong ? 130 : 85;

      if (isSong) {
        const presence = offline.createBiquadFilter();
        presence.type = 'peaking';
        presence.frequency.value = 2400;
        presence.Q.value = 1.1;
        presence.gain.value = 4.0;
        const lpf = offline.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = 7200;
        src.connect(hpf);
        hpf.connect(presence);
        presence.connect(lpf);
        lpf.connect(offline.destination);
      } else {
        src.connect(hpf);
        hpf.connect(offline.destination);
      }

      src.start(0);
      const rendered = await offline.startRendering();
      mono16k = rendered.getChannelData(0);
    } catch {
      const srcLen = decoded.length;
      const numCh = decoded.numberOfChannels;
      const rawMono = new Float32Array(srcLen);
      for (let ch = 0; ch < numCh; ch++) {
        const data = decoded.getChannelData(ch);
        for (let i = 0; i < srcLen; i++) rawMono[i] += data[i] / numCh;
      }
      mono16k = new Float32Array(targetLen);
      const ratio = srcLen / targetLen;
      for (let i = 0; i < targetLen; i++) {
        const pos = i * ratio;
        const i0 = Math.floor(pos);
        const i1 = Math.min(srcLen - 1, i0 + 1);
        const frac = pos - i0;
        mono16k[i] = rawMono[i0] * (1 - frac) + rawMono[i1] * frac;
      }
    }

    const bars = 100;
    const step = Math.max(1, Math.floor(mono16k.length / bars));
    const rawBars = new Float32Array(bars);
    let maxRms = 0.0001;
    for (let b = 0; b < bars; b++) {
      let sum = 0;
      const s = b * step;
      const e = Math.min(mono16k.length, s + step);
      for (let i = s; i < e; i++) sum += mono16k[i] * mono16k[i];
      const rms = Math.sqrt(sum / Math.max(1, e - s));
      rawBars[b] = rms;
      if (rms > maxRms) maxRms = rms;
    }
    const waveform = Array.from(rawBars, (v) => Number(Math.min(1, v / maxRms).toFixed(2)));
    return { mono16k, sampleRate: TARGET_RATE, duration, waveform };
  } finally {
    ctx.close().catch(() => {});
  }
}

// Cuts at the quietest 150ms energy valley around every 50s (~2.1 MB base64 WAV, safe for Vercel's 4.5 MB limit)
function buildSmartChunks(mono16k, sampleRate = 16000, targetSec = 50) {
  const totalSec = mono16k.length / sampleRate;
  if (totalSec <= targetSec + 5) {
    return [{ startSec: 0, samples: mono16k }];
  }
  const chunks = [];
  let startSample = 0;
  const win = Math.floor(0.15 * sampleRate);

  while (startSample < mono16k.length) {
    const idealEnd = startSample + targetSec * sampleRate;
    if (idealEnd >= mono16k.length - 4 * sampleRate) {
      chunks.push({ startSec: startSample / sampleRate, samples: mono16k.subarray(startSample) });
      break;
    }
    const searchFrom = Math.max(startSample + sampleRate, idealEnd - 5 * sampleRate);
    const searchTo = Math.min(mono16k.length - win, idealEnd + 5 * sampleRate);
    let bestCut = idealEnd;
    let lowestRms = Infinity;
    for (let i = searchFrom; i < searchTo; i += Math.floor(0.05 * sampleRate)) {
      let sq = 0;
      for (let j = 0; j < win; j++) sq += mono16k[i + j] * mono16k[i + j];
      if (sq < lowestRms) {
        lowestRms = sq;
        bestCut = i + Math.floor(win / 2);
      }
    }
    chunks.push({ startSec: startSample / sampleRate, samples: mono16k.subarray(startSample, bestCut) });
    startSample = bestCut;
  }
  return chunks;
}

function parseLrcToLines(lrcText, totalDur = 0) {
  const tagRx = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
  const rawEntries = [];

  for (const rawLine of (lrcText || '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const timestamps = [];
    let match;
    while ((match = tagRx.exec(line)) !== null) {
      timestamps.push(parseInt(match[1], 10) * 60 + parseFloat(match[2]));
    }
    tagRx.lastIndex = 0;
    if (timestamps.length === 0) continue;
    const text = line.replace(tagRx, '').trim();
    if (!text) continue;
    for (const start of timestamps) {
      rawEntries.push({ start, text });
    }
  }

  rawEntries.sort((a, b) => a.start - b.start);

  return rawEntries.map((item, lIdx) => {
    const nextStart =
      rawEntries[lIdx + 1]?.start ?? Math.max(item.start + 3, totalDur || item.start + 4);
    const rawGap = nextStart - item.start;
    const end = Math.max(item.start + 0.4, nextStart - 0.06);
    const displayEnd = rawGap > 0 && rawGap <= 4.5 ? Math.max(end, nextStart - 0.03) : end + 0.32;
    const tokens = item.text.split(/\s+/).filter(Boolean);
    const step = (end - item.start) / Math.max(1, tokens.length);

    return {
      id: `lrc_line_${lIdx}`,
      start: Number(item.start.toFixed(2)),
      end: Number(end.toFixed(2)),
      display_end: Number(displayEnd.toFixed(2)),
      has_alaap: false,
      words: tokens.map((tok, wIdx) => ({
        id: `lrc_${lIdx}_${wIdx}`,
        en: tok,
        hi: tok,
        raw: tok,
        script: /[\u0900-\u097F]/.test(tok) ? 'hi' : 'en',
        start: Number((item.start + wIdx * step).toFixed(2)),
        end: Number((item.start + (wIdx + 1) * step).toFixed(2)),
        scale: 1,
        is_alaap: false,
        alaap_duration: 0,
      })),
    };
  });
}

function groupWhisperWordsToLines(rawWords, rawSegments, maxWordsPerLine = 5) {
  if (!rawWords.length) return [];

  // Deduplicate boundary artifacts & keep monotonic timestamps
  const cleanWords = [];
  for (const w of rawWords) {
    const txt = String(w.word || '').trim();
    if (!txt) continue;
    const start = Math.max(0, Number(w.start) || 0);
    const end = Math.max(start + 0.08, Number(w.end) || start + 0.25);
    const prev = cleanWords[cleanWords.length - 1];
    if (prev && start < prev.end - 0.08 && txt.toLowerCase() === prev.word.toLowerCase()) continue;
    cleanWords.push({
      word: txt,
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
    });
  }

  const segEnds = Array.isArray(rawSegments)
    ? rawSegments.map((s) => Number(s.end)).filter((n) => Number.isFinite(n))
    : [];

  const buckets = [];
  let current = [];
  let segIdx = 0;

  for (let i = 0; i < cleanWords.length; i++) {
    const w = cleanWords[i];
    const prev = current[current.length - 1];

    while (segIdx < segEnds.length && prev && prev.end > segEnds[segIdx] + 0.08) {
      segIdx++;
    }
    const crossedSegment = segIdx < segEnds.length && prev && prev.end <= segEnds[segIdx] + 0.08 && w.start >= segEnds[segIdx] - 0.08;
    const gap = prev ? w.start - prev.end : 0;
    const hitPunct = prev && /[.!?।]$/.test(prev.word);

    if (
      current.length > 0 &&
      (current.length >= maxWordsPerLine || gap > 0.65 || (crossedSegment && current.length >= 2) || hitPunct)
    ) {
      buckets.push(current);
      current = [];
    }
    current.push(w);
  }
  if (current.length > 0) buckets.push(current);

  return buckets.map((words, lIdx) => {
    const start = words[0].start;
    const end = words[words.length - 1].end;
    const nextStart = buckets[lIdx + 1]?.[0]?.start ?? end + 0.5;
    const gap = nextStart - end;
    const displayEnd = gap > 0 && gap <= 0.9 ? nextStart - 0.03 : Math.min(end + 0.32, nextStart - 0.03);

    return {
      id: `vo_line_${lIdx}`,
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      display_end: Number(Math.max(end, displayEnd).toFixed(2)),
      has_alaap: false,
      words: words.map((w, wIdx) => ({
        id: `vo_${lIdx}_${wIdx}`,
        en: w.word,
        hi: w.word,
        raw: w.word,
        script: /[\u0900-\u097F]/.test(w.word) ? 'hi' : 'en',
        start: w.start,
        end: w.end,
        scale: 1,
        is_alaap: false,
        alaap_duration: 0,
      })),
    };
  });
}

async function transliterateLinesViaGeminiProxy(lines, geminiKey) {
  const flatWords = lines.flatMap((l) => l.words);
  if (!flatWords.length) return lines;

  const BATCH = 50;
  const mapping = new Map();
  const headers = { 'Content-Type': 'application/json' };
  if (geminiKey?.trim()) headers['x-gemini-key'] = geminiKey.trim();

  for (let i = 0; i < flatWords.length; i += BATCH) {
    const slice = flatWords.slice(i, i + BATCH);
    const compact = slice.map((w, idx) => ({ i: idx, w: w.raw || w.en }));
    const prompt = `Convert each spoken word into BOTH natural Romanized Hinglish/English ("en") AND Hindi Devanagari ("hi", phonetic Devanagari if English). Do NOT add "...", drop words, or change meaning. Return ONLY a JSON array of the exact same length: [{"i":0,"en":"...","hi":"..."}]\nInput: ${JSON.stringify(compact)}`;

    try {
      const resp = await fetch('/api/gemini', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: 'gemini-3.6-flash',
          payload: {
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          },
        }),
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      let rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      rawText = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      const parsed = JSON.parse(rawText);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const target = slice[item.i];
          if (target) mapping.set(target.id, item);
        }
      }
    } catch {
      // Non-fatal: keep original Whisper transcription if Gemini proxy isn't configured
    }
  }

  if (mapping.size === 0) return lines;

  return lines.map((l) => ({
    ...l,
    words: l.words.map((w) => {
      const hit = mapping.get(w.id);
      if (!hit) return w;
      return {
        ...w,
        en: String(hit.en || w.en).trim(),
        hi: String(hit.hi || w.hi).trim(),
      };
    }),
  }));
}

async function transcribeVoiceoverWithGroq({
  file, groqKey, geminiKey, groqModel, languageHint, onProgress,
}) {
  onProgress?.('Decoding voice audio & generating waveform...');
  const decoded = await decodeAudioToMono16k(file, false);
  const chunks = buildSmartChunks(decoded.mono16k, decoded.sampleRate, 50);
  const isoLang = mapLanguageToIso(languageHint);
  const allWords = [];
  const allSegments = [];

  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    onProgress?.(`Voiceover Mode: Transcribing part ${i + 1}/${chunks.length} with Groq ${groqModel}...`);

    const wavBuffer = encodeMono16kWav(ch.samples, decoded.sampleRate);
    let data = null;

    // 1) Try Vercel serverless proxy /api/transcribe first (keeps GROQ_API_KEY hidden)
    const headers = { 'Content-Type': 'application/json' };
    if (groqKey?.trim()) headers['x-groq-key'] = groqKey.trim();

    let proxyResp;
    try {
      proxyResp = await fetch('/api/transcribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          audioBase64: arrayBufferToBase64(wavBuffer),
          model: groqModel,
          language: isoLang,
          prompt: '',
        }),
      });
    } catch {
      proxyResp = null;
    }

    if (proxyResp && proxyResp.ok) {
      data = await proxyResp.json();
    } else if ((!proxyResp || proxyResp.status === 404) && groqKey?.trim()) {
      // 2) Local Vite fallback when /api/transcribe doesn't exist and user pasted a Groq key
      const fd = new FormData();
      fd.append('file', new Blob([wavBuffer], { type: 'audio/wav' }), `chunk_${i}.wav`);
      fd.append('model', groqModel);
      fd.append('response_format', 'verbose_json');
      fd.append('temperature', '0');
      fd.append('timestamp_granularities[]', 'word');
      fd.append('timestamp_granularities[]', 'segment');
      if (isoLang) fd.append('language', isoLang);

      const directResp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${groqKey.trim()}` },
        body: fd,
      });
      if (!directResp.ok) {
        const errBody = await directResp.json().catch(() => ({}));
        throw new Error(errBody?.error?.message || `Groq HTTP ${directResp.status}`);
      }
      data = await directResp.json();
    } else if (!proxyResp || proxyResp.status === 404) {
      throw new Error('Server proxy /api/transcribe not found — deploy on Vercel with GROQ_API_KEY, or enter your own Groq key in Engine Settings.');
    } else {
      const errBody = await proxyResp.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || errBody?.error || `Transcribe HTTP ${proxyResp.status}`);
    }

    if (Array.isArray(data?.words)) {
      for (const w of data.words) {
        allWords.push({
          word: w.word,
          start: ch.startSec + (Number(w.start) || 0),
          end: ch.startSec + (Number(w.end) || 0),
        });
      }
    }
    if (Array.isArray(data?.segments)) {
      for (const s of data.segments) {
        allSegments.push({
          start: ch.startSec + (Number(s.start) || 0),
          end: ch.startSec + (Number(s.end) || 0),
        });
      }
    }
  }

  let lines = groupWhisperWordsToLines(allWords, allSegments, 5);

  if (languageHint !== 'english' && lines.length > 0) {
    onProgress?.('Populating Hinglish + Devanagari scripts...');
    lines = await transliterateLinesViaGeminiProxy(lines, geminiKey);
  }

  return {
    lines,
    duration: decoded.duration,
    waveform: decoded.waveform,
    pipeline: { alaap_words_detected: 0, total_words: allWords.length },
  };
}

// ============================================================================
// MINI PREVIEW COMPONENT
// ============================================================================

function LiveMiniPreview({ type, id, active }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setTick((t) => (t + 1) % 3), 850);
    return () => clearInterval(iv);
  }, []);

  const isAlaap = type === 'alaap';
  const words = isAlaap ? ['Oye', 'Jaanuuu...'] : ['Dheere', 'गम'];

  return (
    <div
      className={`h-11 w-full rounded-lg flex items-center justify-center gap-1.5 overflow-hidden px-1.5 mb-1.5 border ${
        active
          ? 'bg-gradient-to-br from-fuchsia-950/80 to-indigo-950/80 border-fuchsia-500/70'
          : 'bg-[#12121c] border-white/10'
      }`}
    >
      {words.map((w, i) => {
        const show = type === 'reveal' && id === 'word_pop' ? tick % 2 === i : tick >= i || type !== 'reveal';
        if (!show) return null;
        const isBig =
          (type === 'sizing' && id === 'en_small_hi_big' && i === 1) ||
          (type === 'sizing' && id === 'en_big_hi_small' && i === 0) ||
          (type === 'sizing' && id === 'top_big_bottom_small' && i === 0) ||
          (type === 'sizing' && (id === 'last_word_bigger' || id === 'crescendo') && i === 1);
        const cls =
          type === 'transition' ? `ls-tr-${id}` :
          type === 'motion' && id !== 'none' ? `ls-mo-${id}` :
          type === 'alaap' && id !== 'off' && i === 1 ? `ls-alaap-${id}` : '';
        return (
          <span
            key={`${id}-${i}-${type === 'transition' ? tick : 0}`}
            className={`font-bold leading-none transition-all ${cls} ${
              i === 1 ? 'text-amber-300' : 'text-white'
            }`}
            style={{ fontSize: isBig ? '13px' : '10px' }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
}

// ============================================================================
// MAIN APP
// ============================================================================

export default function App() {
  const [lines, setLines] = useState(DEMO_OKE_JAANU.lines);
  const [waveform, setWaveform] = useState(() =>
    Array.from({ length: 100 }, (_, i) => Number((0.25 + 0.6 * Math.abs(Math.sin(i * 0.28))).toFixed(2)))
  );
  const [mediaUrl, setMediaUrl] = useState(null);
  const [mediaIsVideo, setMediaIsVideo] = useState(false);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [duration, setDuration] = useState(DEMO_OKE_JAANU.duration);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [syncOffset, setSyncOffset] = useState(0);

  // Studio Styling State
  const [activeTab, setActiveTab] = useState('templates');
  const [scriptMode, setScriptMode] = useState('mix');
  const [revealMode, setRevealMode] = useState('buildup_highlight');
  const [wordTransition, setWordTransition] = useState('smooth_rise');
  const [transitionSpeed, setTransitionSpeed] = useState(260);
  const [motionEffect, setMotionEffect] = useState('none');
  const [sizingStyle, setSizingStyle] = useState('en_small_hi_big');
  const [alaapVisualEffect, setAlaapVisualEffect] = useState('ethereal_bloom');
  const [fontPairId, setFontPairId] = useState('editorial_romance');
  const [latinFont, setLatinFont] = useState('Playfair Display');
  const [devanagariFont, setDevanagariFont] = useState('Rozha One');
  const [customFontInput, setCustomFontInput] = useState('');
  const [fontSearch, setFontSearch] = useState('');

  // Colors, Stroke, Shadow, Case, Rotation, Bilingual Stack
  const [primaryColor, setPrimaryColor] = useState('#ffffff');
  const [accentColor, setAccentColor] = useState('#fbbf24');
  const [pillBg, setPillBg] = useState('transparent');
  const [strokeWidth, setStrokeWidth] = useState(0);
  const [shadowBlur, setShadowBlur] = useState(16);
  const [textCase, setTextCase] = useState('normal');
  const [rotation, setRotation] = useState(0);
  const [bilingualStack, setBilingualStack] = useState(false);
  const [textAlign, setTextAlign] = useState('center');
  const [showSafeZone, setShowSafeZone] = useState(false);

  // Custom Saved Style Kits
  const [savedKits, setSavedKits] = useState(() => {
    try { return JSON.parse(localStorage.getItem('lipisync_kits') || '[]'); } catch { return []; }
  });
  const [kitName, setKitName] = useState('');

  // Zero-Jump Top-Anchored Drag & Resize Caption Box + Smart Overflow Shift
  const [boxX, setBoxX] = useState(50);
  const [boxY, setBoxY] = useState(56);
  const [boxWidth, setBoxWidth] = useState(86);
  const [boxHeight, setBoxHeight] = useState(150);
  const [overflowShiftY, setOverflowShiftY] = useState(0);
  const stageRef = useRef(null);
  const contentRef = useRef(null);
  const mediaRef = useRef(null);

  // ASR & LRCLIB State (Fixed: 'groq_whisper' underscore matches all checks)
  const [asrEngine, setAsrEngine] = useState('groq_whisper'); // 'python_engine' | 'groq_whisper'
  const [engineUrl, setEngineUrl] = useState(import.meta.env.VITE_ENGINE_URL || 'http://localhost:8000');
  const [engineStatus, setEngineStatus] = useState('checking');
  const [geminiKey, setGeminiKey] = useState('');
  const [groqKey, setGroqKey] = useState(() => {
    try { return localStorage.getItem(GROQ_KEY_STORAGE) || ''; } catch { return ''; }
  });
  const [groqModel, setGroqModel] = useState('whisper-large-v3');
  const [contentType, setContentType] = useState('song'); // 'song' (LRCLIB) | 'voiceover' (Direct Audio)
  const [languageHint, setLanguageHint] = useState('auto');
  const [songQuery, setSongQuery] = useState('');
  const [lrclibResults, setLrclibResults] = useState([]);
  const [referenceLyrics, setReferenceLyrics] = useState('');
  const [syncedLrc, setSyncedLrc] = useState('');
  const [attachedTrackName, setAttachedTrackName] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusLog, setStatusLog] = useState('Loaded Oke Jaanu Demo — pick Song (LRCLIB) or Voiceover (Groq Whisper).');

  // AI Vibe Director
  const [vibePrompt, setVibePrompt] = useState('Melancholic late-night Bollywood rain reel, poetic and aesthetic');
  const [vibeBusy, setVibeBusy] = useState(false);

  // Modals / Drawers & Find/Replace
  const [showEditDrawer, setShowEditDrawer] = useState(false);
  const [showEngineModal, setShowEngineModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [exportProgress, setExportProgress] = useState(null);
  const [copiedFlag, setCopiedFlag] = useState(false);

  useEffect(() => {
    loadGoogleFont(latinFont);
    loadGoogleFont(devanagariFont);
  }, [latinFont, devanagariFont]);

  useEffect(() => {
    checkEngineHealth(engineUrl)
      .then(() => setEngineStatus('online'))
      .catch(() => setEngineStatus('offline'));
  }, [engineUrl]);

  // Revoke previous blob URL on change/unmount
  useEffect(() => {
    return () => {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    };
  }, [mediaUrl]);

  // Smart Overflow Shift
  useEffect(() => {
    if (!contentRef.current) return;
    const ro = new ResizeObserver(() => {
      const h = contentRef.current?.scrollHeight || 0;
      setOverflowShiftY(h > boxHeight ? -(h - boxHeight) : 0);
    });
    ro.observe(contentRef.current);
    return () => ro.disconnect();
  }, [boxHeight, lines, currentTime]);

  // Playback Clock
  useEffect(() => {
    if (!isPlaying) return;
    let raf;
    let last = performance.now();
    const step = (now) => {
      if (mediaRef.current && mediaUrl) {
        setCurrentTime(mediaRef.current.currentTime);
      } else {
        const dt = (now - last) / 1000;
        last = now;
        setCurrentTime((t) => (t + dt >= duration ? 0 : t + dt));
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, mediaUrl, duration]);

  const togglePlay = () => {
    if (mediaRef.current && mediaUrl) {
      if (isPlaying) mediaRef.current.pause();
      else mediaRef.current.play();
    }
    setIsPlaying((p) => !p);
  };

  const applyTemplate = (tpl) => {
    setScriptMode(tpl.scriptMode);
    setRevealMode(tpl.revealMode);
    setWordTransition(tpl.wordTransition);
    setMotionEffect(tpl.motionEffect);
    setSizingStyle(tpl.sizingStyle);
    setAlaapVisualEffect(tpl.alaapVisualEffect);
    setFontPairId(tpl.fontPairId);
    const fp = FONT_PAIRS.find((f) => f.id === tpl.fontPairId);
    if (fp) { setLatinFont(fp.latin); setDevanagariFont(fp.devanagari); }
    setPrimaryColor(tpl.primaryColor);
    setAccentColor(tpl.accentColor);
    setPillBg(tpl.pillBg);
    setStrokeWidth(tpl.strokeWidth || 0);
    setShadowBlur(tpl.shadowBlur ?? 16);
  };

  const saveCurrentStyleKit = () => {
    if (!kitName.trim()) return;
    const kit = {
      id: `kit_${Date.now()}`,
      name: kitName.trim(),
      badge: 'CUSTOM',
      scriptMode, revealMode, wordTransition, motionEffect, sizingStyle,
      alaapVisualEffect, fontPairId, latinFont, devanagariFont,
      primaryColor, accentColor, pillBg, strokeWidth, shadowBlur,
    };
    const next = [kit, ...savedKits];
    setSavedKits(next);
    localStorage.setItem('lipisync_kits', JSON.stringify(next));
    setKitName('');
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setUploadedFile(file);
    setMediaUrl(url);
    setMediaIsVideo(file.type.startsWith('video/'));
    setCurrentTime(0);
    setIsPlaying(false);
    setStatusLog(
      contentType === 'song'
        ? `Loaded "${file.name}" (Song Mode). Attach synced LRCLIB lyrics, then click "Run Precision Sync".`
        : `Loaded "${file.name}" (Voiceover Mode). Click "Run Precision Sync" to transcribe directly.`
    );
    e.target.value = '';
  };

  const runPrecisionSync = async () => {
    if (!uploadedFile) {
      setStatusLog('Upload an audio or video file first.');
      return;
    }

    // SONG MODE: Sync strictly from attached LRCLIB [mm:ss.xx] timestamps
    if (contentType === 'song') {
      if (!syncedLrc.trim()) {
        setActiveTab('lrclib');
        setStatusLog(
          referenceLyrics.trim()
            ? 'Attached LRCLIB lyrics have no [mm:ss.xx] timestamps. Pick a Synced LRC match, or switch to Voiceover mode to transcribe the audio directly.'
            : 'Song Mode selected — search and attach synced lyrics from LRCLIB first (or switch to Voiceover mode).'
        );
        return;
      }
      const parsed = parseLrcToLines(syncedLrc, duration);
      if (!parsed.length) {
        setActiveTab('lrclib');
        setStatusLog('Could not parse timestamps from attached LRCLIB lyrics. Pick another Synced LRC result.');
        return;
      }
      setLines(parsed);
      setStatusLog(`Synced ${parsed.length} song lines directly from LRCLIB${attachedTrackName ? ` ("${attachedTrackName}")` : ''}!`);
      // Decode waveform in the background so the Edit Drawer scrubber matches the uploaded track
      decodeAudioToMono16k(uploadedFile, true)
        .then((d) => {
          if (d.duration) setDuration(d.duration);
          if (d.waveform?.length) setWaveform(d.waveform);
        })
        .catch(() => {});
      return;
    }

    // VOICEOVER MODE: Ignore LRCLIB completely and transcribe directly from the uploaded voice
    setIsProcessing(true);
    try {
      let data;
      if (asrEngine === 'python_engine') {
        setStatusLog('Voiceover Mode: Transcribing speech with Python Engine...');
        data = await transcribeWithPrecisionEngine({
          file: uploadedFile,
          engineUrl,
          language: languageHint,
          contentType: 'voiceover',
          songTitle: '',
          referenceLyrics: '',
          geminiKey,
        });
      } else {
        data = await transcribeVoiceoverWithGroq({
          file: uploadedFile,
          groqKey,
          geminiKey,
          groqModel,
          languageHint,
          onProgress: (msg) => setStatusLog(msg),
        });
      }
      setLines(data.lines || []);
      if (data.duration) setDuration(data.duration);
      if (data.waveform?.length) setWaveform(data.waveform);
      setStatusLog(
        `Voiceover synced! ${data.lines?.length || 0} lines (${data.pipeline?.total_words || 0} words) ready.`
      );
    } catch (err) {
      setStatusLog(`Sync error: ${err.message}`);
      setShowEngineModal(true);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSearchLRCLIB = async () => {
    if (!songQuery.trim()) return;
    setStatusLog(`Searching LRCLIB for "${songQuery}"...`);
    const found = await searchSongLyricsLRCLIB(songQuery, engineStatus === 'online' ? engineUrl : '');
    setLrclibResults(found);
    setStatusLog(found.length ? `Found ${found.length} LRCLIB matches.` : 'No LRCLIB match found.');
  };

  const handleRunVibeDirector = async () => {
    setVibeBusy(true);
    try {
      const sample = lines.slice(0, 3).map((l) => l.words.map((w) => w.en).join(' ')).join(' / ');
      const style = await generateAiVibeStyle({
        vibe: vibePrompt,
        sampleLyrics: sample,
        engineUrl: engineStatus === 'online' ? engineUrl : '',
        geminiKey,
      });
      if (style.fontPairId) {
        const fp = FONT_PAIRS.find((f) => f.id === style.fontPairId);
        if (fp) { setFontPairId(fp.id); setLatinFont(fp.latin); setDevanagariFont(fp.devanagari); }
      }
      if (style.revealMode) setRevealMode(style.revealMode);
      if (style.wordTransition) setWordTransition(style.wordTransition);
      if (style.motionEffect) setMotionEffect(style.motionEffect);
      if (style.sizingStyle) setSizingStyle(style.sizingStyle);
      if (style.alaapVisualEffect) setAlaapVisualEffect(style.alaapVisualEffect);
      if (style.primaryColor) setPrimaryColor(style.primaryColor);
      if (style.accentColor) setAccentColor(style.accentColor);
      setStatusLog(`AI Vibe Director applied: ${style.moodTag || 'Custom Aesthetic'}`);
    } catch (err) {
      setStatusLog(`AI Vibe error: ${err.message}`);
    } finally {
      setVibeBusy(false);
    }
  };

  // Drag & Resize Handlers
  const startDrag = (e) => {
    if (e.target.dataset.resize || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY, ox = boxX, oy = boxY;
    const onMove = (ev) => {
      let nx = ox + ((ev.clientX - sx) / rect.width) * 100;
      let ny = oy + ((ev.clientY - sy) / rect.height) * 100;
      if (Math.abs(nx - 50) < 2.2) nx = 50;
      setBoxX(Math.max(10, Math.min(90, nx)));
      setBoxY(Math.max(8, Math.min(82, ny)));
    };
    const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResize = (dir) => (e) => {
    e.stopPropagation();
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY, ow = boxWidth, oh = boxHeight;
    const onMove = (ev) => {
      if (dir.includes('x')) {
        const dw = ((ev.clientX - sx) / rect.width) * 200;
        setBoxWidth(Math.max(36, Math.min(96, ow + dw)));
      }
      if (dir.includes('y')) {
        const dh = ev.clientY - sy;
        setBoxHeight(Math.max(48, Math.min(340, oh + dh)));
      }
    };
    const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const effectiveTime = currentTime + syncOffset;
  const activeLineIndex = useMemo(
    () => lines.findIndex((l) => effectiveTime >= l.start && effectiveTime <= (l.display_end || l.end)),
    [lines, effectiveTime]
  );
  const activeLine = activeLineIndex >= 0 ? lines[activeLineIndex] : null;
  const activeAlaapWord = useMemo(
    () => activeLine?.words?.find((w) => w.is_alaap && effectiveTime >= w.start && effectiveTime <= w.end) || null,
    [activeLine, effectiveTime]
  );

  const formatCase = (txt) => {
    if (textCase === 'upper') return txt.toUpperCase();
    if (textCase === 'lower') return txt.toLowerCase();
    return txt;
  };

  const computeWordScale = (word, idx, total, isDeva) => {
    if (sizingStyle === 'uniform') return 1;
    if (sizingStyle === 'en_small_hi_big') return isDeva ? 1.34 : 0.88;
    if (sizingStyle === 'en_big_hi_small') return isDeva ? 0.88 : 1.32;
    if (sizingStyle === 'top_big_bottom_small') return idx < Math.ceil(total / 2) ? 1.3 : 0.86;
    if (sizingStyle === 'last_word_bigger') return idx === total - 1 || word.is_alaap ? 1.46 : 0.94;
    if (sizingStyle === 'crescendo') return 0.85 + (idx / Math.max(1, total - 1)) * 0.55;
    if (sizingStyle === 'hero_emphasizer') return word.scale || 1;
    if (sizingStyle === 'random_editorial') return idx % 2 === 0 ? 1.28 : 0.86;
    return word.scale || 1;
  };

  const toggleWordAlaap = (lIdx, wIdx) => {
    setLines((prev) =>
      prev.map((l, li) => li !== lIdx ? l : {
        ...l,
        words: l.words.map((w, wi) => {
          if (wi !== wIdx) return w;
          const next = !w.is_alaap;
          return {
            ...w, is_alaap: next,
            alaap_duration: next ? Math.max(1.5, w.end - w.start) : 0,
            en: next ? deterministicAlaapStretch(w.en, false) : (w.raw || w.en.replace(/\.+$/, '')),
            hi: next ? deterministicAlaapStretch(w.hi, true) : w.hi.replace(/\.+$/, ''),
          };
        }),
      })
    );
  };

  const flipWordScript = (lIdx, wIdx) => {
    setLines((prev) =>
      prev.map((l, li) => li !== lIdx ? l : {
        ...l,
        words: l.words.map((w, wi) => wi !== wIdx ? w : { ...w, script: w.script === 'hi' ? 'en' : 'hi' }),
      })
    );
  };

  const runFindReplace = () => {
    if (!findText) return;
    const rx = new RegExp(findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    setLines((prev) =>
      prev.map((l) => ({
        ...l,
        words: l.words.map((w) => ({
          ...w,
          en: w.en.replace(rx, replaceText),
          hi: w.hi.replace(rx, replaceText),
        })),
      }))
    );
  };

  const handleExportWebM = async () => {
    setExportProgress(1);
    try {
      await exportWebMVideo({
        mediaEl: mediaRef.current,
        mediaIsVideo,
        duration,
        lines,
        scriptMode,
        revealMode,
        alaapVisualEffect,
        latinFont,
        devanagariFont,
        primaryColor,
        accentColor,
        boxY,
        syncOffset,
        onProgress: setExportProgress,
      });
    } finally {
      setTimeout(() => setExportProgress(null), 1200);
    }
  };

  const filteredLatin = LATIN_FONTS.filter((f) => f.toLowerCase().includes(fontSearch.toLowerCase()));
  const filteredDeva = DEVANAGARI_FONTS.filter((f) => f.toLowerCase().includes(fontSearch.toLowerCase()));

  return (
    <div className="min-h-screen bg-[#09090d] text-zinc-100 flex flex-col">
      {/* Top Studio Header */}
      <header className="min-h-14 py-2 border-b border-white/10 px-4 flex flex-wrap items-center justify-between gap-2 bg-[#0d0d14]/95 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-fuchsia-500 to-amber-400 flex items-center justify-center font-black text-black">L</div>
          <div>
            <h1 className="text-sm font-bold tracking-tight flex items-center gap-2">
              LipiSync Studio <span className="text-[10px] px-1.5 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-300">v7 FINAL OPEN-SOURCE</span>
            </h1>
            <p className="text-[11px] text-zinc-400">Song: LRCLIB Sync • Voiceover: Groq Whisper large-v3</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Song / Voiceover Mode Toggle */}
          <div className="flex items-center rounded-lg bg-[#14141f] border border-white/10 p-0.5 text-xs">
            <button
              onClick={() => {
                setContentType('song');
                setStatusLog('Song Mode active — search & attach synced LRCLIB lyrics to sync.');
              }}
              className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition ${
                contentType === 'song' ? 'bg-emerald-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Music className="w-3 h-3" /> Song
            </button>
            <button
              onClick={() => {
                setContentType('voiceover');
                setStatusLog('Voiceover Mode active — captions will transcribe directly from uploaded voice.');
              }}
              className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition ${
                contentType === 'voiceover' ? 'bg-fuchsia-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Mic className="w-3 h-3" /> Voiceover
            </button>
          </div>

          {/* Quick Language Hint (used in Voiceover Mode) */}
          {contentType === 'voiceover' && (
            <select
              value={languageHint}
              onChange={(e) => setLanguageHint(e.target.value)}
              title="Language Hint for Whisper"
              className="px-2 py-1.5 rounded-lg bg-[#14141f] border border-white/10 text-xs text-zinc-200"
            >
              <option value="auto">Auto Lang</option>
              <option value="hindi">Hindi (hi)</option>
              <option value="hinglish">Hinglish</option>
              <option value="english">English (en)</option>
              <option value="punjabi">Punjabi (pa)</option>
            </select>
          )}

          <button
            onClick={() => setShowEngineModal(true)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${
              asrEngine === 'python_engine' && engineStatus === 'online'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            {asrEngine === 'python_engine'
              ? (engineStatus === 'online' ? 'GPU Engine Online' : 'Engine Settings')
              : 'Groq Whisper v3'}
          </button>

          <label className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/15 cursor-pointer flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5" /> Upload Song/Reel
            <input type="file" accept="audio/*,video/*" className="hidden" onChange={handleFileUpload} />
          </label>

          {uploadedFile && (
            <button
              onClick={runPrecisionSync}
              disabled={isProcessing}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-fuchsia-500 to-amber-500 text-black hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isProcessing ? 'Syncing...' : contentType === 'song' ? 'Sync LRCLIB' : 'Run Precision Sync'}
            </button>
          )}

          <button
            onClick={() => setShowExportModal(true)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export
          </button>
        </div>
      </header>

      {/* Main 2-Column Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* Left: 9:16 Reels Preview Stage */}
        <div className="lg:col-span-5 border-r border-white/10 p-4 flex flex-col items-center justify-between bg-[#0a0a10]">
          <div className="w-full flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowEditDrawer(true)}
                className="px-2.5 py-1 rounded-md text-xs font-medium bg-white/10 hover:bg-white/15 flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5 text-fuchsia-400" /> Edit Captions ({lines.length})
              </button>
              <button
                onClick={() => setShowSafeZone((s) => !s)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border flex items-center gap-1 ${
                  showSafeZone ? 'bg-pink-500/20 border-pink-400 text-pink-200' : 'border-white/10 text-zinc-400'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" /> Safe Zone
              </button>
            </div>
            <div className="flex items-center gap-2">
              {activeAlaapWord && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 font-bold animate-pulse">
                  ✨ ALAAP HOLD ({activeAlaapWord.alaap_duration.toFixed(1)}s)
                </span>
              )}
              <span className="text-[11px] font-mono text-zinc-400">
                {currentTime.toFixed(2)}s / {duration.toFixed(2)}s
              </span>
            </div>
          </div>

          {/* 9:16 Phone Stage */}
          <div
            ref={stageRef}
            className="relative w-[300px] h-[534px] rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-gradient-to-b from-[#1a102b] via-[#121324] to-[#090910] select-none"
          >
            {mediaUrl && mediaIsVideo && (
              <video ref={mediaRef} src={mediaUrl} className="absolute inset-0 w-full h-full object-cover" onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 30)} />
            )}
            {mediaUrl && !mediaIsVideo && (
              <audio ref={mediaRef} src={mediaUrl} onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 30)} />
            )}

            {showSafeZone && (
              <div className="absolute inset-0 pointer-events-none z-20">
                <div className="absolute top-0 inset-x-0 h-14 bg-red-500/15 border-b border-dashed border-red-400/50 text-[9px] text-red-200 p-1">IG Top Bar</div>
                <div className="absolute right-0 top-1/2 -translate-y-1/2 w-12 h-48 bg-red-500/15 border-l border-dashed border-red-400/50" />
                <div className="absolute bottom-0 inset-x-0 h-28 bg-red-500/15 border-t border-dashed border-red-400/50 text-[9px] text-red-200 p-1">IG Caption & Audio Area</div>
              </div>
            )}

            {/* Zero-Jump Top-Anchored Draggable + Resizable Caption Box */}
            <div
              onPointerDown={startDrag}
              style={{
                left: `${boxX}%`,
                top: `${boxY}%`,
                width: `${boxWidth}%`,
                height: `${boxHeight}px`,
                transform: `translateX(-50%) rotate(${rotation}deg)`,
                textAlign,
              }}
              className="group absolute z-10 cursor-move p-2 rounded-lg border border-transparent hover:border-fuchsia-400/60 overflow-hidden transition-colors"
            >
              {/* Resize Handles */}
              <div data-resize="1" onPointerDown={startResize('x')} className="opacity-0 group-hover:opacity-100 absolute right-0 top-1/2 -translate-y-1/2 w-2 h-8 bg-fuchsia-400 rounded-full cursor-ew-resize" />
              <div data-resize="1" onPointerDown={startResize('y')} className="opacity-0 group-hover:opacity-100 absolute bottom-0 left-1/2 -translate-x-1/2 h-2 w-8 bg-fuchsia-400 rounded-full cursor-ns-resize" />
              <div data-resize="1" onPointerDown={startResize('xy')} className="opacity-0 group-hover:opacity-100 absolute bottom-0 right-0 w-3 h-3 bg-amber-400 rounded-full cursor-nwse-resize" />

              <div
                ref={contentRef}
                style={{ transform: `translateY(${overflowShiftY}px)`, transition: 'transform 220ms ease-out' }}
              >
                {activeLine && (
                  <>
                    <div
                      className={`flex flex-wrap gap-x-2 gap-y-1 items-baseline ${
                        textAlign === 'center' ? 'justify-center' : textAlign === 'right' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {activeLine.words.map((word, wIdx) => {
                        const isStarted = effectiveTime >= word.start;
                        const isActive = effectiveTime >= word.start && effectiveTime <= word.end;
                        if (revealMode === 'word_pop' && !isActive) return null;
                        if ((revealMode === 'word_buildup' || revealMode === 'buildup_highlight' || revealMode === 'typewriter') && !isStarted) return null;

                        const rawDisp = getWordDisplayText(word, scriptMode, wIdx, activeLineIndex);
                        const display = formatCase(rawDisp);
                        const isDeva = /[\u0900-\u097F]/.test(display);
                        const scale = computeWordScale(word, wIdx, activeLine.words.length, isDeva) * (isDeva ? 1.12 : 1);
                        const alaapActive = isActive && word.is_alaap && alaapVisualEffect !== 'off';

                        return (
                          <span
                            key={word.id}
                            className={`inline-block ls-tr-${wordTransition}`}
                            style={{ '--ls-dur': `${transitionSpeed}ms` }}
                          >
                            <span
                              className={`inline-block font-bold leading-tight px-1 rounded ${
                                motionEffect !== 'none' ? `ls-mo-${motionEffect}` : ''
                              } ${alaapActive ? `ls-alaap-${alaapVisualEffect}` : ''}`}
                              style={{
                                fontFamily: isDeva ? `"${devanagariFont}", sans-serif` : `"${latinFont}", sans-serif`,
                                fontSize: `${Math.round(22 * scale)}px`,
                                color: isActive && (revealMode === 'buildup_highlight' || revealMode === 'karaoke_line') ? accentColor : primaryColor,
                                backgroundColor: isActive && pillBg !== 'transparent' ? pillBg : 'transparent',
                                WebkitTextStroke: strokeWidth > 0 ? `${strokeWidth}px #000000` : undefined,
                                textShadow: `0 2px ${shadowBlur}px rgba(0,0,0,0.88)`,
                                '--alaap-dur': `${Math.max(1.0, word.alaap_duration || 1.8)}s`,
                              }}
                            >
                              {display}
                            </span>
                          </span>
                        );
                      })}
                    </div>

                    {(bilingualStack || revealMode === 'dual_script_echo') && (
                      <div className="mt-1.5 text-[11px] text-zinc-300/85 font-medium">
                        {activeLine.words.map((w) => (scriptMode === 'devanagari' ? w.en : w.hi)).join(' ')}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Playback & Sync Bar */}
          <div className="w-full mt-3 space-y-2">
            <div className="flex items-center gap-3">
              <button onClick={togglePlay} className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition">
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <input
                type="range" min={0} max={duration || 1} step={0.05} value={currentTime}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setCurrentTime(val);
                  if (mediaRef.current) mediaRef.current.currentTime = val;
                }}
                className="flex-1 accent-fuchsia-500"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="truncate max-w-[65%]">{statusLog}</span>
              <div className="flex items-center gap-1.5">
                <span>Sync: {syncOffset >= 0 ? `+${syncOffset.toFixed(2)}s` : `${syncOffset.toFixed(2)}s`}</span>
                <input type="range" min={-1.5} max={1.5} step={0.05} value={syncOffset} onChange={(e) => setSyncOffset(parseFloat(e.target.value))} className="w-20 accent-amber-400" />
              </div>
            </div>
          </div>
        </div>

        {/* Right: 6-Tab Creator Studio Controls */}
        <div className="lg:col-span-7 flex flex-col overflow-hidden">
          <div className="flex border-b border-white/10 px-4 bg-[#0d0d14] overflow-x-auto">
            {[
              ['templates', 'Templates'],
              ['script', 'Script & Alaap'],
              ['animate', 'Animate'],
              ['style', 'Style & Layout'],
              ['fonts', 'Fonts & AI'],
              ['lrclib', 'LRCLIB Sync'],
            ].map(([id, label]) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`px-3.5 py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition ${
                  activeTab === id ? 'border-fuchsia-500 text-white' : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {activeTab === 'templates' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {[...savedKits, ...TEMPLATES].map((tpl) => (
                    <button
                      key={tpl.id}
                      onClick={() => applyTemplate(tpl)}
                      className="p-2.5 rounded-xl bg-[#13131f] border border-white/10 hover:border-fuchsia-500/60 text-left transition"
                    >
                      <LiveMiniPreview type="reveal" id={tpl.revealMode} active={false} />
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-amber-300">{tpl.badge}</span>
                      <div className="text-xs font-semibold mt-1 truncate">{tpl.name}</div>
                    </button>
                  ))}
                </div>
                <div className="p-3 rounded-xl bg-[#13131f] border border-white/10 flex gap-2">
                  <input value={kitName} onChange={(e) => setKitName(e.target.value)} placeholder="Save current look as Custom Style Kit..." className="flex-1 px-3 py-1.5 rounded-lg bg-[#0b0b12] border border-white/10 text-xs" />
                  <button onClick={saveCurrentStyleKit} className="px-3 py-1.5 rounded-lg bg-fuchsia-600 text-xs font-semibold flex items-center gap-1"><Save className="w-3.5 h-3.5" /> Save Kit</button>
                </div>
              </div>
            )}

            {activeTab === 'script' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">Writing Script Mode</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {SCRIPT_MODES.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setScriptMode(m.id)}
                        className={`p-3 rounded-xl text-xs font-semibold border transition ${
                          scriptMode === m.id
                            ? 'bg-fuchsia-500/20 border-fuchsia-500 text-white'
                            : 'bg-[#13131f] border-white/10 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-2 flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5" /> Alaap / Sustained Note Visual Effect
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {ALAAP_VISUAL_EFFECTS.map((ef) => (
                      <button key={ef.id} onClick={() => setAlaapVisualEffect(ef.id)} className={`p-2 rounded-xl border ${alaapVisualEffect === ef.id ? 'bg-amber-500/15 border-amber-400' : 'bg-[#13131f] border-white/10'}`}>
                        <LiveMiniPreview type="alaap" id={ef.id} active={alaapVisualEffect === ef.id} />
                        <div className="text-xs font-medium text-center">{ef.name}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input type="checkbox" checked={bilingualStack} onChange={(e) => setBilingualStack(e.target.checked)} className="accent-fuchsia-500" />
                  Show Dual-Line Bilingual Subtitle Stack underneath main lyric
                </label>
              </div>
            )}

            {activeTab === 'animate' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">Caption Reveal Mode</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {REVEAL_MODES.map((m) => (
                      <button key={m.id} onClick={() => setRevealMode(m.id)} className={`p-2 rounded-xl border ${revealMode === m.id ? 'border-fuchsia-500 bg-fuchsia-500/15' : 'border-white/10 bg-[#13131f]'}`}>
                        <LiveMiniPreview type="reveal" id={m.id} active={revealMode === m.id} />
                        <div className="text-xs font-medium text-center">{m.name}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Word Transition (Zero-Glitch)</h3>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                      <span>Speed: {transitionSpeed}ms</span>
                      <input type="range" min={120} max={600} step={20} value={transitionSpeed} onChange={(e) => setTransitionSpeed(Number(e.target.value))} className="w-24 accent-fuchsia-500" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {WORD_TRANSITIONS.map((t) => (
                      <button key={t.id} onClick={() => setWordTransition(t.id)} className={`p-2 rounded-xl border ${wordTransition === t.id ? 'border-fuchsia-500 bg-fuchsia-500/15' : 'border-white/10 bg-[#13131f]'}`}>
                        <LiveMiniPreview type="transition" id={t.id} active={wordTransition === t.id} />
                        <div className="text-xs font-medium text-center">{t.name}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">Motion Effect (None First)</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {MOTION_EFFECTS.map((m) => (
                      <button key={m.id} onClick={() => setMotionEffect(m.id)} className={`p-2 rounded-xl border ${motionEffect === m.id ? 'border-fuchsia-500 bg-fuchsia-500/15' : 'border-white/10 bg-[#13131f]'}`}>
                        <LiveMiniPreview type="motion" id={m.id} active={motionEffect === m.id} />
                        <div className="text-xs font-medium text-center">{m.name}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">Dynamic Text Sizing Style</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {SIZING_STYLES.map((s) => (
                      <button key={s.id} onClick={() => setSizingStyle(s.id)} className={`p-2 rounded-xl border ${sizingStyle === s.id ? 'border-fuchsia-500 bg-fuchsia-500/15' : 'border-white/10 bg-[#13131f]'}`}>
                        <LiveMiniPreview type="sizing" id={s.id} active={sizingStyle === s.id} />
                        <div className="text-xs font-medium text-center">{s.name}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'style' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                <div className="space-y-3 p-4 rounded-xl bg-[#13131f] border border-white/10">
                  <div className="font-bold text-zinc-300">Alignment & Case</div>
                  <div className="flex gap-2">
                    {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]].map(([al, Icon]) => (
                      <button key={al} onClick={() => setTextAlign(al)} className={`p-2 rounded-lg border ${textAlign === al ? 'border-fuchsia-500 bg-fuchsia-500/20' : 'border-white/10 bg-[#0b0b12]'}`}><Icon className="w-4 h-4" /></button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    {[['normal', 'Normal'], ['upper', 'UPPER'], ['lower', 'lower']].map(([c, lbl]) => (
                      <button key={c} onClick={() => setTextCase(c)} className={`px-3 py-1.5 rounded-lg border ${textCase === c ? 'border-fuchsia-500 bg-fuchsia-500/20' : 'border-white/10 bg-[#0b0b12]'}`}>{lbl}</button>
                    ))}
                  </div>
                  <div>
                    <label className="text-zinc-400">Rotation: {rotation}°</label>
                    <input type="range" min={-15} max={15} value={rotation} onChange={(e) => setRotation(Number(e.target.value))} className="w-full accent-fuchsia-500" />
                  </div>
                </div>

                <div className="space-y-3 p-4 rounded-xl bg-[#13131f] border border-white/10">
                  <div className="font-bold text-zinc-300">Colors, Pill, Stroke & Shadow</div>
                  <div className="flex gap-4">
                    <label className="flex flex-col gap-1">Text <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="w-10 h-8 rounded" /></label>
                    <label className="flex flex-col gap-1">Accent <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-10 h-8 rounded" /></label>
                    <label className="flex flex-col gap-1">Pill <button onClick={() => setPillBg(pillBg === 'transparent' ? '#facc15' : 'transparent')} className="px-2 py-1.5 rounded border border-white/15">{pillBg === 'transparent' ? 'Off' : 'On'}</button></label>
                  </div>
                  <div>
                    <label className="text-zinc-400">Stroke Width: {strokeWidth}px</label>
                    <input type="range" min={0} max={4} step={0.5} value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} className="w-full accent-fuchsia-500" />
                  </div>
                  <div>
                    <label className="text-zinc-400">Shadow Glow: {shadowBlur}px</label>
                    <input type="range" min={0} max={32} value={shadowBlur} onChange={(e) => setShadowBlur(Number(e.target.value))} className="w-full accent-fuchsia-500" />
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'fonts' && (
              <div className="space-y-5">
                {/* AI Vibe & Font Director */}
                <div className="p-4 rounded-xl bg-gradient-to-br from-fuchsia-950/40 to-indigo-950/40 border border-fuchsia-500/30 space-y-2.5">
                  <div className="text-xs font-bold flex items-center gap-1.5"><Wand2 className="w-4 h-4 text-fuchsia-400" /> AI Vibe & Font Director</div>
                  <div className="flex gap-2">
                    <input value={vibePrompt} onChange={(e) => setVibePrompt(e.target.value)} className="flex-1 px-3 py-2 rounded-lg bg-[#0b0b12] border border-white/15 text-xs" />
                    <button onClick={handleRunVibeDirector} disabled={vibeBusy} className="px-4 py-2 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-bold">
                      {vibeBusy ? 'Directing...' : 'Auto-Style'}
                    </button>
                  </div>
                </div>

                {/* Curated Pairs */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">Curated Latin + Devanagari Pairings</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {FONT_PAIRS.map((fp) => (
                      <button key={fp.id} onClick={() => { setFontPairId(fp.id); setLatinFont(fp.latin); setDevanagariFont(fp.devanagari); }} className={`p-2.5 rounded-xl border text-left ${fontPairId === fp.id ? 'border-fuchsia-500 bg-fuchsia-500/15' : 'border-white/10 bg-[#13131f]'}`}>
                        <div className="text-xs font-bold">{fp.name}</div>
                        <div className="text-[11px] text-zinc-400">{fp.latin} + {fp.devanagari} • {fp.vibe}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Market Font Explorer + Live Custom Google Font Loader */}
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <input value={fontSearch} onChange={(e) => setFontSearch(e.target.value)} placeholder="Search 80+ Latin & Devanagari Google Fonts..." className="flex-1 px-3 py-1.5 rounded-lg bg-[#13131f] border border-white/15 text-xs" />
                    <input value={customFontInput} onChange={(e) => setCustomFontInput(e.target.value)} placeholder="Load ANY Google Font name..." className="w-52 px-3 py-1.5 rounded-lg bg-[#13131f] border border-white/15 text-xs" />
                    <button onClick={() => { if (customFontInput.trim()) { loadGoogleFont(customFontInput.trim()); setLatinFont(customFontInput.trim()); setCustomFontInput(''); } }} className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-semibold">Load</button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-2.5 rounded-xl bg-[#13131f] border border-white/10 max-h-40 overflow-y-auto space-y-1">
                      <div className="text-[10px] font-bold text-zinc-400 uppercase mb-1">English / Hinglish Font ({latinFont})</div>
                      {filteredLatin.map((f) => (
                        <button key={f} onClick={() => setLatinFont(f)} className={`block w-full text-left px-2 py-1 rounded text-xs ${latinFont === f ? 'bg-fuchsia-500/25 text-white' : 'text-zinc-300 hover:bg-white/5'}`}>{f}</button>
                      ))}
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#13131f] border border-white/10 max-h-40 overflow-y-auto space-y-1">
                      <div className="text-[10px] font-bold text-zinc-400 uppercase mb-1">Devanagari Font ({devanagariFont})</div>
                      {filteredDeva.map((f) => (
                        <button key={f} onClick={() => setDevanagariFont(f)} className={`block w-full text-left px-2 py-1 rounded text-xs ${devanagariFont === f ? 'bg-amber-500/25 text-amber-200' : 'text-zinc-300 hover:bg-white/5'}`}>{f}</button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'lrclib' && (
              <div className="space-y-4">
                <p className="text-xs text-zinc-400">
                  In <b>Song Mode</b>, captions sync directly from <b>LRCLIB</b> <code>[mm:ss.xx]</code> timestamps (instant, zero API quota). Switch to <b>Voiceover Mode</b> in the header to transcribe directly from the uploaded audio instead.
                </p>
                <div className="flex gap-2">
                  <input
                    value={songQuery}
                    onChange={(e) => setSongQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearchLRCLIB()}
                    placeholder="Search song & artist (e.g., Ok Jaanu A.R. Rahman)..."
                    className="flex-1 px-3 py-2 rounded-lg bg-[#13131f] border border-white/15 text-xs"
                  />
                  <button onClick={handleSearchLRCLIB} className="px-4 py-2 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-semibold flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5" /> Search
                  </button>
                </div>

                {attachedTrackName && (
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-xs">
                    <span className="text-emerald-200 truncate">
                      Attached: <b>{attachedTrackName}</b> {syncedLrc ? '(Synced LRC ready)' : '(Plain only — no timestamps)'}
                    </span>
                    <button
                      onClick={() => {
                        setSyncedLrc('');
                        setReferenceLyrics('');
                        setAttachedTrackName('');
                        setStatusLog('Cleared attached LRCLIB lyrics.');
                      }}
                      className="text-zinc-400 hover:text-white text-[11px] ml-2"
                    >
                      Clear
                    </button>
                  </div>
                )}

                {lrclibResults.length > 0 && (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {lrclibResults.map((r) => (
                      <div key={r.id} className="p-2.5 rounded-lg bg-[#13131f] border border-white/10 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold flex items-center gap-2 truncate">
                            <span className="truncate">{r.trackName}</span>
                            <span
                              className={`text-[9px] px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                                r.syncedLyrics
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-zinc-700/40 text-zinc-400 border border-white/10'
                              }`}
                            >
                              {r.syncedLyrics ? 'SYNCED LRC' : 'PLAIN ONLY'}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-400">{r.artistName} • {Math.round(r.duration || 0)}s</div>
                        </div>
                        <button
                          onClick={() => {
                            const hasSync = Boolean(r.syncedLyrics);
                            setReferenceLyrics(r.plainLyrics || '');
                            setSyncedLrc(r.syncedLyrics || '');
                            setAttachedTrackName(`${r.trackName}${r.artistName ? ` — ${r.artistName}` : ''}`);
                            setContentType('song');
                            if (hasSync) {
                              const parsed = parseLrcToLines(r.syncedLyrics, duration);
                              if (parsed.length > 0) {
                                setLines(parsed);
                                setStatusLog(`Synced ${parsed.length} lines directly from LRCLIB for "${r.trackName}"!`);
                              } else {
                                setStatusLog(`Attached "${r.trackName}" synced lyrics.`);
                              }
                            } else {
                              setStatusLog(`Attached plain lyrics for "${r.trackName}" (no [mm:ss.xx] timestamps in LRCLIB).`);
                            }
                          }}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold shrink-0 ${
                            r.syncedLyrics ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-zinc-700 hover:bg-zinc-600'
                          }`}
                        >
                          {r.syncedLyrics ? 'Attach & Sync' : 'Attach'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <textarea
                  rows={6}
                  value={syncedLrc || referenceLyrics}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (/\[\d+:\d+(?:\.\d+)?\]/.test(val)) setSyncedLrc(val);
                    else { setSyncedLrc(''); setReferenceLyrics(val); }
                  }}
                  placeholder="Paste [mm:ss.xx] synced LRC lyrics here (auto-filled when you attach a Synced LRC track above)..."
                  className="w-full p-3 rounded-xl bg-[#13131f] border border-white/15 text-xs font-mono"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible Edit Captions Drawer */}
      {showEditDrawer && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-2xl bg-[#0e0e17] border-l border-white/15 h-full flex flex-col">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <h2 className="text-sm font-bold">Edit Captions, Waveform Scrubber & Alaap Sustains</h2>
              <button onClick={() => setShowEditDrawer(false)} className="p-1 rounded hover:bg-white/10"><X className="w-4 h-4" /></button>
            </div>

            {/* Interactive Vocal Waveform Scrubber */}
            <div className="p-3 border-b border-white/10 bg-[#0a0a12]">
              <div className="text-[10px] text-zinc-400 mb-1">Vocal Stem Waveform (click anywhere to seek)</div>
              <div
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const pct = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
                  const t = pct * duration;
                  setCurrentTime(t);
                  if (mediaRef.current) mediaRef.current.currentTime = t;
                }}
                className="h-12 flex items-end gap-[2px] cursor-pointer"
              >
                {waveform.map((v, i) => {
                  const activeBar = i / waveform.length <= currentTime / (duration || 1);
                  return (
                    <div key={i} style={{ height: `${Math.max(12, v * 100)}%` }} className={`flex-1 rounded-t ${activeBar ? 'bg-fuchsia-500' : 'bg-zinc-700'}`} />
                  );
                })}
              </div>
            </div>

            {/* Premiere-Style Find & Replace */}
            <div className="p-3 border-b border-white/10 flex gap-2 bg-[#11111c]">
              <input value={findText} onChange={(e) => setFindText(e.target.value)} placeholder="Find word..." className="flex-1 px-2.5 py-1.5 rounded bg-[#0a0a12] border border-white/10 text-xs" />
              <input value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder="Replace with..." className="flex-1 px-2.5 py-1.5 rounded bg-[#0a0a12] border border-white/10 text-xs" />
              <button onClick={runFindReplace} className="px-3 py-1.5 rounded bg-indigo-600 text-xs font-semibold flex items-center gap-1"><Replace className="w-3.5 h-3.5" /> Replace</button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {lines.map((line, lIdx) => (
                <div key={line.id} className="p-3 rounded-xl bg-[#151523] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                    <span>Line {lIdx + 1} • {line.start.toFixed(2)}s → {(line.display_end || line.end).toFixed(2)}s</span>
                    <div className="flex items-center gap-2">
                      {line.has_alaap && <span className="text-amber-300 font-sans font-bold">✨ Alaap Extended</span>}
                      <button onClick={() => setLines((prev) => prev.filter((_, i) => i !== lIdx))} className="text-red-400 hover:text-red-300"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {line.words.map((w, wIdx) => (
                      <div key={w.id} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0d0d16] border border-white/10 text-xs">
                        <button onClick={() => flipWordScript(lIdx, wIdx)} title="Flip EN ↔ हिंदी">{getWordDisplayText(w, scriptMode, wIdx, lIdx)}</button>
                        <button onClick={() => toggleWordAlaap(lIdx, wIdx)} title="Toggle Strict Alaap Stretch (...)" className={`text-[10px] px-1 rounded ${w.is_alaap ? 'bg-amber-500/30 text-amber-200 font-bold' : 'bg-white/5 text-zinc-500'}`}>~</button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Pro Export Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#11111c] border border-white/15 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Pro Export Studio</h2>
              <button onClick={() => setShowExportModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2.5 text-xs">
              <button onClick={handleExportWebM} disabled={exportProgress !== null} className="w-full p-3 rounded-xl bg-gradient-to-r from-fuchsia-600 to-indigo-600 font-bold flex items-center justify-between">
                <span className="flex items-center gap-2"><Film className="w-4 h-4" /> Export 9:16 Captioned Video (.WebM)</span>
                <span>{exportProgress !== null ? `${exportProgress}%` : '720×1280'}</span>
              </button>
              <button onClick={() => downloadTextFile('lipisync.srt', exportSRT(lines, scriptMode))} className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 hover:border-fuchsia-500/50 flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-300" /> Download Subtitles (.SRT — Premiere / CapCut / Filmora)
              </button>
              <button onClick={() => downloadTextFile('lipisync.vtt', exportVTT(lines, scriptMode))} className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 hover:border-fuchsia-500/50 flex items-center gap-2">
                <FileText className="w-4 h-4 text-sky-300" /> Download Web Subtitles (.VTT)
              </button>
              <button onClick={() => downloadTextFile('lipisync-project.json', exportProjectJSON({ lines, scriptMode, revealMode, wordTransition, motionEffect, sizingStyle, alaapVisualEffect, latinFont, devanagariFont }), 'application/json')} className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 hover:border-fuchsia-500/50 flex items-center gap-2">
                <FileJson className="w-4 h-4 text-emerald-300" /> Save Full LipiSync Project (.JSON)
              </button>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(
                    lines.map((l, lIdx) => l.words.map((w, wIdx) => getWordDisplayText(w, scriptMode, wIdx, lIdx)).join(' ')).join('\n')
                  );
                  setCopiedFlag(true);
                  setTimeout(() => setCopiedFlag(false), 1500);
                }}
                className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 flex items-center gap-2"
              >
                {copiedFlag ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-zinc-400" />}
                {copiedFlag ? 'Copied Styled Lyrics!' : 'Copy Styled Lyrics to Clipboard'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Engine Connection Modal */}
      {showEngineModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#11111c] border border-white/15 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Precision Audio Engine Settings</h2>
              <button onClick={() => setShowEngineModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-zinc-400 block mb-1">Active Speech Recognition Engine (Voiceover Mode)</label>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => setAsrEngine('python_engine')} className={`p-2 rounded-lg border font-semibold ${asrEngine === 'python_engine' ? 'border-fuchsia-500 bg-fuchsia-500/20' : 'border-white/10 bg-[#0a0a12]'}`}>Python GPU Engine</button>
                  <button onClick={() => setAsrEngine('groq_whisper')} className={`p-2 rounded-lg border font-semibold ${asrEngine === 'groq_whisper' ? 'border-fuchsia-500 bg-fuchsia-500/20' : 'border-white/10 bg-[#0a0a12]'}`}>Groq Whisper v3</button>
                </div>
              </div>
              {asrEngine === 'python_engine' ? (
                <div>
                  <label className="text-zinc-400 block mb-1">Python Engine URL (Local / Modal / HF Space / Colab)</label>
                  <input value={engineUrl} onChange={(e) => setEngineUrl(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#0a0a12] border border-white/15" />
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div>
                    <label className="text-zinc-400 block mb-1">Groq Model</label>
                    <select value={groqModel} onChange={(e) => setGroqModel(e.target.value)} className="w-full px-2 py-2 rounded-lg bg-[#0a0a12] border border-white/15">
                      <option value="whisper-large-v3">whisper-large-v3 (Best accuracy)</option>
                      <option value="whisper-large-v3-turbo">whisper-large-v3-turbo (Fastest / cheapest)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-zinc-400 block mb-1">Optional Groq API Key (saved locally; leave blank if set in Vercel env)</label>
                    <input
                      type="password"
                      value={groqKey}
                      onChange={(e) => {
                        setGroqKey(e.target.value);
                        try { localStorage.setItem(GROQ_KEY_STORAGE, e.target.value); } catch {}
                      }}
                      placeholder="gsk_..."
                      className="w-full px-3 py-2 rounded-lg bg-[#0a0a12] border border-white/15"
                    />
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-zinc-400 block mb-1">Audio Mode</label>
                  <select value={contentType} onChange={(e) => setContentType(e.target.value)} className="w-full px-2 py-2 rounded-lg bg-[#0a0a12] border border-white/15">
                    <option value="song">Song (LRCLIB Sync Only)</option>
                    <option value="voiceover">Voiceover (Direct Transcription)</option>
                  </select>
                </div>
                <div>
                  <label className="text-zinc-400 block mb-1">Language Hint</label>
                  <select value={languageHint} onChange={(e) => setLanguageHint(e.target.value)} className="w-full px-2 py-2 rounded-lg bg-[#0a0a12] border border-white/15">
                    <option value="auto">Auto-Detect</option>
                    <option value="hindi">Hindi / Bollywood</option>
                    <option value="hinglish">Hinglish (Auto)</option>
                    <option value="english">English</option>
                    <option value="punjabi">Punjabi</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-zinc-400 block mb-1">Optional Gemini API Key Override (for Hinglish ↔ हिंदी tagging)</label>
                <input type="password" value={geminiKey} onChange={(e) => setGeminiKey(e.target.value)} placeholder="AIza..." className="w-full px-3 py-2 rounded-lg bg-[#0a0a12] border border-white/15" />
              </div>
            </div>
            <button
              onClick={() => {
                checkEngineHealth(engineUrl).then(() => setEngineStatus('online')).catch(() => setEngineStatus('offline'));
                setShowEngineModal(false);
              }}
              className="w-full py-2 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-bold"
            >
              Save & Test Connection
            </button>
          </div>
        </div>
      )}
    </div>
  );
}