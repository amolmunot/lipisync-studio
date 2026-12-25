import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  MEGA_TEMPLATES,
  MEGA_TEMPLATE_CATEGORIES,
  MEGA_COLOR_PALETTES,
  MEGA_REVEAL_MODES,
  MEGA_WORD_TRANSITIONS,
  MEGA_ALAAP_EFFECTS,
  MEGA_MOTION_EFFECTS,
  MEGA_SIZING_STYLES,
  LATIN_FONTS,
  DEVANAGARI_FONTS,
  FONT_PAIRS,
  SCRIPT_MODES,
  loadGoogleFont,
  loadMegaFonts,
} from './data/megaTemplates';
import { StageOverlays } from './components/StageOverlays';
import { CaptionRenderer } from './components/CaptionRenderer';
import {
  Sparkles, Upload, Play, Pause, Download, Wand2,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, ShieldCheck, Search, Edit3, X,
  Cpu, Flame, Trash2, Save, Replace, Film, FileJson, FileText, Copy, Check,
  Music, Mic, AlertTriangle, RefreshCw, FolderOpen, Share2, RotateCcw
} from 'lucide-react';
import { DEMO_OKE_JAANU } from './data/demos';
import {
  searchSongLyricsLRCLIB, transcribeWithPrecisionEngine,
  checkEngineHealth, deterministicAlaapStretch, generateAiVibeStyle
} from './utils/audioEngine';
import FloatingDevanagariKeyboard from './components/FloatingDevanagariKeyboard';
import {
  exportSRT, exportVTT, exportProjectJSON, exportWebMVideo,
  downloadTextFile, getWordDisplayText
} from './utils/exporters';

const GROQ_KEY_STORAGE = 'lipisync_groq_api_key';
const GEMINI_KEY_STORAGE = 'lipisync_gemini_api_key';

const PROVIDER_NAME_TO_URL = {
  openai: 'https://api.openai.com/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  google: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  together: 'https://api.together.xyz/v1/chat/completions',
  togetherai: 'https://api.together.xyz/v1/chat/completions',
  fireworks: 'https://api.fireworks.ai/inference/v1/chat/completions',
  fireworksai: 'https://api.fireworks.ai/inference/v1/chat/completions',
  mistral: 'https://api.mistral.ai/v1/chat/completions',
  perplexity: 'https://api.perplexity.ai/chat/completions',
  xai: 'https://api.x.ai/v1/chat/completions',
  grok: 'https://api.x.ai/v1/chat/completions',
  deepinfra: 'https://api.deepinfra.com/v1/openai/chat/completions',
  cerebras: 'https://api.cerebras.ai/v1/chat/completions',
  cohere: 'https://api.cohere.ai/compatibility/v1/chat/completions',
  novita: 'https://api.novita.ai/v3/openai/chat/completions',
  siliconflow: 'https://api.siliconflow.com/v1/chat/completions',
  sambanova: 'https://api.sambanova.ai/v1/chat/completions',
  hyperbolic: 'https://api.hyperbolic.xyz/v1/chat/completions',
  anyscale: 'https://api.endpoints.anyscale.com/v1/chat/completions',
  inferway: 'https://api.inferway.ai/v1/chat/completions',
  huggingface: 'https://router.huggingface.co/v1/chat/completions',
  ollama: 'http://localhost:11434/v1/chat/completions',
  lmstudio: 'http://localhost:1234/v1/chat/completions',
};

function resolveProviderUrlInput(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  if (/^https?:\/\//i.test(txt)) return txt;
  const slug = txt.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (PROVIDER_NAME_TO_URL[slug]) return PROVIDER_NAME_TO_URL[slug];
  for (const [k, url] of Object.entries(PROVIDER_NAME_TO_URL)) {
    if (k.startsWith(slug) && slug.length >= 3) return url;
  }
  return '';
}

const AMBIGUOUS_PROVIDER_PRESETS = [
  ['https://api.openai.com/v1/chat/completions', 'OpenAI (api.openai.com)'],
  ['https://api.deepseek.com/v1/chat/completions', 'DeepSeek (api.deepseek.com)'],
  ['https://api.together.xyz/v1/chat/completions', 'Together AI (api.together.xyz)'],
  ['https://api.fireworks.ai/inference/v1/chat/completions', 'Fireworks AI (api.fireworks.ai)'],
  ['https://api.mistral.ai/v1/chat/completions', 'Mistral AI (api.mistral.ai)'],
  ['https://api.perplexity.ai/chat/completions', 'Perplexity (api.perplexity.ai)'],
  ['__custom__', 'Custom OpenAI-compatible URL...'],
];

const LLM_PROVIDER_LABELS = {
  gemini: 'Gemini (Auto-detected)',
  groq: 'Groq (Auto-detected)',
  openrouter: 'OpenRouter (Auto-detected)',
  anthropic: 'Anthropic (Auto-detected)',
  xai: 'xAI (Auto-detected)',
  inferway: 'Inferway',
  deepseek: 'DeepSeek',
  openai: 'OpenAI',
};

const LLM_MODEL_CATALOG = [
  { id: 'gemini-2.5-flash', provider: 'gemini', label: 'Gemini 2.5 Flash (Fast, default)' },
  { id: 'gemini-2.5-pro', provider: 'gemini', label: 'Gemini 2.5 Pro' },
  { id: 'gemini-2.0-flash', provider: 'gemini', label: 'Gemini 2.0 Flash' },
  { id: 'openai/gpt-oss-120b', provider: 'groq', label: 'Groq GPT-OSS 120B' },
  { id: 'qwen/qwen3.8-27b', provider: 'groq', label: 'Groq Qwen 3.8 27B' },
  { id: 'openai/gpt-oss-20b', provider: 'groq', label: 'Groq GPT-OSS 20B' },
  { id: 'llama-3.3-70b-versatile', provider: 'groq', label: 'Groq Llama 3.3 70B' },
  { id: 'qwen/qwen4-35b-a3b-uncensored', provider: 'inferway', label: 'Inferway Qwen4 35B-A3B' },
  { id: 'google/gemini-2.5-flash', provider: 'openrouter', label: 'OpenRouter Gemini 2.5 Flash' },
  { id: 'anthropic/claude-3.5-sonnet', provider: 'openrouter', label: 'OpenRouter Claude 3.5 Sonnet' },
  { id: 'deepseek-chat', provider: 'deepseek', label: 'DeepSeek Chat' },
  { id: 'deepseek-reasoner', provider: 'deepseek', label: 'DeepSeek Reasoner' },
  { id: 'gpt-4o-mini', provider: 'openai', label: 'OpenAI GPT-4o Mini' },
  { id: 'gpt-4.1-mini', provider: 'openai', label: 'OpenAI GPT-4.1 Mini' },
  { id: 'claude-3-5-sonnet-latest', provider: 'anthropic', label: 'Claude 3.5 Sonnet' },
  { id: 'grok-2-latest', provider: 'xai', label: 'xAI Grok 2' },
];

function detectLlmProviderFromKey(apiKey) {
  const k = String(apiKey || '').trim();
  if (!k) return null;
  if (k.startsWith('AIza')) return 'gemini';
  if (k.startsWith('gsk_')) return 'groq';
  if (k.startsWith('sk-or-v1-') || k.startsWith('sk-or-')) return 'openrouter';
  if (k.startsWith('sk-ant-')) return 'anthropic';
  if (k.startsWith('xai-')) return 'xai';
  return 'ambiguous';
}


const GEMINI_MODEL_STORAGE = 'lipisync_gemini_model';
const LLM_PROVIDER_URL_STORAGE = 'lipisync_llm_provider_url';
const TRANSLIT_MODE_STORAGE = 'lipisync_translit_mode';
const DEFAULT_LLM_MODEL = 'qwen/qwen3.8-27b';
const LARGE_VIDEO_BYTES = 200 * 1024 * 1024;
const ASPECT_OPTIONS = [
  { id: 'original', label: 'Original', ratio: null },
  { id: '9:16', label: '9:16 Reels', ratio: 9 / 16 },
  { id: '4:5', label: '4:5 Portrait', ratio: 4 / 5 },
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '16:9', label: '16:9 Landscape', ratio: 16 / 9 },
];
const QUALITY_OPTIONS = [
  { id: 'hd', label: 'HD', longSide: 1920 },
  { id: '2k', label: '2K', longSide: 2560 },
  { id: '4k', label: '4K', longSide: 3840 },
];
const FRAME_RATES = [24, 30, 60];
const PREVIEW_BACKGROUNDS = [
  { id: 'midnight', label: 'Midnight', value: 'linear-gradient(145deg,#1e1033,#121120 56%,#08080e)' },
  { id: 'sunset', label: 'Sunset', value: 'linear-gradient(145deg,#431407,#9f1239 48%,#7c2d12)' },
  { id: 'aurora', label: 'Aurora', value: 'linear-gradient(145deg,#042f2e,#0f766e 48%,#312e81)' },
  { id: 'neon', label: 'Neon', value: 'radial-gradient(circle at 30% 20%,#d946ef55,transparent 38%),linear-gradient(145deg,#09090b,#312e81 55%,#0f172a)' },
  { id: 'paper', label: 'Studio Paper', value: 'radial-gradient(circle at 50% 15%,#fef3c7,#d6d3d1 58%,#78716c)' },
];
const createPlaceholderWaveform = () =>
  Array.from({ length: 100 }, (_, i) => Number((0.25 + 0.6 * Math.abs(Math.sin(i * 0.28))).toFixed(2)));

// ============================================================================
// UTILITY HELPERS: SCRIPT, LRC, ROMAN FALLBACK, AUDIO, CHUNKING & PROXIES
// ============================================================================

const DEVA_RX = /[\u0900-\u097F]/;

function getAspectRatio(aspectId, sourceWidth = 0, sourceHeight = 0) {
  const option = ASPECT_OPTIONS.find((item) => item.id === aspectId);
  if (option?.ratio) return option.ratio;
  if (sourceWidth > 0 && sourceHeight > 0) return sourceWidth / sourceHeight;
  return 9 / 16;
}

function getExportDimensions(aspectId, sourceWidth = 0, sourceHeight = 0, quality = 'hd') {
  const longSide = QUALITY_OPTIONS.find((item) => item.id === quality)?.longSide || 1920;
  if (aspectId === 'original' && sourceWidth > 0 && sourceHeight > 0) {
    const ratio = sourceWidth / sourceHeight;
    if (ratio >= 1) return { width: longSide, height: Math.max(2, Math.round(longSide / ratio)) };
    return { width: Math.max(2, Math.round(longSide * ratio)), height: longSide };
  }
  if (aspectId === '9:16') return { width: Math.round(longSide * 9 / 16), height: longSide };
  if (aspectId === '4:5') return { width: Math.round(longSide * 4 / 5), height: longSide };
  if (aspectId === '1:1') return { width: longSide, height: longSide };
  if (aspectId === '16:9') return { width: longSide, height: Math.round(longSide * 9 / 16) };
  return { width: Math.round(longSide * 9 / 16), height: longSide };
}

function reflowCaptionLines(lines, captionLineCount, wordsPerLine) {
  const maxWords = Math.max(1, captionLineCount) * Math.max(1, wordsPerLine);
  const next = [];
  lines.forEach((line, lineIndex) => {
    const words = line.words || [];
    if (!words.length) return;
    for (let offset = 0; offset < words.length; offset += maxWords) {
      const chunk = words.slice(offset, offset + maxWords);
      const chunkIndex = Math.floor(offset / maxWords);
      next.push({
        ...line,
        id: `${line.id || `line_${lineIndex}`}_caption_${chunkIndex}`,
        start: chunk[0]?.start ?? line.start,
        end: chunk[chunk.length - 1]?.end ?? line.end,
        display_end: chunk[chunk.length - 1]?.end ?? line.display_end ?? line.end,
        words: chunk,
        has_alaap: chunk.some((word) => word.is_alaap),
      });
    }
  });
  return next;
}

const DEVA_VOWELS = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ऍ': 'e',
};
const DEVA_MATRAS = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e',
};
const DEVA_CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l',
};
const DEVA_NUKTA = {
  'क': 'q', 'ख': 'kh', 'ग': 'gh', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f',
};

function romanizeDevanagariWord(word) {
  if (!DEVA_RX.test(word || '')) return String(word || '');
  const chars = Array.from(String(word).normalize('NFD'));
  const units = [];

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '\u093C') continue;
    if (DEVA_CONSONANTS[ch]) {
      let base = DEVA_CONSONANTS[ch];
      if (chars[i + 1] === '\u093C' && DEVA_NUKTA[ch]) {
        base = DEVA_NUKTA[ch];
        i++;
      }
      units.push({ type: 'c', text: base, vowel: 'a', hasHalant: false, explicitVowel: false });
    } else if (ch === '\u094D') {
      const prev = units[units.length - 1];
      if (prev && prev.type === 'c') { prev.vowel = ''; prev.hasHalant = true; }
    } else if (DEVA_MATRAS[ch]) {
      const prev = units[units.length - 1];
      if (prev && prev.type === 'c') { prev.vowel = DEVA_MATRAS[ch]; prev.explicitVowel = true; }
      else units.push({ type: 'v', text: DEVA_MATRAS[ch] });
    } else if (DEVA_VOWELS[ch]) {
      units.push({ type: 'v', text: DEVA_VOWELS[ch] });
    } else if (ch === '\u0902' || ch === '\u0901') {
      const next = chars[i + 1];
      units.push({ type: 'n', text: next && 'पफबभम'.includes(next) ? 'm' : 'n' });
    } else if (ch === '\u0903') {
      units.push({ type: 'n', text: 'h' });
    } else if (ch === '।' || ch === '॥') {
      units.push({ type: 'other', text: '' });
    } else {
      units.push({ type: 'other', text: ch });
    }
  }

  const cCount = units.filter((u) => u.type === 'c').length;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.type !== 'c' || u.explicitVowel || u.hasHalant) continue;
    const prev = units[i - 1];
    const next = units[i + 1];
    const isLastSound =
      !next ||
      next.type === 'other' ||
      (next.type === 'n' && (!units[i + 2] || units[i + 2].type === 'other'));

    if (isLastSound && cCount >= 2 && !(prev && prev.type === 'c' && prev.hasHalant)) {
      u.vowel = '';
    } else if (
      prev && prev.type === 'c' && prev.vowel && !prev.hasHalant &&
      next && next.type === 'c' && next.explicitVowel
    ) {
      u.vowel = '';
    }
  }

  return units.map((u) => (u.type === 'c' ? u.text + u.vowel : u.text)).join('');
}

function applyRomanFallbackToLines(lines) {
  let changed = 0;
  const next = lines.map((l) => ({
    ...l,
    words: l.words.map((w, wIdx) => {
      const src = w.hi || w.raw || w.en;
      if (DEVA_RX.test(src) && (w.en === w.hi || DEVA_RX.test(w.en))) {
        const roman = romanizeDevanagariWord(src);
        if (roman && roman !== w.hi) {
          changed++;
          return {
            ...w,
            en: roman,
            hi: src,
            script: wIdx % 2 === 0 ? 'en' : 'hi',
          };
        }
      }
      return w;
    }),
  }));
  return { lines: next, changed };
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function mapLanguageToIso(hint) {
  if (hint === 'hindi') return 'hi';
  if (hint === 'english') return 'en';
  if (hint === 'punjabi') return 'pa';
  return '';
}

function findScriptModeId(modes, ...keywords) {
  const found = (modes || []).find((m) =>
    keywords.some((kw) => `${m.id} ${m.name}`.toLowerCase().includes(kw))
  );
  return found?.id;
}

function getTemplateCategory(tpl) {
  const hay = `${tpl.category || ''} ${tpl.badge || ''} ${tpl.name || ''} ${tpl.id || ''}`.toLowerCase();
  if (hay.includes('instagram') || hay.includes('ig ') || hay.startsWith('ig')) return 'instagram';
  if (hay.includes('filmora') || hay.includes('cinema')) return 'filmora';
  if (hay.includes('capcut') || hay.includes('bubble') || hay.includes('dual')) return 'capcut';
  return 'signature';
}

function getScriptModeDesc(mode) {
  if (mode.desc || mode.description) return mode.desc || mode.description;
  const key = `${mode.id} ${mode.name}`.toLowerCase();
  if (key.includes('smart') || key.includes('mix') && !key.includes('random')) return 'Hero & emotional words in हिंदी, setup words in English';
  if (key.includes('random')) return 'Editorial blend of Roman Hinglish & Devanagari';
  if (key.includes('alternate') && key.includes('line')) return 'Alternates full lines between EN and हिंदी';
  if (key.includes('alternate')) return 'Alternates EN and हिंदी word by word';
  if (key.includes('alaap')) return 'Setup lyrics in Hinglish, held Alaap notes in हिंदी';
  if (key.includes('deva') || (key.includes('हिंदी') && !key.includes('en'))) return '100% crisp Hindi Devanagari script';
  if (key.includes('hinglish') || key.includes('roman') || key.includes('english')) return '100% natural Romanized Hinglish / English';
  return 'Dynamic dual-script caption formatting';
}

function stripLrcTimestamps(text) {
  return String(text || '')
    .split('\n')
    .map((line) => line.replace(/\[(?:[a-z]{2,}:[^\]]*|\d+:\d+(?:\.\d+)?)\]/gi, '').trim())
    .filter(Boolean)
    .join('\n');
}

function parseLrcEntries(lrcText) {
  const tagRx = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
  const entries = [];
  for (const rawLine of String(lrcText || '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const times = [];
    let m;
    while ((m = tagRx.exec(line)) !== null) {
      times.push(parseInt(m[1], 10) * 60 + parseFloat(m[2]));
    }
    tagRx.lastIndex = 0;
    if (!times.length) continue;
    const text = line.replace(tagRx, '').trim();
    if (!text) continue;
    for (const start of times) entries.push({ start, text });
  }
  entries.sort((a, b) => a.start - b.start);
  return entries;
}

// Returns the relevant official lyrics slice for a given audio time window (handles intro/outro drift)
function getLyricsWindowForTime(syncedLrc, plainLyrics, startSec, endSec, totalDur, maxChars = 650, padSec = 10) {
  if (syncedLrc && syncedLrc.trim()) {
    const entries = parseLrcEntries(syncedLrc);
    if (entries.length) {
      const sliced = entries.filter((e) => e.start >= startSec - padSec && e.start <= endSec + padSec);
      const text = (sliced.length ? sliced : entries).map((e) => e.text).join('\n');
      return text.slice(0, maxChars);
    }
  }
  const cleanPlain = stripLrcTimestamps(plainLyrics);
  if (!cleanPlain) return '';
  if (cleanPlain.length <= maxChars || !totalDur) return cleanPlain.slice(0, maxChars);

  const lines = cleanPlain.split('\n').filter(Boolean);
  const f0 = Math.max(0, (startSec - padSec) / totalDur);
  const f1 = Math.min(1, (endSec + padSec) / totalDur);
  const i0 = Math.max(0, Math.floor(f0 * lines.length));
  const i1 = Math.min(lines.length, Math.ceil(f1 * lines.length) + 1);
  return lines.slice(i0, i1).join('\n').slice(0, maxChars);
}

// Fallback-only raw LRC line builder (never used automatically when audio exists)
function parseLrcToLines(lrcText, totalDur = 0) {
  const rawEntries = parseLrcEntries(lrcText);
  return rawEntries.map((item, lIdx) => {
    const nextStart = rawEntries[lIdx + 1]?.start ?? Math.max(item.start + 3, totalDur || item.start + 4);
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
      words: tokens.map((tok, wIdx) => {
        const isDeva = DEVA_RX.test(tok);
        return {
          id: `lrc_${lIdx}_${wIdx}`,
          en: isDeva ? romanizeDevanagariWord(tok) : tok,
          hi: tok,
          raw: tok,
          script: isDeva ? (wIdx % 2 === 0 ? 'en' : 'hi') : 'en',
          start: Number((item.start + wIdx * step).toFixed(2)),
          end: Number((item.start + (wIdx + 1) * step).toFixed(2)),
          scale: 1,
          is_alaap: false,
          alaap_duration: 0,
        };
      }),
    };
  });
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
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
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

      // Song mode isolates vocal presence frequencies; Voiceover uses gentle 85 Hz HPF only
      const hpf = offline.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = isSong ? 130 : 85;

      if (isSong) {
        const presence = offline.createBiquadFilter();
        presence.type = 'peaking';
        presence.frequency.value = 2400;
        presence.Q.value = 1.1;
        presence.gain.value = 4.5;

        const clarity = offline.createBiquadFilter();
        clarity.type = 'peaking';
        clarity.frequency.value = 3800;
        clarity.Q.value = 1.4;
        clarity.gain.value = 2.0;

        const lpf = offline.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = 7000;

        src.connect(hpf);
        hpf.connect(presence);
        presence.connect(clarity);
        clarity.connect(lpf);
        lpf.connect(offline.destination);
      } else {
        src.connect(hpf);
        hpf.connect(offline.destination);
      }

      src.start(0);
      const rendered = await offline.startRendering();
      mono16k = new Float32Array(rendered.getChannelData(0));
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

    // Peak-normalize quiet vocals so Whisper doesn't drop soft intros
    let peak = 0;
    for (let i = 0; i < mono16k.length; i++) {
      const a = Math.abs(mono16k[i]);
      if (a > peak) peak = a;
    }
    if (peak > 0.005 && peak < 0.85) {
      const gain = Math.min(4.0, 0.92 / peak);
      for (let i = 0; i < mono16k.length; i++) {
        mono16k[i] = Math.max(-1, Math.min(1, mono16k[i] * gain));
      }
    }

    // Build 100-bar normalized vocal waveform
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

// Smart quiet-valley chunking around every 45s to prevent mid-word cuts & fit serverless body limits
function buildSmartChunks(mono16k, sampleRate = 16000, targetSec = 45) {
  const totalSec = mono16k.length / sampleRate;
  if (totalSec <= targetSec + 8) {
    return [{ startSec: 0, endSec: totalSec, samples: mono16k }];
  }
  const chunks = [];
  let startSample = 0;
  const win = Math.floor(0.2 * sampleRate);

  while (startSample < mono16k.length) {
    const idealEnd = startSample + targetSec * sampleRate;
    if (idealEnd >= mono16k.length - 5 * sampleRate) {
      chunks.push({
        startSec: startSample / sampleRate,
        endSec: totalSec,
        samples: mono16k.subarray(startSample),
      });
      break;
    }
    const searchFrom = Math.max(startSample + 2 * sampleRate, idealEnd - 6 * sampleRate);
    const searchTo = Math.min(mono16k.length - win, idealEnd + 6 * sampleRate);
    let bestCut = idealEnd;
    let lowestSq = Infinity;
    for (let i = searchFrom; i < searchTo; i += Math.floor(0.05 * sampleRate)) {
      let sq = 0;
      for (let j = 0; j < win; j++) sq += mono16k[i + j] * mono16k[i + j];
      if (sq < lowestSq) {
        lowestSq = sq;
        bestCut = i + Math.floor(win / 2);
      }
    }
    chunks.push({
      startSec: startSample / sampleRate,
      endSec: bestCut / sampleRate,
      samples: mono16k.subarray(startSample, bestCut),
    });
    startSample = bestCut;
  }
  return chunks;
}

const HALLUCINATION_RX = /^(thank you for watching|thanks for watching|subtitles by|subscribe|amara\.org|mbc|www\.|\.com|\.+)$/i;

function computePeakRms(mono16k, sampleRate, startSec, endSec) {
  const s = Math.max(0, Math.floor(startSec * sampleRate));
  const e = Math.min(mono16k.length, Math.max(s + 160, Math.floor(endSec * sampleRate)));
  const frame = 320;
  let peak = 0;
  for (let i = s; i < e; i += frame) {
    const stop = Math.min(e, i + frame);
    let sq = 0;
    for (let j = i; j < stop; j++) sq += mono16k[j] * mono16k[j];
    const rms = Math.sqrt(sq / Math.max(1, stop - i));
    if (rms > peak) peak = rms;
  }
  return peak;
}

function groupWhisperWordsToLines(rawWords, rawSegments, mono16k = null, sampleRate = 16000, isSong = false) {
  if (!rawWords.length) return [];

  let noiseFloor = 0.01;
  if (mono16k && mono16k.length > sampleRate) {
    const hop = Math.floor(0.05 * sampleRate);
    const samples = [];
    for (let i = 0; i < mono16k.length - hop; i += hop) {
      let sq = 0;
      for (let j = 0; j < hop; j++) sq += mono16k[i + j] * mono16k[i + j];
      samples.push(Math.sqrt(sq / hop));
    }
    samples.sort((a, b) => a - b);
    noiseFloor = Math.max(0.008, samples[Math.floor(samples.length * 0.15)] || 0.008);
  }

  const cleanWords = [];
  for (const w of rawWords) {
    const txt = String(w.word || '').trim();
    if (!txt || HALLUCINATION_RX.test(txt)) continue;
    const start = Math.max(0, Number(w.start) || 0);
    const end = Math.max(start + 0.07, Number(w.end) || start + 0.25);
    const prev = cleanWords[cleanWords.length - 1];
    if (prev && start < prev.end - 0.06 && txt.toLowerCase() === prev.word.toLowerCase()) continue;

    if (mono16k && isSong) {
      const rms = computePeakRms(mono16k, sampleRate, start, end);
      if (rms < noiseFloor * 0.85 && end - start < 0.8) continue;
    }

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

    while (segIdx < segEnds.length && prev && prev.end > segEnds[segIdx] + 0.08) segIdx++;
    const crossedSegment =
      segIdx < segEnds.length &&
      prev &&
      prev.end <= segEnds[segIdx] + 0.08 &&
      w.start >= segEnds[segIdx] - 0.08;
    const gap = prev ? w.start - prev.end : 0;
    const hitPunct = prev && /[.!?।]$/.test(prev.word);
    const curChars = current.reduce((acc, cw) => acc + cw.word.length + 1, 0);

    if (
      current.length > 0 &&
      (current.length >= 5 || curChars + w.word.length > 30 || gap > 0.55 || (crossedSegment && current.length >= 2) || hitPunct)
    ) {
      buckets.push(current);
      current = [];
    }
    current.push(w);
  }
  if (current.length > 0) buckets.push(current);

  // A segment boundary can leave one short word as a separate caption line.
  // Merge that orphan into the previous phrase when it is temporally contiguous.
  for (let i = 1; i < buckets.length; i++) {
    const prev = buckets[i - 1];
    const short = buckets[i];
    const next = buckets[i + 1];
    if (short.length > 2 && i !== buckets.length - 1) continue;

    const prevEnd = prev[prev.length - 1].end;
    const shortStart = short[0].start;
    const shortEnd = short[short.length - 1].end;
    const nextStart = next?.[0]?.start ?? Infinity;
    const isTrailingContiguous =
      i === buckets.length - 1 && shortStart <= prevEnd + 0.25;
    const isContiguous =
      shortStart <= prevEnd + 0.25 &&
      (!next || nextStart <= shortEnd + 0.25);

    if (isTrailingContiguous || (short.length <= 2 && isContiguous)) {
      prev.push(...short);
      buckets.splice(i, 1);
      i--;
    }
  }

  return buckets.map((words, lIdx) => {
    const start = words[0].start;
    const end = words[words.length - 1].end;
    const nextStart = buckets[lIdx + 1]?.[0]?.start ?? end + 0.5;
    const gap = nextStart - end;
    const displayEnd = gap > 0 && gap <= 0.9 ? nextStart - 0.03 : Math.min(end + 0.35, nextStart - 0.03);

    return {
      id: `asr_line_${lIdx}`,
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      display_end: Number(Math.max(end, displayEnd).toFixed(2)),
      has_alaap: false,
      words: words.map((w, wIdx) => {
        const isDeva = DEVA_RX.test(w.word);
        return {
          id: `asr_${lIdx}_${wIdx}`,
          en: isDeva ? romanizeDevanagariWord(w.word) : w.word,
          hi: w.word,
          raw: w.word,
          script: isDeva ? 'hi' : 'en',
          start: w.start,
          end: w.end,
          scale: 1,
          is_alaap: false,
          alaap_duration: 0,
        };
      }),
    };
  });
}

// 20ms RMS sustain extender — strictly for Song Mode
function applyClientAlaapExtension(lines, mono16k, sampleRate = 16000) {
  const frameLen = Math.max(1, Math.floor(0.02 * sampleRate));
  const frameCount = Math.floor(mono16k.length / frameLen);
  if (!frameCount || !lines.length) return { lines, alaapCount: 0 };

  const rmsFrames = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    let sq = 0;
    const s = f * frameLen;
    for (let i = 0; i < frameLen; i++) sq += mono16k[s + i] * mono16k[s + i];
    rmsFrames[f] = Math.sqrt(sq / frameLen);
  }

  const sorted = Array.from(rmsFrames).sort((a, b) => a - b);
  const noiseFloor = Math.max(0.012, sorted[Math.floor(sorted.length * 0.2)] || 0.012);
  let alaapCount = 0;

  const updated = lines.map((line, lIdx) => {
    const nextLineStart = lines[lIdx + 1]?.start ?? frameCount * 0.02;
    let lineHasAlaap = false;
    let lineEnd = line.end;

    const words = line.words.map((w, wIdx) => {
      // Clear any previous auto-stretch before re-evaluating
      const cleanEn = String(w.en || '').replace(/\.+$/, '');
      const cleanHi = String(w.hi || '').replace(/\.+$/, '');
      const nextWordStart =
        wIdx < line.words.length - 1 ? line.words[wIdx + 1].start : nextLineStart;
      const maxExtend = Math.min(nextWordStart - 0.05, w.end + 3.4);
      if (maxExtend - w.end < 0.45) {
        return { ...w, en: cleanEn, hi: cleanHi, is_alaap: false, alaap_duration: 0 };
      }

      const ws = Math.max(0, Math.floor(w.start / 0.02));
      const we = Math.min(frameCount - 1, Math.floor(w.end / 0.02));
      let wordPeak = 0;
      for (let f = ws; f <= we; f++) {
        if (rmsFrames[f] > wordPeak) wordPeak = rmsFrames[f];
      }

      const threshold = Math.max(noiseFloor * 2.0, wordPeak * 0.26, 0.022);
      const maxFrame = Math.min(frameCount - 1, Math.floor(maxExtend / 0.02));
      let lastSustained = we;
      let dips = 0;

      for (let f = we + 1; f <= maxFrame; f++) {
        if (rmsFrames[f] >= threshold) {
          lastSustained = f;
          dips = 0;
        } else {
          dips++;
          if (dips > 3) break;
        }
      }

      const extEnd = lastSustained * 0.02;
      if (extEnd - w.end >= 0.45) {
        alaapCount++;
        lineHasAlaap = true;
        const finalEnd = Number(extEnd.toFixed(2));
        if (finalEnd > lineEnd) lineEnd = finalEnd;
        return {
          ...w,
          raw: w.raw || cleanEn,
          en: deterministicAlaapStretch(cleanEn, false),
          hi: deterministicAlaapStretch(cleanHi, true),
          end: finalEnd,
          is_alaap: true,
          alaap_duration: Number((finalEnd - w.start).toFixed(2)),
        };
      }
      return { ...w, en: cleanEn, hi: cleanHi, is_alaap: false, alaap_duration: 0 };
    });

    const displayEnd = lineHasAlaap
      ? Number(Math.min(lineEnd + 0.28, Math.max(lineEnd, nextLineStart - 0.03)).toFixed(2))
      : line.display_end;

    return {
      ...line,
      words,
      end: Number(lineEnd.toFixed(2)),
      display_end: displayEnd,
      has_alaap: lineHasAlaap,
    };
  });

  return { lines: updated, alaapCount };
}

async function callGeminiProxy(payload, geminiKey, model = DEFAULT_LLM_MODEL, providerUrl = '') {
  const chosenModel = (model || DEFAULT_LLM_MODEL).trim();
  const headers = { 'Content-Type': 'application/json' };
  if (geminiKey?.trim()) headers['x-llm-key'] = geminiKey.trim();

  let resp = null;
  try {
    resp = await fetch('/api/gemini', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: chosenModel,
        provider_url: providerUrl?.trim() || '',
        payload,
      }),
    });
  } catch {
    resp = null;
  }

  const proxyIsJson = resp?.headers.get('content-type')?.toLowerCase().includes('application/json');
  if (resp && resp.ok && proxyIsJson) {
    const data = await resp.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Empty Gemini response from /api/gemini');
    return text;
  }

  // Local Vite / missing-proxy fallback when user enters a Gemini key directly
  if (
    (!resp || resp.status === 404 || !proxyIsJson) &&
    geminiKey?.trim() &&
    !providerUrl?.trim() &&
    chosenModel.toLowerCase().startsWith('gemini-')
  ) {
    const direct = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(geminiKey.trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    if (!direct.ok) {
      const errBody = await direct.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || `Gemini HTTP ${direct.status}`);
    }
    const data = await direct.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Empty direct Gemini response');
    return text;
  }

  if (!resp || resp.status === 404 || !proxyIsJson) {
    throw new Error('Gemini proxy (/api/gemini) not found — add GEMINI_API_KEY in Vercel or enter it in Engine Settings.');
  }
  const errBody = await resp.json().catch(() => ({}));
  throw new Error(errBody?.error?.message || errBody?.error || `Gemini HTTP ${resp.status}`);
}

function parseLlmItems(rawText) {
  const cleanText = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const parsed = JSON.parse(cleanText);
    return Array.isArray(parsed) ? parsed : parsed?.items;
  } catch (originalError) {
    const items = [];
    const starts = [];
    let inString = false;
    let escaped = false;

    for (let i = 0; i < cleanText.length; i++) {
      const char = cleanText[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') {
        inString = true;
        continue;
      }
      if (char === '{') {
        starts.push(i);
      } else if (char === '}' && starts.length) {
        const start = starts.pop();
        if (start >= 0) {
          try {
            const item = JSON.parse(cleanText.slice(start, i + 1));
            if (Number.isInteger(item.i)) items.push(item);
          } catch {
            // Ignore incomplete objects while recovering complete items.
          }
        }
      }
    }

    if (items.length) return items;
    throw originalError;
  }
}

function isValidLatinText(text) {
  return /^[A-Za-z][A-Za-z0-9'’.—-]*(?: [A-Za-z0-9'’.—-]+)*$/.test(String(text || '').trim());
}

function normalizeRomanText(text) {
  return String(text || '').toLowerCase().replace(/[^a-z]/g, '');
}

function isRomanClose(candidate, baseline) {
  const a = normalizeRomanText(candidate);
  const b = normalizeRomanText(baseline);
  if (!a || !b) return false;
  if (a === b) return true;

  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const saved = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        previous + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      previous = saved;
    }
  }

  const distance = row[b.length];
  const threshold = Math.max(1, Math.floor(Math.max(a.length, b.length) * 0.35));
  return distance <= threshold;
}

// Aligns Whisper words to official LRCLIB lyrics AND produces genuine EN (Roman) + HI (Devanagari)
async function alignAndTransliterateWithGemini({
  lines, syncedLrc, plainLyrics, totalDuration, geminiKey, geminiModel,
  llmProviderUrl = '', translitMode = 'llm', isSong, onProgress,
}) {
  if (!lines.length) return { lines, warning: null, alignedCount: 0 };

  const normalizedLines = lines.map((line) => ({
    ...line,
    words: (line.words || []).map((word) => {
      const raw = String(word.raw || word.text || word.hi || word.en || '').trim();
      return {
        ...word,
        raw,
        en: word.en || (!DEVA_RX.test(raw) ? raw : romanizeDevanagariWord(raw)),
        hi: word.hi || raw,
      };
    }),
  }));

  const useIndicXlit = translitMode === 'indicxlit' || translitMode === 'hybrid';
  const useLlm = translitMode === 'llm' || translitMode === 'hybrid';

  // 1) Collect all unique words for IndicXlit CTranslate2 (1 call, 0 LLM tokens)
  const allWords = normalizedLines.flatMap((l) => l.words || []);
  const uniqueTokens = Array.from(
    new Set(allWords.map((w) => String(w.raw || w.hi || w.en || '').trim()).filter(Boolean))
  );

  let xlitMap = {};
  let xlitWarning = null;
  if (useIndicXlit && uniqueTokens.length > 0) {
    onProgress?.(`Transliterating ${uniqueTokens.length} unique words with IndicXlit...`);
    try {
      const trResp = await fetch('/api/transliterate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ words: uniqueTokens, lang: 'hi' }),
      });
      if (trResp.ok) {
        const trData = await trResp.json();
        xlitMap = trData?.results || {};
      } else {
        const errBody = await trResp.json().catch(() => ({}));
        xlitWarning = errBody?.error || `IndicXlit HTTP ${trResp.status}`;
      }
    } catch (err) {
      xlitWarning = err?.message || 'IndicXlit endpoint unreachable';
    }
  }

  // 2) Apply IndicXlit output + deterministic duration-based emphasis scale
  let updatedLines = normalizedLines.map((l) => ({
    ...l,
    words: (l.words || []).map((w) => {
      const key = String(w.raw || w.hi || w.en || '').trim();
      const pair = xlitMap[key];
      const finalHi = pair?.hi || (DEVA_RX.test(key) ? key : w.hi || key);
      const finalEn =
        pair?.en && !DEVA_RX.test(pair.en)
          ? pair.en
          : !DEVA_RX.test(w.en || '') && w.en
            ? w.en
            : romanizeDevanagariWord(finalHi || key);
      const dur = Math.max(0, (Number(w.end) || 0) - (Number(w.start) || 0));
      const scale = w.is_alaap ? 1.24 : dur >= 0.7 ? 1.16 : dur >= 0.45 ? 1.08 : 1.0;

      return {
        ...w,
        raw: w.raw || key,
        en: finalEn || w.en,
        hi: finalHi || w.hi,
        scale,
      };
    }),
  }));

  // 3) Single LLM call for the entire song: LRCLIB alignment + clean EN/HI script-mix tags
  const flatWords = updatedLines.flatMap((l) => l.words || []);
  let alignedCount = 0;
  let llmWarning = null;

  if (useLlm && flatWords.length > 0) {
    const compact = flatWords.map((w, i) => ({
      i,
      en: w.en,
      hi: w.hi,
      before: flatWords[i - 1]?.en || '',
      after: flatWords[i + 1]?.en || '',
    }));

    const officialSnippet = isSong
      ? getLyricsWindowForTime(syncedLrc, plainLyrics, 0, totalDuration || 300, totalDuration || 300, 2200, 0)
      : '';

    onProgress?.(
      officialSnippet
        ? 'Aligning lyrics with LRCLIB & tagging script mix (1 single LLM call)...'
        : 'Polishing Hinglish/Hindi mixing tags (1 single LLM call)...'
    );

    const instruction = `${officialSnippet ? `OFFICIAL LYRICS REFERENCE:\n${officialSnippet}\n\n` : ''}Refine these ${compact.length} song/speech words for Instagram Reels dual-script captions.
INPUT:
${JSON.stringify(compact)}

RULES:
1. Return a valid JSON object with key "items": an array of EXACTLY ${compact.length} objects matching each input index "i" (0 to ${compact.length - 1}).
2. ${officialSnippet ? 'Fix obvious Whisper misspellings using the OFFICIAL LYRICS REFERENCE without dropping, merging, or reordering words.' : 'Use neighboring "before" and "after" words to fix obvious Whisper acoustic hallucinations. Preserve the exact word count and order.'}
3. For every item provide:
   - "i": exact input index
   - "en": natural Romanized Hinglish or English (Latin A-Z only, NO Devanagari)
   - "hi": natural Hindi Devanagari script
   - "s": "hi" or "en" (pick "en" for English words and alternating Hinglish contrast, "hi" for core poetic Hindi words)
4. Romanize each Hindi "hi" value using standard Hindi transliteration. Do not turn Hindi into an English word or add extra letters (for example "दिल" -> "dil", not "dill").
5. Keep "hi" unchanged unless the OFFICIAL LYRICS REFERENCE proves a spelling correction. Never return "???" or placeholders.
Return ONLY the JSON object: {"items":[{"i":0,"en":"...","hi":"...","s":"en"}]}`;

    try {
      let rawText = await callGeminiProxy(
        {
          contents: [{ parts: [{ text: instruction }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        },
        geminiKey,
        geminiModel,
        llmProviderUrl
      );
      const items = parseLlmItems(rawText);

      if (Array.isArray(items)) {
        const hitMap = new Map();
        for (const item of items) {
          const target = flatWords[item.i];
          if (target) {
            hitMap.set(target.id, item);
            alignedCount++;
          }
        }
        updatedLines = updatedLines.map((l) => ({
          ...l,
          words: l.words.map((w) => {
            const hit = hitMap.get(w.id);
            if (!hit) return w;
            const enRaw = String(hit.en || '').trim();
            const hiRaw = String(hit.hi || '').trim();
            const allowOfficialCorrection = Boolean(officialSnippet);
            const finalHi =
              allowOfficialCorrection && DEVA_RX.test(hiRaw) && !/[?]/.test(hiRaw)
                ? hiRaw
                : w.hi;
            const finalEn =
              isValidLatinText(enRaw) &&
              (allowOfficialCorrection || isRomanClose(enRaw, w.en))
                ? enRaw
                : w.en;
            return {
              ...w,
              en: finalEn || w.en,
              hi: finalHi || w.hi,
              script: hit.s === 'hi' || hit.s === 'en' ? hit.s : w.script,
            };
          }),
        }));
      }
    } catch (err) {
      llmWarning = err?.message || 'LLM polish skipped';
    }
  }

  if (xlitWarning && llmWarning) {
    const fb = applyRomanFallbackToLines(updatedLines);
    updatedLines = fb.lines;
  }

  const warnings = [];
  if (xlitWarning) warnings.push(`IndicXlit skipped (${xlitWarning})`);
  if (llmWarning) warnings.push(`LLM polish skipped (${llmWarning})`);

  return {
    lines: updatedLines,
    warning: warnings.length ? `${warnings.join(' · ')}. Kept best available dual-script output.` : null,
    alignedCount: alignedCount || Object.keys(xlitMap).length,
  };
}

async function generateVibeViaGeminiProxy(vibePrompt, sampleLyrics, geminiKey, geminiModel) {
  const pick = (arr) => arr.map((x) => x.id).join(', ');
  const prompt = `Choose a reel caption aesthetic for this vibe: "${vibePrompt}"${sampleLyrics ? ` (lyrics sample: "${sampleLyrics}")` : ''}.
Return ONLY valid JSON with these exact keys and allowed IDs:
- "moodTag": short 2-4 word label
- "fontPairId": one of [${pick(FONT_PAIRS)}]
  - "revealMode": one of [${pick(MEGA_REVEAL_MODES)}]
  - "wordTransition": one of [${pick(MEGA_WORD_TRANSITIONS)}]
  - "motionEffect": one of [${pick(MEGA_MOTION_EFFECTS)}]
  - "sizingStyle": one of [${pick(MEGA_SIZING_STYLES)}]
  - "alaapVisualEffect": one of [${pick(MEGA_ALAAP_EFFECTS)}]
- "primaryColor": hex color string
- "accentColor": hex color string`;

  let raw = await callGeminiProxy(
    {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' },
    },
    geminiKey,
    geminiModel
  );
  raw = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const style = JSON.parse(raw);

  const valid = (arr, id) => arr.some((x) => x.id === id);
  return {
    moodTag: style.moodTag,
    fontPairId: valid(FONT_PAIRS, style.fontPairId) ? style.fontPairId : undefined,
    revealMode: valid(MEGA_REVEAL_MODES, style.revealMode) ? style.revealMode : undefined,
    wordTransition: valid(MEGA_WORD_TRANSITIONS, style.wordTransition) ? style.wordTransition : undefined,
    motionEffect: valid(MEGA_MOTION_EFFECTS, style.motionEffect) ? style.motionEffect : undefined,
    sizingStyle: valid(MEGA_SIZING_STYLES, style.sizingStyle) ? style.sizingStyle : undefined,
    alaapVisualEffect: valid(MEGA_ALAAP_EFFECTS, style.alaapVisualEffect) ? style.alaapVisualEffect : undefined,
    primaryColor: /^#[0-9a-f]{6}$/i.test(style.primaryColor || '') ? style.primaryColor : undefined,
    accentColor: /^#[0-9a-f]{6}$/i.test(style.accentColor || '') ? style.accentColor : undefined,
  };
}

async function transcribeWithGroqHybrid({
  file, groqKey, geminiKey, geminiModel, groqModel, languageHint,
  contentType, syncedLrc, referenceLyrics, translitMode, llmProviderUrl, onProgress,
}) {
  const isSong = contentType === 'song';
  onProgress?.(
    isSong
      ? 'Decoding song, isolating vocal presence & normalizing...'
      : 'Decoding voiceover audio & building waveform...'
  );

  const decoded = await decodeAudioToMono16k(file, isSong);
  const chunks = buildSmartChunks(decoded.mono16k, decoded.sampleRate, 45);
  const isoLang = mapLanguageToIso(languageHint);
  const allWords = [];
  const allSegments = [];
  const asrProviders = [];
  let prevChunkTail = '';

  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    onProgress?.(
      `${isSong ? 'Song Sync' : 'Voiceover'}: Transcribing part ${i + 1}/${chunks.length} with Groq ${groqModel}...`
    );

    // Feed time-windowed official LRCLIB lyrics to guide Whisper's acoustic decoder
    let promptBias = '';
    if (isSong && (syncedLrc?.trim() || referenceLyrics?.trim())) {
      promptBias = getLyricsWindowForTime(syncedLrc, referenceLyrics, ch.startSec, ch.endSec, decoded.duration, 650, 10);
    } else if (prevChunkTail) {
      promptBias = prevChunkTail.slice(-220);
    }

    const wavBuffer = encodeMono16kWav(ch.samples, decoded.sampleRate);
    let data = null;

    const headers = { 'Content-Type': 'application/json' };
    if (groqKey?.trim()) headers['x-groq-key'] = groqKey.trim();

    let proxyResp = null;
    try {
      proxyResp = await fetch('/api/transcribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          audioBase64: arrayBufferToBase64(wavBuffer),
          model: groqModel,
          language: isoLang,
          prompt: promptBias,
        }),
      });
    } catch {
      proxyResp = null;
    }

    const proxyIsJson = proxyResp?.headers.get('content-type')?.toLowerCase().includes('application/json');
    if (proxyResp && proxyResp.ok && proxyIsJson) {
      data = await proxyResp.json();
    } else if ((!proxyResp || proxyResp.status === 404 || !proxyIsJson) && groqKey?.trim()) {
      const fd = new FormData();
      fd.append('file', new Blob([wavBuffer], { type: 'audio/wav' }), `chunk_${i}.wav`);
      fd.append('model', groqModel);
      fd.append('response_format', 'verbose_json');
      fd.append('temperature', '0');
      fd.append('timestamp_granularities[]', 'word');
      fd.append('timestamp_granularities[]', 'segment');
      if (isoLang) fd.append('language', isoLang);
      if (promptBias) fd.append('prompt', promptBias);

      const directResp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${groqKey.trim()}` },
        body: fd,
      });
      if (!directResp.ok) {
        const errBody = await directResp.json().catch(() => ({}));
        throw new Error(errBody?.error?.message || `Groq HTTP ${directResp.status}`);
      }

      if (data?._provider) asrProviders.push(data._provider);
      data = await directResp.json();
      data._provider = `groq:${groqModel}`;
    } else if (!proxyResp || proxyResp.status === 404 || !proxyIsJson) {
      throw new Error(
        'Server proxy /api/transcribe not found — deploy on Vercel with GROQ_API_KEY, or enter your Groq API key in Engine Settings.'
      );
    } else {
      const errBody = await proxyResp.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || errBody?.error || `Transcribe HTTP ${proxyResp.status}`);
    }

    if (Array.isArray(data?.words)) {
      const chunkText = [];
      for (const w of data.words) {
        chunkText.push(String(w.word || '').trim());
        allWords.push({
          word: w.word,
          start: ch.startSec + (Number(w.start) || 0),
          end: ch.startSec + (Number(w.end) || 0),
        });
      }
      prevChunkTail = chunkText.join(' ');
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

  let lines = groupWhisperWordsToLines(allWords, allSegments, decoded.mono16k, decoded.sampleRate, isSong);
  let warning = null;

  const shouldRunGemini = lines.length > 0 && (isSong || languageHint !== 'english' || Boolean(syncedLrc?.trim() || referenceLyrics?.trim()));
  if (shouldRunGemini) {
    const res = await alignAndTransliterateWithGemini({
      lines,
      syncedLrc: isSong ? syncedLrc : '',
      plainLyrics: isSong ? referenceLyrics : '',
      totalDuration: decoded.duration,
      geminiKey,
      geminiModel,
      llmProviderUrl,
      translitMode,
      isSong,
      onProgress,
    });
    lines = res.lines;
    warning = res.warning;
  }

  let alaapCount = 0;
  if (isSong && lines.length > 0) {
    onProgress?.('Detecting sustained Alaap vocal tails...');
    const ext = applyClientAlaapExtension(lines, decoded.mono16k, decoded.sampleRate);
    lines = ext.lines;
    alaapCount = ext.alaapCount;
  }

  return {
    lines,
    duration: decoded.duration,
    waveform: decoded.waveform,
    mono16k: decoded.mono16k,
    sampleRate: decoded.sampleRate,
    warning,
    pipeline: {
      alaap_words_detected: alaapCount,
      total_words: allWords.length,
      asr_providers: Array.from(new Set(asrProviders)),
    },
  };
}

// ============================================================================
// LIVE MINI PREVIEW (V6 TALL TEMPLATE + ANIMATE CARDS)
// ============================================================================

const TEMPLATE_PREVIEW_LINE = {
  id: 'template-preview-line',
  start: 0,
  end: 1.95,
  words: [
    { id: 'preview-1', en: 'Oye', hi: 'ओए', raw: 'Oye', script: 'en', start: 0.12, end: 0.66 },
    { id: 'preview-2', en: 'Jaanu...', hi: 'जानूँ...', raw: 'Jaanu', script: 'hi', is_alaap: true, start: 0.74, end: 1.9 },
  ],
};

const PREVIEW_DEVA_RX = /[\u0900-\u097F]/;

function getTemplatePreviewWord(word, index, scriptMode = 'mix') {
  switch (scriptMode) {
    case 'english': return word.en;
    case 'devanagari': return word.hi;
    case 'alternate_line': return word.en;
    case 'alternate_word': return index % 2 === 0 ? word.en : word.hi;
    case 'alaap_focus': return word.is_alaap ? word.hi : word.en;
    case 'random_mix': return index % 2 === 0 ? word.hi : word.en;
    default: return word.script === 'hi' ? word.hi : word.en;
  }
}

function getTemplatePreviewScale(word, index, total, isDeva, sizingStyle) {
  if (sizingStyle === 'last_word_bigger' && index === total - 1) return 1.28;
  if (sizingStyle === 'en_small_hi_big') return isDeva ? 1.12 : 0.92;
  if (sizingStyle === 'en_big_hi_small') return isDeva ? 0.9 : 1.12;
  if (sizingStyle === 'hero_emphasizer' && (word.is_alaap || index === total - 1)) return 1.24;
  if (sizingStyle === 'crescendo') return 0.82 + index * 0.09;
  if (sizingStyle === 'top_big_bottom_small') return index === 0 ? 1.14 : 0.95;
  if (sizingStyle === 'random_editorial') return [1.08, 0.92, 1.16, 0.9, 1.22][index % 5];
  return 1;
}

function TemplatePreviewCard({ template, active, tick }) {
  const fp = FONT_PAIRS.find((fontPair) => fontPair.id === template.fontPairId);
  const latinFont = template.latinFont || fp?.latin || 'Playfair Display';
  const devanagariFont = template.devanagariFont || fp?.devanagari || 'Rozha One';
  const scriptMode = template.scriptMode || 'mix';
  const revealMode = template.revealMode || 'buildup_highlight';
  const sizingStyle = template.sizingStyle || 'uniform';
  const paletteColors = MEGA_COLOR_PALETTES.find((palette) => palette.id === template.paletteId)?.colors || null;
  const formatCase = (value) => {
    if (template.textCase === 'upper') return value.toLocaleUpperCase();
    if (template.textCase === 'lower') return value.toLocaleLowerCase();
    return value;
  };
  const stackSubtitle = revealMode === 'dual_script_echo'
    ? (() => {
        const useEnglish = scriptMode.includes('deva');
        const text = TEMPLATE_PREVIEW_LINE.words.map((word) => useEnglish ? word.en : word.hi).join(' ');
        return { text, isDeva: PREVIEW_DEVA_RX.test(text) };
      })()
    : { text: '', isDeva: false };

  return (
    <div
      className={`relative h-28 w-full rounded-xl overflow-hidden border transition ${
        active
          ? 'border-fuchsia-400/70 shadow-[0_0_22px_rgba(217,70,239,0.14)]'
          : 'border-white/10 group-hover:border-white/25'
      }`}
      style={{
        background: template.previewBackground || `radial-gradient(ellipse at 50% 43%, ${template.accentColor || '#fbbf24'}38 0%, transparent 48%), radial-gradient(ellipse at 50% 115%, rgba(11,12,23,0.1) 0%, #080910 75%), linear-gradient(145deg, #1a1723, #090a12 62%, #17111c)`,
      }}
    >
      <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-white/[0.04] pointer-events-none" />
      {template.previewFrame && (
        <div
          className="absolute inset-2 rounded-xl border pointer-events-none"
          style={{
            background: template.previewFrameBackground || 'rgba(5,6,12,0.94)',
            borderColor: template.previewFrameColor || 'rgba(255,255,255,0.12)',
          }}
        />
      )}
      <div className="absolute inset-x-4 top-3 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none" />
      <StageOverlays
        hudOverlay={template.hudOverlay || 'none'}
        flashKey={tick + 1}
        cutTransition={template.cutTransition || 'none'}
        currentClock="00:08"
        compact
      />
      <div className="absolute inset-x-1 top-1/2 -translate-y-1/2 z-10 flex justify-center px-2">
        <div className="w-full">
          <CaptionRenderer
            activeLine={TEMPLATE_PREVIEW_LINE}
            activeLineIndex={0}
            lines={[TEMPLATE_PREVIEW_LINE]}
            effectiveTime={1.01 + (tick % 2) * 0.62}
            template={{ ...template, italic: template.italic ?? false }}
            scriptMode={scriptMode}
            bilingualStackMode="inline"
            revealMode={revealMode}
            wordTransition={template.wordTransition || 'smooth_rise'}
            transitionSpeed={420}
            motionEffect={template.motionEffect || 'none'}
            sizingStyle={sizingStyle}
            alaapVisualEffect={template.alaapVisualEffect || 'off'}
            latinFont={latinFont}
            devanagariFont={devanagariFont}
            primaryColor={template.primaryColor || '#ffffff'}
            accentColor={template.accentColor || '#fbbf24'}
            paletteColors={paletteColors}
            strokeWidth={template.strokeWidth || 0}
            shadowBlur={template.shadowBlur ?? 12}
            pillBg={template.pillBg || 'transparent'}
            textCase={template.textCase || 'normal'}
            textAlign="center"
            getMainWordDisplay={(word, index) => getTemplatePreviewWord(word, index, scriptMode)}
            formatCase={formatCase}
            computeWordScale={(word, index, total, isDeva) =>
              getTemplatePreviewScale(word, index, total, isDeva, sizingStyle)
            }
            stackSubtitle={stackSubtitle}
          />
        </div>
      </div>
      {template.badge && (
        <span className="absolute right-2 bottom-1.5 z-20 rounded-full border border-white/15 bg-black/45 px-1.5 py-0.5 text-[7px] font-bold tracking-[0.14em] text-white/65">
          {template.badge}
        </span>
      )}
    </div>
  );
}

function LiveMiniPreview({ type, id, active, template, tall = false }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setTick((t) => (t + 1) % 5), 850);
    return () => clearInterval(iv);
  }, []);

  if (type === 'template' && template) return <TemplatePreviewCard template={template} active={active} tick={tick} />;

  const isAlaap = type === 'alaap';
  const words = isAlaap ? ['Oye', 'Jaanuuu...'] : ['Dheere', 'गम'];

  return (
    <div
      className={`${tall ? 'h-20' : 'h-12'} w-full rounded-xl flex items-center justify-center gap-1.5 overflow-hidden px-2 mb-1.5 border ${
        active
          ? 'bg-gradient-to-br from-fuchsia-950/80 to-indigo-950/80 border-fuchsia-500/70'
          : 'bg-[#0a0a12] border-white/10'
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
            style={{ fontSize: tall ? (isBig ? '17px' : '13px') : (isBig ? '13px' : '10px') }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
}

// ============================================================================
// MAIN APP (V6 FINAL UI + FIXED HYBRID PIPELINE)
// ============================================================================

export default function App() {
  const [lines, setLines] = useState(DEMO_OKE_JAANU.lines);
  const [waveform, setWaveform] = useState(createPlaceholderWaveform);
  const [mediaUrl, setMediaUrl] = useState(null);
  const [engineAudioUrl, setEngineAudioUrl] = useState(null);
  const [mediaName, setMediaName] = useState('Oke Jaanu Alaap Demo');
  const [mediaIsVideo, setMediaIsVideo] = useState(false);
  const [mediaDimensions, setMediaDimensions] = useState({ width: 0, height: 0 });
  const [aspectMode, setAspectMode] = useState('original');
  const [qualityMode, setQualityMode] = useState('hd');
  const [frameRate, setFrameRate] = useState(30);
  const [exportBackgroundMode, setExportBackgroundMode] = useState('with_background');
  const [previewBackgroundMode, setPreviewBackgroundMode] = useState('midnight');
  const [captionLineCount, setCaptionLineCount] = useState(2);
  const [captionWordsPerLine, setCaptionWordsPerLine] = useState(5);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [duration, setDuration] = useState(DEMO_OKE_JAANU.duration);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [syncOffset, setSyncOffset] = useState(0);

  // Studio Styling State (V6 Layout)
  const [activeTab, setActiveTab] = useState('templates');
  const [templateFilter, setTemplateFilter] = useState('all');
  const [activeTemplateId, setActiveTemplateId] = useState(MEGA_TEMPLATES[0]?.id || '');
  const [activeTemplateObj, setActiveTemplateObj] = useState(MEGA_TEMPLATES[0]);
  const [hudOverlay, setHudOverlay] = useState(MEGA_TEMPLATES[0]?.hudOverlay || 'none');
  const [flashKey, setFlashKey] = useState(0);
  const [scriptMode, setScriptMode] = useState(MEGA_TEMPLATES[0]?.scriptMode || 'mix');
  const [bilingualStackMode, setBilingualStackMode] = useState('inline'); // 'inline' | 'en_top' | 'hi_top'
  const [revealMode, setRevealMode] = useState(MEGA_TEMPLATES[0]?.revealMode || 'buildup_highlight');
  const [wordTransition, setWordTransition] = useState(MEGA_TEMPLATES[0]?.wordTransition || 'smooth_rise');
  const [transitionSpeed, setTransitionSpeed] = useState(260);
  const [motionEffect, setMotionEffect] = useState(MEGA_TEMPLATES[0]?.motionEffect || 'none');
  const [sizingStyle, setSizingStyle] = useState(MEGA_TEMPLATES[0]?.sizingStyle || 'en_small_hi_big');
  const [alaapVisualEffect, setAlaapVisualEffect] = useState(MEGA_TEMPLATES[0]?.alaapVisualEffect || 'ethereal_bloom');
  const [fontPairId, setFontPairId] = useState('editorial_romance');
  const [latinFont, setLatinFont] = useState(MEGA_TEMPLATES[0]?.latinFont || 'Playfair Display');
  const [devanagariFont, setDevanagariFont] = useState(MEGA_TEMPLATES[0]?.devanagariFont || 'Rozha One');
  const [customFontInput, setCustomFontInput] = useState('');
  const [fontSearch, setFontSearch] = useState('');

  // Colors, Stroke, Shadow, Case, Rotation
  const [primaryColor, setPrimaryColor] = useState(MEGA_TEMPLATES[0]?.primaryColor || '#ffffff');
  const [accentColor, setAccentColor] = useState(MEGA_TEMPLATES[0]?.accentColor || '#fbbf24');
  const [pillBg, setPillBg] = useState('transparent');
  const [strokeWidth, setStrokeWidth] = useState(0);
  const [shadowBlur, setShadowBlur] = useState(MEGA_TEMPLATES[0]?.shadowBlur ?? 16);
  const [textCase, setTextCase] = useState(MEGA_TEMPLATES[0]?.textCase || 'normal');
  const [rotation, setRotation] = useState(0);
  const [letterSpacing, setLetterSpacing] = useState(0);
  const [textAlign, setTextAlign] = useState('center');
  const [showSafeZone, setShowSafeZone] = useState(false);

  // Custom Saved Style Kits
  const [savedKits, setSavedKits] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('lipisync_kits') || '[]');
      return Array.isArray(stored)
        ? stored.filter((kit) => kit && typeof kit === 'object' && typeof kit.id === 'string')
        : [];
    } catch {
      return [];
    }
  });
  const [kitName, setKitName] = useState('');

  // Zero-Jump Top-Anchored Drag & Resize Caption Box
  const [boxX, setBoxX] = useState(50);
  const [boxY, setBoxY] = useState(46);
  const [boxWidth, setBoxWidth] = useState(86);
  const [boxHeight, setBoxHeight] = useState(190);
  const [overflowShiftY, setOverflowShiftY] = useState(0);
  const stageRef = useRef(null);
  const contentRef = useRef(null);
  const captionBoxRef = useRef(null);
  const mediaRef = useRef(null);
  const engineAudioRef = useRef(null);
  const depthMaskInputRef = useRef(null);
  const [depthMaskUrl, setDepthMaskUrl] = useState(null);
  const decodedAudioRef = useRef(null); // caches decoded mono16k for re-running Alaap detection
  const importProjectRef = useRef(null);

  // Hybrid Engine & LRCLIB State
  const [asrEngine, setAsrEngine] = useState('groq_whisper'); // 'python_engine' | 'groq_whisper'
  const [engineUrl, setEngineUrl] = useState(import.meta.env.VITE_ENGINE_URL || 'http://localhost:8000');
  const [engineStatus, setEngineStatus] = useState('checking');
  const [groqKey, setGroqKey] = useState(() => {
    try { return localStorage.getItem(GROQ_KEY_STORAGE) || ''; } catch { return ''; }
  });
  const [geminiKey, setGeminiKey] = useState(() => {
    try { return localStorage.getItem(GEMINI_KEY_STORAGE) || ''; } catch { return ''; }
  });
  const [geminiModel, setGeminiModel] = useState(() => {
    try { return localStorage.getItem(GEMINI_MODEL_STORAGE) || DEFAULT_LLM_MODEL; } catch { return DEFAULT_LLM_MODEL; }
  });
  const [llmProviderUrl, setLlmProviderUrl] = useState(() => {
    try { return localStorage.getItem(LLM_PROVIDER_URL_STORAGE) || ''; } catch { return ''; }
  });
  const [translitMode, setTranslitMode] = useState(() => {
    try { return localStorage.getItem(TRANSLIT_MODE_STORAGE) || 'llm'; } catch { return 'llm'; }
  });
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [modelSearchQuery, setModelSearchQuery] = useState('');
  const [activeHindiEdit, setActiveHindiEdit] = useState(null);
  const activeHindiInputRef = useRef(null);
  const [modelSettingsTab, setModelSettingsTab] = useState('asr');
  const [groqModel, setGroqModel] = useState('whisper-large-v3');
  const [contentType, setContentType] = useState('song'); // 'song' | 'voiceover'
  const [languageHint, setLanguageHint] = useState('auto');
  const [songQuery, setSongQuery] = useState('');
  const [lrclibResults, setLrclibResults] = useState([]);
  const [referenceLyrics, setReferenceLyrics] = useState('');
  const [syncedLrc, setSyncedLrc] = useState('');
  const [attachedTrackName, setAttachedTrackName] = useState('');
  const [forceRawLrc, setForceRawLrc] = useState(false); // OFF by default: LRCLIB anchors Whisper instead of bypassing it
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusLog, setStatusLog] = useState('Loaded Oke Jaanu Alaap Demo — upload any song or reel to sync.');
  const [pipelineWarning, setPipelineWarning] = useState(null);

  // AI Vibe Director
  const [vibePrompt, setVibePrompt] = useState('Melancholic late-night Bollywood rain reel, poetic and aesthetic');
  const [vibeBusy, setVibeBusy] = useState(false);

  // Modals / Drawers / Find & Replace
  const [showEditDrawer, setShowEditDrawer] = useState(false);
  const [editingLineId, setEditingLineId] = useState(null);
  const [showEngineModal, setShowEngineModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [exportProgress, setExportProgress] = useState(null);
  const [processingProgress, setProcessingProgress] = useState(null);
  const [copiedFlag, setCopiedFlag] = useState(false);

  useEffect(() => {
    loadMegaFonts();
  }, []);

  useEffect(() => {
    if (!showExportModal) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [showExportModal]);

  useEffect(() => {
    loadGoogleFont(latinFont);
    loadGoogleFont(devanagariFont);
  }, [latinFont, devanagariFont]);

  useEffect(() => {
    checkEngineHealth(engineUrl)
      .then(() => setEngineStatus('online'))
      .catch(() => setEngineStatus('offline'));
  }, [engineUrl]);

  useEffect(() => {
    return () => {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    };
  }, [mediaUrl]);

  useEffect(() => {
    return () => {
      if (depthMaskUrl) URL.revokeObjectURL(depthMaskUrl);
    };
  }, [depthMaskUrl]);

  useEffect(() => {
    if (!contentRef.current) return;
    const ro = new ResizeObserver(() => {
      const h = contentRef.current?.scrollHeight || 0;
      setOverflowShiftY(h > boxHeight ? -(h - boxHeight) : 0);
    });
    ro.observe(contentRef.current);
    return () => ro.disconnect();
  }, [boxHeight]);

  useEffect(() => {
    if (!isPlaying) return;
    let raf;
    let last = performance.now();
    const step = (now) => {
      if (mediaRef.current && mediaUrl) {
        setCurrentTime(mediaRef.current.currentTime);
        if (mediaRef.current.ended) {
          setIsPlaying(false);
          return;
        }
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
      if (isPlaying) {
        mediaRef.current.pause();
        engineAudioRef.current?.pause();
        setIsPlaying(false);
      } else {
        const nativeStream = mediaRef.current.captureStream?.() || mediaRef.current.mozCaptureStream?.();
        const nativeHasAudio = nativeStream?.getAudioTracks().length > 0;
        const fallbackAudio = engineAudioRef.current && !nativeHasAudio;
        Promise.all([
          mediaRef.current.play(),
          fallbackAudio ? engineAudioRef.current.play() : Promise.resolve(),
        ])
          .then(() => setIsPlaying(true))
          .catch((err) => {
            setIsPlaying(false);
            setPipelineWarning(`Playback could not start: ${err.message}`);
          });
      }
      return;
    }
    setIsPlaying((p) => !p);
  };

  const seekTo = (timeSec) => {
    const clamped = Math.max(0, Math.min(duration || 1, timeSec));
    setCurrentTime(clamped);
    if (mediaRef.current) mediaRef.current.currentTime = clamped;
    if (engineAudioRef.current) engineAudioRef.current.currentTime = clamped;
  };

  const handleScrubWaveform = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    seekTo(pct * (duration || 1));
  };

  const handleDepthMaskUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDepthMaskUrl(URL.createObjectURL(file));
    e.target.value = '';
  };

  const nudgeOffset = (delta) => {
    setSyncOffset((o) => Number(Math.max(-2.5, Math.min(2.5, o + delta)).toFixed(2)));
  };

  const applyTemplate = (tpl) => {
    setActiveTemplateId(tpl.id);
    setActiveTemplateObj(tpl);
    setHudOverlay(tpl.hudOverlay || 'none');
    if (tpl.textCase) setTextCase(tpl.textCase);
    if (tpl.scriptMode) setScriptMode(tpl.scriptMode);
    if (tpl.revealMode) setRevealMode(tpl.revealMode);
    if (tpl.wordTransition) setWordTransition(tpl.wordTransition);
    if (tpl.motionEffect) setMotionEffect(tpl.motionEffect);
    if (tpl.sizingStyle) setSizingStyle(tpl.sizingStyle);
    if (tpl.alaapVisualEffect) setAlaapVisualEffect(tpl.alaapVisualEffect);
    if (tpl.fontPairId) {
      setFontPairId(tpl.fontPairId);
      const fp = FONT_PAIRS.find((f) => f.id === tpl.fontPairId);
      if (fp) { setLatinFont(fp.latin); setDevanagariFont(fp.devanagari); }
    }
    if (tpl.latinFont) setLatinFont(tpl.latinFont);
    if (tpl.devanagariFont) setDevanagariFont(tpl.devanagariFont);
    if (tpl.primaryColor) setPrimaryColor(tpl.primaryColor);
    if (tpl.accentColor) setAccentColor(tpl.accentColor);
    if (tpl.pillBg !== undefined) setPillBg(tpl.pillBg);
    setStrokeWidth(tpl.strokeWidth || 0);
    setShadowBlur(tpl.shadowBlur ?? 16);
  };

  const saveCurrentStyleKit = () => {
    if (!kitName.trim()) return;
    const kit = {
      id: `kit_${Date.now()}`,
      name: kitName.trim(),
      badge: 'CUSTOM',
      category: 'signature',
      scriptMode, revealMode, wordTransition, motionEffect, sizingStyle,
      alaapVisualEffect, fontPairId, latinFont, devanagariFont,
      primaryColor, accentColor, pillBg, strokeWidth, shadowBlur,
    };
    const next = [kit, ...savedKits];
    setSavedKits(next);
    try { localStorage.setItem('lipisync_kits', JSON.stringify(next)); } catch {}
    setKitName('');
    setStatusLog(`Saved custom kit "${kit.name}".`);
  };

  const deleteSavedKit = (id) => {
    const next = savedKits.filter((k) => k.id !== id);
    setSavedKits(next);
    try { localStorage.setItem('lipisync_kits', JSON.stringify(next)); } catch {}
  };

  const loadDemo = () => {
    setMediaUrl(null);
    setEngineAudioUrl(null);
    setUploadedFile(null);
    setMediaName('Oke Jaanu Alaap Demo');
    setMediaIsVideo(false);
    setLines(DEMO_OKE_JAANU.lines);
    setDuration(DEMO_OKE_JAANU.duration);
    setWaveform(createPlaceholderWaveform());
    setCurrentTime(0);
    setIsPlaying(false);
    setPipelineWarning(null);
    decodedAudioRef.current = null;
    setStatusLog('Loaded Oke Jaanu Alaap Demo.');
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setUploadedFile(file);
    setMediaUrl(url);
    setEngineAudioUrl(null);
    setMediaName(file.name);
    setMediaIsVideo(file.type.startsWith('video/'));
    setMediaDimensions({ width: 0, height: 0 });
    setAspectMode('original');
    setWaveform(createPlaceholderWaveform());
    setCurrentTime(0);
    setIsPlaying(false);
    setPipelineWarning(null);
    decodedAudioRef.current = null;
    if (file.type.startsWith('video/')) {
      const largeVideo = file.size >= LARGE_VIDEO_BYTES;
      e.target.value = '';
      setStatusLog(
        largeVideo
          ? `Loaded large video "${file.name}". It will be streamed to the GPU Engine for processing without loading the full video into browser memory.`
          : `Loaded video "${file.name}".`
      );
      return;
    }

    // Generate preview waveform right away for audio files.
    decodeAudioToMono16k(file, contentType === 'song')
      .then((d) => {
        decodedAudioRef.current = d;
        if (d.duration) setDuration(d.duration);
        if (d.waveform?.length) setWaveform(d.waveform);
      })
      .catch((err) => {
        setPipelineWarning(`Audio preview could not be decoded: ${err.message}`);
      });
    e.target.value = '';
    setStatusLog(
      contentType === 'song'
        ? `Loaded "${file.name}" (Song Mode). Optionally attach LRCLIB lyrics for exact spelling, then click "Sync Song".`
        : `Loaded "${file.name}" (Voiceover Mode). Click "Run Sync" to transcribe directly.`
    );
  };

  // Re-runs Gemini lyric correction + EN/HI dual-script + Alaap on existing timestamps (no extra Whisper call!)
  const handleRealignExistingLines = async () => {
    if (!lines.length) return;
    setIsProcessing(true);
    setProcessingProgress(8);
    setPipelineWarning(null);
    try {
      const isSong = contentType === 'song';
      const res = await alignAndTransliterateWithGemini({
        lines,
        syncedLrc: isSong ? syncedLrc : '',
        plainLyrics: isSong ? referenceLyrics : '',
        totalDuration: duration,
        geminiKey,
        geminiModel,
        llmProviderUrl,
        translitMode,
        isSong,
        onProgress: (msg) => {
          setStatusLog(msg);
          setProcessingProgress((value) => Math.min(92, (value ?? 8) + 7));
        },
      });
      let updated = res.lines;
      let alaapCount = 0;
      if (isSong && decodedAudioRef.current?.mono16k) {
        setStatusLog('Refreshing sustained Alaap vocal tails...');
        const ext = applyClientAlaapExtension(updated, decodedAudioRef.current.mono16k, decodedAudioRef.current.sampleRate);
        updated = ext.lines;
        alaapCount = ext.alaapCount;
      }
      setLines(updated);
      if (res.warning) setPipelineWarning(res.warning);
      setStatusLog(
        res.warning
          ? `Dual-script updated with fallback (${alaapCount} Alaap holds).`
          : `Re-aligned ${res.alignedCount} words with EN+हिंदी scripts • ${alaapCount} Alaap holds refreshed!`
      );
    } catch (err) {
      setPipelineWarning(err.message);
      setStatusLog(`Re-align error: ${err.message}`);
    } finally {
      setProcessingProgress(100);
      setIsProcessing(false);
      setTimeout(() => setProcessingProgress(null), 700);
    }
  };

  const runPrecisionSync = async () => {
    // Allow previewing LRCLIB without audio if user hasn't uploaded a file
    if (!uploadedFile) {
      if (contentType === 'song' && syncedLrc.trim()) {
        const parsed = parseLrcToLines(syncedLrc, duration);
        if (parsed.length) {
          setLines(parsed);
          setStatusLog(`Previewed ${parsed.length} LRCLIB lines (upload audio & click Sync Song for exact word timing + Alaap!).`);
          return;
        }
      }
      setStatusLog('Upload an audio or video file first.');
      return;
    }

    setIsProcessing(true);
    setProcessingProgress(8);
    setPipelineWarning(null);

    try {
      // Optional opt-in raw LRC timing (OFF by default) — still runs Gemini dual-script + Alaap!
      if (contentType === 'song' && forceRawLrc && syncedLrc.trim()) {
        const decoded = decodedAudioRef.current || await decodeAudioToMono16k(uploadedFile, true);
        decodedAudioRef.current = decoded;
        if (decoded.duration) setDuration(decoded.duration);
        if (decoded.waveform?.length) setWaveform(decoded.waveform);
        let parsed = parseLrcToLines(syncedLrc, decoded.duration);
        const res = await alignAndTransliterateWithGemini({
          lines: parsed,
          syncedLrc: '',
          plainLyrics: '',
          totalDuration: decoded.duration,
          geminiKey,
          geminiModel,
          llmProviderUrl,
          translitMode,
          isSong: true,
          onProgress: (msg) => {
            setStatusLog(msg);
            setProcessingProgress((value) => Math.min(92, (value ?? 8) + 7));
          },
        });
        const ext = applyClientAlaapExtension(res.lines, decoded.mono16k, decoded.sampleRate);
        setLines(ext.lines);
        if (res.warning) setPipelineWarning(res.warning);
        setStatusLog(`Raw LRC synced (${ext.lines.length} lines • ${ext.alaapCount} Alaap holds). Turn off "Use raw LRC timing" for real word sync.`);
        return;
      }

      // DEFAULT HYBRID PIPELINE: Whisper timestamps + LRCLIB spelling anchor + Gemini EN/HI + RMS Alaap
      let data;
      const isLargeVideo = mediaIsVideo && uploadedFile.size >= LARGE_VIDEO_BYTES;
      if (asrEngine === 'python_engine' || isLargeVideo) {
        setStatusLog(
          contentType === 'song'
            ? 'Python GPU Engine: Vocal Split → stable-ts Forced Alignment → Librosa Alaap...'
            : 'Python GPU Engine: Transcribing voiceover directly...'
        );
        data = await transcribeWithPrecisionEngine({
          file: uploadedFile,
          engineUrl,
          language: languageHint,
          contentType,
          songTitle: contentType === 'song' ? songQuery : '',
          referenceLyrics: contentType === 'song' ? stripLrcTimestamps(syncedLrc || referenceLyrics) : '',
          geminiKey,
          geminiModel,
          skipEnrichment: true,
        });
        if (data.lines?.length) {
          const res = await alignAndTransliterateWithGemini({
            lines: data.lines,
            syncedLrc: contentType === 'song' ? syncedLrc : '',
            plainLyrics: contentType === 'song' ? referenceLyrics : '',
            totalDuration: data.duration,
            geminiKey,
            geminiModel,
            llmProviderUrl,
            translitMode,
            isSong: contentType === 'song',
            onProgress: (msg) => {
              setStatusLog(msg);
              setProcessingProgress((value) => Math.min(92, (value ?? 8) + 6));
            },
          });
          data.lines = res.lines;
          data.warning = res.warning;
          data.pipeline = {
            ...(data.pipeline || {}),
            transliteration_mode: translitMode,
          };
        }
      } else {
        data = await transcribeWithGroqHybrid({
          file: uploadedFile,
          groqKey,
          geminiKey,
          geminiModel,
          groqModel,
          languageHint,
          contentType,
          syncedLrc: contentType === 'song' ? syncedLrc : '',
          referenceLyrics: contentType === 'song' ? referenceLyrics : '',
          translitMode,
          llmProviderUrl,
          onProgress: (msg) => {
            setStatusLog(msg);
            setProcessingProgress((value) => Math.min(92, (value ?? 8) + 6));
          },
        });
        if (data.mono16k) {
          decodedAudioRef.current = {
            mono16k: data.mono16k,
            sampleRate: data.sampleRate,
            duration: data.duration,
            waveform: data.waveform,
          };
        }
      }

      setLines(data.lines || []);
      if (data.audio_base64) {
        setEngineAudioUrl(`data:audio/wav;base64,${data.audio_base64}`);
      }
      setProcessingProgress(82);
      if (data.duration) setDuration(data.duration);
      if (data.waveform?.length) setWaveform(data.waveform);
      if (data.warning) setPipelineWarning(data.warning);

      setStatusLog(
        contentType === 'song'
          ? `Synced ${data.lines?.length || 0} lines • ${data.pipeline?.alaap_words_detected || 0} Alaap holds${data.pipeline?.asr_providers?.length ? ` • ASR: ${data.pipeline.asr_providers.join(', ')}` : ''}${attachedTrackName ? ' • LRCLIB anchored' : ''}`
          : `Voiceover synced: ${data.lines?.length || 0} lines (${data.pipeline?.total_words || 0} words).`
      );
    } catch (err) {
      setStatusLog(`Sync error: ${err.message}`);
      setPipelineWarning(err.message);
      setShowEngineModal(true);
    } finally {
      setProcessingProgress(100);
      setIsProcessing(false);
      setTimeout(() => setProcessingProgress(null), 700);
    }
  };

  const handleSearchLRCLIB = async () => {
    if (!songQuery.trim()) return;
    setStatusLog(`Searching LRCLIB for "${songQuery}"...`);
    try {
      const found = await searchSongLyricsLRCLIB(songQuery, engineStatus === 'online' ? engineUrl : '');
      setLrclibResults(found);
      setStatusLog(found.length ? `Found ${found.length} LRCLIB matches. Attach one as your lyric reference.` : 'No LRCLIB match found.');
    } catch (err) {
      setStatusLog(`LRCLIB search error: ${err.message}`);
    }
  };

  const handleRunVibeDirector = async () => {
    setVibeBusy(true);
    try {
      const sample = lines.slice(0, 3).map((l) => l.words.map((w) => w.en).join(' ')).join(' / ');
      let style;
      try {
        style = await generateAiVibeStyle({
          vibe: vibePrompt,
          sampleLyrics: sample,
          engineUrl: engineStatus === 'online' ? engineUrl : '',
          geminiKey,
          geminiModel,
        });
      } catch (primaryErr) {
        style = await generateVibeViaGeminiProxy(vibePrompt, sample, geminiKey, geminiModel);
        if (!style) throw primaryErr;
      }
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
      setPipelineWarning(`AI Vibe error: ${err.message}`);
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
      setBoxY(Math.max(6, Math.min(82, ny)));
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
        setBoxWidth(Math.max(38, Math.min(96, ow + dw)));
      }
      if (dir.includes('y')) {
        const dh = ev.clientY - sy;
        setBoxHeight(Math.max(60, Math.min(360, oh + dh)));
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
  useEffect(() => {
    if (
      activeLineIndex >= 0 &&
      (activeTemplateObj?.cutTransition === 'venetian' || revealMode === 'venetian_flash')
    ) {
      setFlashKey((k) => k + 1);
    }
  }, [activeLineIndex, activeTemplateObj?.cutTransition, revealMode]);

  const activePalette =
    MEGA_COLOR_PALETTES.find((palette) => palette.id === activeTemplateObj?.paletteId)?.colors || null;
  const activeDepthMaskUrl = depthMaskUrl || activeTemplateObj?.depthMaskUrl || null;
  const activeAlaapWord = useMemo(
    () => activeLine?.words?.find((w) => w.is_alaap && effectiveTime >= w.start && effectiveTime <= w.end) || null,
    [activeLine, effectiveTime]
  );

  // Live health stats for dual-script & Alaap detection
  const captionStats = useMemo(() => {
    let total = 0, dual = 0, alaap = 0;
    for (const l of lines) {
      for (const w of l.words || []) {
        total++;
        if (w.en && w.hi && w.en.trim() !== w.hi.trim()) dual++;
        if (w.is_alaap) alaap++;
      }
    }
    return { total, dual, alaap, dualPct: total ? Math.round((dual / total) * 100) : 0 };
  }, [lines]);

  // Quick EN↔हिंदी toggle button cycles Mix -> Hinglish/EN -> Devanagari -> Mix
  const quickToggleScript = () => {
    const mixId = findScriptModeId(SCRIPT_MODES, 'smart', 'mix') || SCRIPT_MODES[0]?.id || 'mix';
    const enId = findScriptModeId(SCRIPT_MODES, 'hinglish', 'roman', 'english') || 'english';
    const hiId = findScriptModeId(SCRIPT_MODES, 'deva', 'devanagari') || 'devanagari';
    const order = [mixId, enId, hiId].filter((v, idx, arr) => v && arr.indexOf(v) === idx);
    const curIdx = order.indexOf(scriptMode);
    const next = order[(curIdx + 1) % order.length] || mixId;
    setScriptMode(next);
  };

  const formatCase = (txt) => {
    if (textCase === 'upper') return txt.toUpperCase();
    if (textCase === 'lower') return txt.toLowerCase();
    return txt;
  };

  const computeWordScale = (word, idx, total, isDeva) => {
    if (bilingualStackMode !== 'inline' && (sizingStyle === 'en_small_hi_big' || sizingStyle === 'en_big_hi_small')) {
      return word.is_alaap ? 1.15 : 1;
    }
    if (sizingStyle === 'uniform') return 1;
    if (sizingStyle === 'en_small_hi_big') return isDeva ? 1.32 : 0.9;
    if (sizingStyle === 'en_big_hi_small') return isDeva ? 0.9 : 1.3;
    if (sizingStyle === 'top_big_bottom_small') return idx < Math.ceil(total / 2) ? 1.28 : 0.86;
    if (sizingStyle === 'last_word_bigger') return idx === total - 1 || word.is_alaap ? 1.44 : 0.94;
    if (sizingStyle === 'crescendo') return 0.85 + (idx / Math.max(1, total - 1)) * 0.55;
    if (sizingStyle === 'hero_emphasizer') return word.scale || 1;
    if (sizingStyle === 'random_editorial') return idx % 2 === 0 ? 1.26 : 0.88;
    return word.scale || 1;
  };

  const toggleWordAlaap = (lIdx, wIdx) => {
    setLines((prev) =>
      prev.map((l, li) => li !== lIdx ? l : {
        ...l,
        has_alaap: l.words.some((w, wi) => (wi === wIdx ? !w.is_alaap : w.is_alaap)),
        words: l.words.map((w, wi) => {
          if (wi !== wIdx) return w;
          const next = !w.is_alaap;
          const baseEn = String(w.en || '').replace(/\.+$/, '');
          const baseHi = String(w.hi || '').replace(/\.+$/, '');
          return {
            ...w,
            is_alaap: next,
            alaap_duration: next ? Math.max(1.4, w.end - w.start) : 0,
            en: next ? deterministicAlaapStretch(baseEn, false) : (w.raw && !DEVA_RX.test(w.raw) ? w.raw : baseEn),
            hi: next ? deterministicAlaapStretch(baseHi, true) : baseHi,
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

  const updateWordField = (lIdx, wIdx, field, value) => {
    setLines((prev) =>
      prev.map((l, li) => li !== lIdx ? l : {
        ...l,
        words: l.words.map((w, wi) => (wi !== wIdx ? w : { ...w, [field]: value })),
      })
    );
  };

  const nudgeLineTiming = (lIdx, delta) => {
    setLines((prev) =>
      prev.map((l, li) => li !== lIdx ? l : {
        ...l,
        start: Number(Math.max(0, l.start + delta).toFixed(2)),
        end: Number(Math.max(0.2, l.end + delta).toFixed(2)),
        display_end: Number(Math.max(0.2, (l.display_end || l.end) + delta).toFixed(2)),
        words: l.words.map((w) => ({
          ...w,
          start: Number(Math.max(0, w.start + delta).toFixed(2)),
          end: Number(Math.max(0.1, w.end + delta).toFixed(2)),
        })),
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

  const applyCaptionLayout = () => {
    setLines((prev) => reflowCaptionLines(prev, captionLineCount, captionWordsPerLine));
    setStatusLog(`Applied ${captionLineCount} caption line${captionLineCount === 1 ? '' : 's'} with ${captionWordsPerLine} words per line.`);
  };

  const handleImportProject = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      if (!json || typeof json !== 'object' || !Array.isArray(json.lines)) {
        throw new Error('Project must contain a lines array.');
      }
      const importedLines = json.lines.map((line, lineIndex) => {
        if (!line || typeof line !== 'object' || !Array.isArray(line.words)) {
          throw new Error(`Line ${lineIndex + 1} is missing a words array.`);
        }
        const start = Number(line.start);
        const end = Number(line.end);
        if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
          throw new Error(`Line ${lineIndex + 1} has invalid timing.`);
        }
        const words = line.words.map((word, wordIndex) => {
          if (!word || typeof word !== 'object') {
            throw new Error(`Line ${lineIndex + 1}, word ${wordIndex + 1} is invalid.`);
          }
          const wordStart = Number(word.start);
          const wordEnd = Number(word.end);
          if (!Number.isFinite(wordStart) || !Number.isFinite(wordEnd) || wordEnd < wordStart) {
            throw new Error(`Line ${lineIndex + 1}, word ${wordIndex + 1} has invalid timing.`);
          }
          const raw = String(word.raw || word.en || word.hi || '');
          return {
            ...word,
            id: String(word.id || `import_${lineIndex}_${wordIndex}`),
            en: String(word.en || raw),
            hi: String(word.hi || raw),
            raw,
            start: wordStart,
            end: wordEnd,
          };
        });
        return {
          ...line,
          id: String(line.id || `import_line_${lineIndex}`),
          start,
          end,
          display_end: Number.isFinite(Number(line.display_end)) ? Number(line.display_end) : end,
          words,
        };
      });
      setLines(importedLines);
      if (json.scriptMode) setScriptMode(json.scriptMode);
      if (json.revealMode) setRevealMode(json.revealMode);
      if (json.wordTransition) setWordTransition(json.wordTransition);
      if (json.motionEffect) setMotionEffect(json.motionEffect);
      if (json.sizingStyle) setSizingStyle(json.sizingStyle);
      if (json.alaapVisualEffect) setAlaapVisualEffect(json.alaapVisualEffect);
      if (json.latinFont) setLatinFont(json.latinFont);
      if (json.devanagariFont) setDevanagariFont(json.devanagariFont);
      setStatusLog(`Imported project "${file.name}" (${importedLines.length} lines).`);
      setShowExportModal(false);
    } catch (err) {
      setPipelineWarning(`Could not import project JSON: ${err.message}`);
    }
    e.target.value = '';
  };

  const seekPreviewForExport = async (targetTime) => {
    flushSync(() => setCurrentTime(targetTime));
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
  };

  const restorePreviewAfterExport = (timeSec, shouldPlay) => {
    flushSync(() => setCurrentTime(timeSec));
    if (mediaRef.current) mediaRef.current.currentTime = timeSec;
    if (engineAudioRef.current) engineAudioRef.current.currentTime = timeSec;
    if (shouldPlay) {
      const nativeStream =
        mediaRef.current?.captureStream?.() ||
        mediaRef.current?.mozCaptureStream?.();
      const nativeHasAudio = nativeStream?.getAudioTracks().length > 0;
      const fallbackAudio = engineAudioRef.current && !nativeHasAudio;
      Promise.all([
        mediaRef.current?.play(),
        fallbackAudio ? engineAudioRef.current.play() : Promise.resolve(),
      ])
        .then(() => setIsPlaying(true))
        .catch((err) => {
          setIsPlaying(false);
          setPipelineWarning(`Preview could not resume after export: ${err.message}`);
        });
    } else {
      setIsPlaying(false);
    }
  };

  const handleExportVideo = async (format = 'webm') => {
    const exportStartTime = mediaRef.current?.currentTime ?? currentTime;
    const wasPlaying = isPlaying;
    flushSync(() => setIsPlaying(false));
    setExportProgress(1);
    try {
      const result = await exportWebMVideo({
        mediaEl: mediaRef.current,
        fallbackAudioEl: engineAudioRef.current,
        mediaIsVideo,
        duration,
        lines,
        scriptMode,
        bilingualStackMode,
        revealMode,
        wordTransition,
        transitionSpeed,
        motionEffect,
        sizingStyle,
        alaapVisualEffect,
        latinFont,
        devanagariFont,
        primaryColor,
        accentColor,
        paletteColors: activePalette,
        hudOverlay,
        strokeWidth,
        shadowBlur,
        pillBg,
        letterSpacing,
        textAlign,
        rotation,
        boxX,
        boxY,
        boxWidth,
        boxHeight,
        syncOffset,
        textCase,
        template: activeTemplateObj,
        depthMaskUrl: activeDepthMaskUrl,
        width: exportDimensions.width,
        height: exportDimensions.height,
        fit: aspectMode === 'original' ? 'contain' : 'cover',
        frameRate,
        videoBitsPerSecond: qualityMode === '4k' ? 45_000_000 : qualityMode === '2k' ? 24_000_000 : 12_000_000,
        filename: `lipisync-${aspectMode.replace(':', 'x')}.${format}`,
        format,
        includeBackground: exportBackgroundMode === 'with_background',
        previewBackground: previewBackgroundMode,
        previewCaptionEl: captionBoxRef.current,
        previewStageEl: stageRef.current,
        wordsPerLine: captionWordsPerLine,
        onProgress: setExportProgress,
        onSeekPreview: seekPreviewForExport,
        onFormatResolved: ({ requestedFormat, actualFormat, filename: outName }) => {
          if (requestedFormat !== actualFormat) {
            setStatusLog(
              `Browser recorded ${actualFormat.toUpperCase()} instead of ${requestedFormat.toUpperCase()} — saved as ${outName}.`
            );
          }
        },
      });
      if (result?.filename) {
        setStatusLog(`Exported ${result.filename} (${Math.round(duration)}s).`);
      }
    } catch (err) {
      const message = err?.message || 'Unknown export error';
      setPipelineWarning(`Video export failed: ${message}`);
      setStatusLog(`Video export failed: ${message}`);
    } finally {
      restorePreviewAfterExport(exportStartTime, wasPlaying);
      setTimeout(() => setExportProgress(null), 1200);
    }
  };

  const handleShareToInstagram = async () => {
    if (!navigator.share || !navigator.canShare) {
      setPipelineWarning('Native sharing is not supported by this browser. Use a current mobile Safari or Chrome browser.');
      return;
    }
    if (!mediaUrl || !mediaIsVideo) {
      setPipelineWarning('Upload a video before sharing to Instagram / Edits.');
      return;
    }

    const exportStartTime = mediaRef.current?.currentTime ?? currentTime;
    const wasPlaying = isPlaying;
    flushSync(() => setIsPlaying(false));
    setExportProgress(1);
    try {
      const result = await exportWebMVideo({
        mediaEl: mediaRef.current,
        fallbackAudioEl: engineAudioRef.current,
        mediaIsVideo,
        duration,
        lines,
        scriptMode,
        bilingualStackMode,
        revealMode,
        wordTransition,
        transitionSpeed,
        motionEffect,
        sizingStyle,
        alaapVisualEffect,
        latinFont,
        devanagariFont,
        primaryColor,
        accentColor,
        paletteColors: activePalette,
        hudOverlay,
        strokeWidth,
        shadowBlur,
        pillBg,
        letterSpacing,
        textAlign,
        rotation,
        boxX,
        boxY,
        boxWidth,
        boxHeight,
        syncOffset,
        textCase,
        template: activeTemplateObj,
        depthMaskUrl: activeDepthMaskUrl,
        width: exportDimensions.width,
        height: exportDimensions.height,
        fit: aspectMode === 'original' ? 'contain' : 'cover',
        frameRate,
        videoBitsPerSecond: qualityMode === '4k' ? 45_000_000 : qualityMode === '2k' ? 24_000_000 : 12_000_000,
        filename: `lipisync-${aspectMode.replace(':', 'x')}.mp4`,
        format: 'mp4',
        download: false,
        includeBackground: exportBackgroundMode === 'with_background',
        previewBackground: previewBackgroundMode,
        previewCaptionEl: captionBoxRef.current,
        previewStageEl: stageRef.current,
        wordsPerLine: captionWordsPerLine,
        onProgress: setExportProgress,
        onSeekPreview: seekPreviewForExport,
      });

      const mime = result.format === 'mp4' ? 'video/mp4' : 'video/webm';
      const file = new File([result.blob], result.filename, { type: mime });
      const shareData = {
        files: [file],
        title: 'LipiSync Reel',
        text: 'Created with LipiSync',
      };
      if (!navigator.canShare(shareData)) {
        throw new Error(`This browser cannot share ${result.format.toUpperCase()} files from the web.`);
      }
      await navigator.share(shareData);
      setStatusLog('Share sheet opened. Choose Instagram Reels or Edits.');
    } catch (err) {
      if (err?.name !== 'AbortError') {
        const message = err?.message || 'Unknown sharing error';
        setPipelineWarning(`Could not share to Instagram / Edits: ${message}`);
        setStatusLog(`Share failed: ${message}`);
      }
    } finally {
      restorePreviewAfterExport(exportStartTime, wasPlaying);
      setTimeout(() => setExportProgress(null), 1200);
    }
  };

  const visibleTemplates = templateFilter === 'all'
    ? MEGA_TEMPLATES
    : MEGA_TEMPLATES.filter((t) => t.category === templateFilter);
  const previewAspectRatio = getAspectRatio(aspectMode, mediaDimensions.width, mediaDimensions.height);
  const exportDimensions = getExportDimensions(aspectMode, mediaDimensions.width, mediaDimensions.height, qualityMode);
  const visibleSavedKits = templateFilter === 'all' ? savedKits : [];

  const filteredLatin = LATIN_FONTS.filter((f) => f.toLowerCase().includes(fontSearch.toLowerCase()));
  const filteredDeva = DEVANAGARI_FONTS.filter((f) => f.toLowerCase().includes(fontSearch.toLowerCase()));

  const getMainWordDisplay = (word, wIdx) => {
    if (bilingualStackMode === 'en_top') return word.en || romanizeDevanagariWord(word.hi || word.raw);
    if (bilingualStackMode === 'hi_top') return word.hi || word.raw || word.en;
    return getWordDisplayText(word, scriptMode, wIdx, activeLineIndex);
  };

  const getStackSubtitle = (line) => {
    if (!line?.words?.length) return { text: '', isDeva: false };
    if (bilingualStackMode === 'en_top') {
      const text = line.words.map((w) => w.hi || w.en).join(' ');
      return { text, isDeva: DEVA_RX.test(text) };
    }
    if (bilingualStackMode === 'hi_top') {
      const text = line.words.map((w) => w.en || romanizeDevanagariWord(w.hi)).join(' ');
      return { text, isDeva: DEVA_RX.test(text) };
    }
    if (revealMode === 'dual_script_echo') {
      const useEn = scriptMode.includes('deva');
      const text = line.words.map((w) => (useEn ? w.en : w.hi)).join(' ');
      return { text, isDeva: DEVA_RX.test(text) };
    }
    return { text: '', isDeva: false };
  };

  const activeStackSubtitle = getStackSubtitle(activeLine);

  return (
    <div className="min-h-screen bg-[#08080c] text-zinc-100 flex flex-col">
      {isProcessing && processingProgress !== null && (
        <div className="fixed top-20 left-1/2 z-[70] -translate-x-1/2 w-[calc(100%-2rem)] max-w-md rounded-2xl border border-fuchsia-400/40 bg-[#11111c]/95 p-4 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center gap-4">
            <div
              className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full"
              style={{ background: `conic-gradient(#d946ef ${processingProgress * 3.6}deg,#27272a 0deg)` }}
            >
              <div className="absolute inset-[5px] grid place-items-center rounded-full bg-[#11111c]">
                <span className="text-xs font-black text-fuchsia-200">{processingProgress}%</span>
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-bold">
                <span className="h-2 w-2 rounded-full bg-fuchsia-400 ls-processing-dot" />
                Syncing & transliteration
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{statusLog}</p>
            </div>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-800">
            <div className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-violet-500 to-amber-400 transition-all" style={{ width: `${processingProgress}%` }} />
          </div>
        </div>
      )}
      {/* V6 Top Studio Header */}
      <header className="min-h-14 py-2 border-b border-white/10 px-4 flex flex-wrap items-center justify-between gap-2 bg-[#0c0c13]/95 backdrop-blur">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-fuchsia-500 via-purple-500 to-amber-400 flex items-center justify-center font-black text-black shadow-lg shadow-fuchsia-900/30 shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-tight flex items-center gap-2">
              LipiSync Studio v6 Final
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-gradient-to-r from-fuchsia-600/40 to-indigo-600/40 border border-fuchsia-400/30 text-fuchsia-200 font-bold">
                v6 PRO
              </span>
            </h1>
            <p className="text-[11px] text-zinc-400 truncate max-w-[300px] sm:max-w-[420px]">
              {mediaName} • ASR: {asrEngine === 'python_engine' ? 'Python GPU' : 'Groq Whisper'} • Transliteration: {translitMode === 'indicxlit' ? 'IndicXlit' : translitMode === 'hybrid' ? 'Hybrid' : 'LLM'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Song / Voiceover Mode Toggle */}
          <div className="flex items-center rounded-lg bg-[#141420] border border-white/10 p-0.5 text-xs">
            <button
              onClick={() => {
                setContentType('song');
                setStatusLog('Song Mode — Whisper timing + LRCLIB spelling anchor + Alaap holds.');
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
                setStatusLog('Voiceover Mode — direct Whisper transcription (no LRCLIB / Alaap stretch).');
              }}
              className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition ${
                contentType === 'voiceover' ? 'bg-fuchsia-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Mic className="w-3 h-3" /> Voiceover
            </button>
          </div>

          <select
            value={languageHint}
            onChange={(e) => setLanguageHint(e.target.value)}
            title="Language Hint"
            className="px-2 py-1.5 rounded-lg bg-[#141420] border border-white/10 text-xs text-zinc-200"
          >
            <option value="auto">Auto Lang</option>
            <option value="hindi">Hindi (hi)</option>
            <option value="hinglish">Hinglish</option>
            <option value="english">English (en)</option>
            <option value="punjabi">Punjabi (pa)</option>
          </select>

          <label className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-black hover:bg-zinc-200 cursor-pointer flex items-center gap-1.5 transition">
            <Upload className="w-3.5 h-3.5" /> Upload Reel / Song
            <input type="file" accept="audio/*,video/*" className="hidden" onChange={handleFileUpload} />
          </label>

          {uploadedFile && (
            <button
              onClick={runPrecisionSync}
              disabled={isProcessing}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-fuchsia-500 to-amber-500 text-black hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isProcessing
                ? 'Syncing...'
                : contentType === 'song'
                  ? (attachedTrackName ? 'Sync Song + LRCLIB' : 'Sync Song')
                  : 'Run Sync'}
            </button>
          )}

          <button
            onClick={() => setShowEngineModal(true)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${
              asrEngine === 'python_engine' && engineStatus === 'online'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-[#171724] border-white/15 text-zinc-200 hover:border-white/30'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${
              asrEngine === 'python_engine' && engineStatus === 'online' ? 'bg-emerald-400' : 'bg-amber-400'
            }`} />
            <Cpu className="w-3.5 h-3.5" />
            {asrEngine === 'python_engine'
              ? (engineStatus === 'online' ? 'GPU Engine' : 'Engine Setup')
              : (groqModel === 'whisper-large-v3-turbo' ? 'Groq Turbo' : 'Groq Whisper v3')}
          </button>

          <button
            onClick={() => setShowExportModal(true)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:opacity-90 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export
          </button>
        </div>
      </header>

      {isProcessing && (
        <div className="h-1 w-full bg-fuchsia-950/60 overflow-hidden">
          <div className="h-full w-1/3 bg-gradient-to-r from-fuchsia-500 via-amber-400 to-indigo-500 animate-[ls-slide_1.2s_ease-in-out_infinite]" />
        </div>
      )}

      {/* Main 2-Column Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* Left: V6 9:16 Reels Preview Stage + Inline Waveform + Nudge Controls */}
        <div className="lg:col-span-5 border-r border-white/10 p-4 flex flex-col items-center bg-[#09090f] gap-2.5 overflow-y-auto">
          {/* Preview Toolbar */}
          <div className="w-full max-w-[340px] flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShowEditDrawer(true)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#151521] border border-white/10 hover:border-fuchsia-400/50 flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5 text-fuchsia-400" /> Edit Captions ({lines.length})
              </button>
              <button
                onClick={loadDemo}
                title="Load Oke Jaanu Demo"
                className="px-2 py-1.5 rounded-lg text-[11px] font-medium bg-[#151521] border border-white/10 hover:border-white/25 text-zinc-300"
              >
                Oke Jaanu
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={depthMaskInputRef}
                type="file"
                accept="image/png,image/webp"
                className="hidden"
                onChange={handleDepthMaskUpload}
              />
              <button
                onClick={() => depthMaskInputRef.current?.click()}
                title="Load a transparent foreground cutout mask for Behind-Head captions"
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                  depthMaskUrl
                    ? 'bg-lime-500/15 border-lime-400/50 text-lime-200'
                    : 'bg-[#151521] border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                <Upload className="w-3.5 h-3.5 inline mr-1" />Depth Mask
              </button>
              {depthMaskUrl && (
                <button
                  onClick={() => setDepthMaskUrl(null)}
                  title="Clear depth mask"
                  className="p-1.5 rounded-lg bg-[#151521] border border-white/10 text-zinc-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                onClick={quickToggleScript}
                title="Cycle EN+हिंदी Mix / Roman / Devanagari"
                className="px-2 py-1.5 rounded-lg text-[11px] font-bold bg-[#151521] border border-white/10 hover:border-amber-400/50 text-amber-200"
              >
                EN↔हिंदी
              </button>
              <button
                onClick={() => setShowSafeZone((s) => !s)}
                title="Toggle Instagram Safe Zone Overlay"
                className={`p-1.5 rounded-lg border transition ${
                  showSafeZone ? 'bg-pink-500/20 border-pink-400 text-pink-200' : 'bg-[#151521] border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="w-full max-w-[340px] flex items-center justify-between rounded-lg bg-[#12121c] border border-white/10 px-3 py-2">
            <span className="text-[11px] font-semibold text-zinc-300">Preview / Export Ratio</span>
            <select
              value={aspectMode}
              onChange={(e) => setAspectMode(e.target.value)}
              className="rounded-md bg-[#1a1a28] border border-white/15 px-2 py-1 text-[11px] text-zinc-200"
            >
              {ASPECT_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
          </div>

          {/* Responsive Preview Frame */}
          <div
            ref={stageRef}
            className="relative shrink-0 rounded-[28px] overflow-hidden border border-white/15 shadow-2xl shadow-black/70 bg-gradient-to-b from-[#1e1033] via-[#121120] to-[#08080e] select-none"
            style={{
              aspectRatio: previewAspectRatio,
              width: 'min(300px, 100%)',
              background: PREVIEW_BACKGROUNDS.find((item) => item.id === previewBackgroundMode)?.value,
            }}
          >
            {mediaUrl && mediaIsVideo && (
              <video
                ref={mediaRef}
                src={mediaUrl}
                playsInline
                className={`absolute inset-0 w-full h-full ${aspectMode === 'original' ? 'object-contain' : 'object-cover'}`}
                onLoadedMetadata={(e) => {
                  setDuration(e.currentTarget.duration || 30);
                  setMediaDimensions({
                    width: e.currentTarget.videoWidth || 0,
                    height: e.currentTarget.videoHeight || 0,
                  });
                }}
              />
            )}
            {mediaUrl && !mediaIsVideo && (
              <audio
                ref={mediaRef}
                src={mediaUrl}
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 30)}
              />
            )}
            {engineAudioUrl && (
              <audio
                ref={engineAudioRef}
                src={engineAudioUrl}
                preload="auto"
                className="hidden"
              />
            )}

            <StageOverlays
              hudOverlay={hudOverlay}
              flashKey={flashKey}
              cutTransition={revealMode === 'venetian_flash' ? 'venetian' : activeTemplateObj?.cutTransition || 'none'}
              currentClock={formatClock(currentTime)}
            />

            {activeDepthMaskUrl && activeTemplateObj?.depthBehind && (
              <img
                src={activeDepthMaskUrl}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 z-20 h-full w-full object-cover pointer-events-none"
              />
            )}

            {showSafeZone && (
              <div data-export-ignore="1" className="absolute inset-0 pointer-events-none z-20">
                <div className="absolute top-0 inset-x-0 h-14 bg-red-500/15 border-b border-dashed border-red-400/50 text-[9px] text-red-200 p-2">IG Top Bar</div>
                <div className="absolute right-0 top-1/2 -translate-y-1/2 w-12 h-48 bg-red-500/15 border-l border-dashed border-red-400/50" />
                <div className="absolute bottom-0 inset-x-0 h-28 bg-red-500/15 border-t border-dashed border-red-400/50 text-[9px] text-red-200 p-2">IG Caption & Audio Area</div>
              </div>
            )}

            {/* Zero-Jump Top-Anchored Draggable + Resizable Caption Box */}
            <div
              ref={captionBoxRef}
              data-export-caption="1"
              onPointerDown={startDrag}
              style={{
                left: `${boxX}%`,
                top: `${boxY}%`,
                width: `${boxWidth}%`,
                height: `${boxHeight}px`,
                transform: `translateX(-50%) rotate(${rotation}deg)`,
                textAlign,
              }}
              className="group touch-none touch-stage absolute z-10 cursor-move px-2 py-2.5 rounded-lg border border-transparent hover:border-fuchsia-400/60 active:border-fuchsia-400/80 overflow-hidden transition-colors"
            >
              <div data-resize="1" onPointerDown={startResize('x')} className="opacity-0 group-hover:opacity-100 absolute right-0 top-1/2 -translate-y-1/2 w-2 h-8 bg-fuchsia-400 rounded-full cursor-ew-resize" />
              <div data-resize="1" onPointerDown={startResize('y')} className="opacity-0 group-hover:opacity-100 absolute bottom-0 left-1/2 -translate-x-1/2 h-2 w-8 bg-fuchsia-400 rounded-full cursor-ns-resize" />
              <div data-resize="1" onPointerDown={startResize('xy')} className="opacity-0 group-hover:opacity-100 absolute bottom-0 right-0 w-3 h-3 bg-amber-400 rounded-full cursor-nwse-resize" />

              <div
                ref={contentRef}
                style={{ transform: `translateY(${overflowShiftY}px)`, transition: 'transform 220ms ease-out' }}
              >
                <CaptionRenderer
                  activeLine={activeLine}
                  activeLineIndex={activeLineIndex}
                  lines={lines}
                  effectiveTime={effectiveTime}
                  template={activeTemplateObj}
                  scriptMode={scriptMode}
                  bilingualStackMode={bilingualStackMode}
                  revealMode={revealMode}
                  wordTransition={wordTransition}
                  transitionSpeed={transitionSpeed}
                  motionEffect={motionEffect}
                  sizingStyle={sizingStyle}
                  alaapVisualEffect={alaapVisualEffect}
                  latinFont={latinFont}
                  devanagariFont={devanagariFont}
                  primaryColor={primaryColor}
                  accentColor={accentColor}
                  paletteColors={activePalette}
                  strokeWidth={strokeWidth}
                  shadowBlur={shadowBlur}
                  pillBg={pillBg}
                  textCase={textCase}
                  textAlign={textAlign}
                  wordsPerLine={captionWordsPerLine}
                  getMainWordDisplay={getMainWordDisplay}
                  formatCase={formatCase}
                  computeWordScale={computeWordScale}
                  stackSubtitle={activeStackSubtitle}
                />
              </div>
            </div>

            {/* Subtle bottom media label chip (v6 aesthetic) */}
            <div data-export-ignore="1" className="absolute bottom-3 inset-x-3 z-10 pointer-events-none flex items-center justify-between">
              <div className="px-2.5 py-1 rounded-full bg-black/55 backdrop-blur border border-white/10 text-[10px] text-zinc-300 truncate max-w-[230px]">
                {mediaName}
              </div>
            </div>
          </div>

          {/* V6 Inline Vocal Waveform Scrubber */}
          <div className="w-full max-w-[340px] space-y-2">
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[#12121c] border border-white/10">
              <button
                onClick={togglePlay}
                title={isPlaying ? 'Pause' : 'Play'}
                className="w-8 h-8 shrink-0 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>
              <button
                onClick={() => {
                  seekTo(0);
                  if (mediaRef.current && mediaUrl && isPlaying) {
                    mediaRef.current.play().catch(() => {});
                  }
                }}
                title="Start Over (0:00)"
                className="w-8 h-8 shrink-0 rounded-full bg-[#1a1a28] border border-white/15 text-zinc-200 flex items-center justify-center hover:border-fuchsia-400/60 hover:text-white transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <div
                onClick={handleScrubWaveform}
                title="Click anywhere to seek"
                className="relative flex-1 h-9 flex items-center gap-[2px] cursor-pointer"
              >
                {waveform.map((v, i) => {
                  const pct = i / waveform.length;
                  const played = pct <= currentTime / (duration || 1);
                  return (
                    <div
                      key={i}
                      style={{ height: `${Math.max(16, v * 100)}%` }}
                      className={`flex-1 rounded-full transition-colors ${
                        played ? 'bg-gradient-to-t from-fuchsia-500 to-amber-300' : 'bg-zinc-700/80'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Timestamp + V6 Discrete Sync Nudge Buttons */}
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-mono text-zinc-300">
                {formatClock(currentTime)} / {formatClock(duration)}
              </span>
              <div className="flex items-center gap-1">
                {[-0.5, -0.1].map((d) => (
                  <button
                    key={d}
                    onClick={() => nudgeOffset(d)}
                    className="px-1.5 py-1 rounded bg-[#151521] border border-white/10 hover:border-fuchsia-400/50 font-mono text-[10px] text-zinc-300"
                  >
                    {d}s
                  </button>
                ))}
                <button
                  onClick={() => setSyncOffset(0)}
                  title="Click to reset sync offset to 0.0s"
                  className={`px-2 py-1 rounded font-mono text-[10px] border ${
                    syncOffset !== 0
                      ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                      : 'bg-[#101018] border-white/10 text-zinc-400'
                  }`}
                >
                  {syncOffset >= 0 ? `+${syncOffset.toFixed(1)}s` : `${syncOffset.toFixed(1)}s`}
                </button>
                {[0.1, 0.5].map((d) => (
                  <button
                    key={d}
                    onClick={() => nudgeOffset(d)}
                    className="px-1.5 py-1 rounded bg-[#151521] border border-white/10 hover:border-fuchsia-400/50 font-mono text-[10px] text-zinc-300"
                  >
                    +{d}s
                  </button>
                ))}
              </div>
            </div>

            {/* V6 Alaap Hold Bar & Status */}
            <div className="flex items-center gap-2 min-h-[24px]">
              {activeAlaapWord && (
                <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 font-bold animate-pulse">
                  ✨ ALAAP HOLD • {(activeAlaapWord.alaap_duration || 0).toFixed(1)}s
                </span>
              )}
              <span className="text-[11px] text-zinc-400 truncate">{statusLog}</span>
            </div>

            {/* Visible Pipeline Warning Banner (never swallow Gemini/LRCLIB errors!) */}
            {pipelineWarning && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/40 text-[11px] text-amber-100 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="flex-1 leading-snug">{pipelineWarning}</div>
                <button onClick={() => setPipelineWarning(null)} className="text-amber-300 hover:text-white">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: V6 5-Tab Creator Studio Controls */}
        <div className="lg:col-span-7 flex flex-col overflow-hidden">
          <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-2.5 bg-[#0c0c13] overflow-x-auto">
            {[
              ['templates', 'Templates'],
              ['script', 'Script & Alaap'],
              ['animate', 'Animate'],
              ['style', 'Style & Fonts'],
              ['lrclib', 'LRCLIB Sync'],
            ].map(([id, label]) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  activeTab === id
                    ? 'bg-white text-black shadow-sm'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {/* TAB 1: V6 TEMPLATES WITH CATEGORY FILTERS */}
            {activeTab === 'templates' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  {MEGA_TEMPLATE_CATEGORIES.map(({ id, label }) => (
                    <button
                      key={id}
                      onClick={() => setTemplateFilter(id)}
                      className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                        templateFilter === id
                          ? 'bg-fuchsia-600/25 border-fuchsia-400 text-white'
                          : 'bg-[#12121c] border-white/10 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {[...visibleTemplates, ...visibleSavedKits].map((tpl) => {
                    const isCustom = String(tpl.id).startsWith('kit_');
                    const active = activeTemplateId === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        onClick={() => applyTemplate(tpl)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && applyTemplate(tpl)}
                        className={`group p-3 rounded-2xl bg-[#11111b] border text-left cursor-pointer transition ${
                          active
                            ? 'border-fuchsia-400 bg-fuchsia-950/20 shadow-lg shadow-fuchsia-950/30'
                            : 'border-white/10 hover:border-white/25'
                        }`}
                      >
                        <LiveMiniPreview type="template" template={tpl} active={active} />
                        <div className="flex items-center justify-between gap-2 mt-2.5">
                          <div className="text-xs font-bold truncate">{tpl.name}</div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-amber-300">
                              {tpl.badge || getTemplateCategory(tpl)}
                            </span>
                            {isCustom && (
                              <button
                                onClick={(e) => { e.stopPropagation(); deleteSavedKit(tpl.id); }}
                                className="text-zinc-500 hover:text-red-400 p-0.5"
                                title="Delete custom kit"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="p-3 rounded-xl bg-[#12121c] border border-white/10 flex gap-2">
                  <input
                    value={kitName}
                    onChange={(e) => setKitName(e.target.value)}
                    placeholder="Save current look as Custom Style Kit..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-[#090910] border border-white/10 text-xs"
                  />
                  <button
                    onClick={saveCurrentStyleKit}
                    className="px-3.5 py-1.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-semibold flex items-center gap-1"
                  >
                    <Save className="w-3.5 h-3.5" /> Save Kit
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: V6 SCRIPT & ALAAP (BILINGUAL STACK MODE + VERTICAL RADIO CARDS) */}
            {activeTab === 'script' && (
              <div className="space-y-6">
                {/* Live dual-script diagnostic pill */}
                <div className="p-3 rounded-xl bg-[#12121c] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3">
                    <span className={captionStats.dualPct >= 50 ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                      Dual-Script (EN+हिंदी): {captionStats.dualPct}% ({captionStats.dual}/{captionStats.total})
                    </span>
                    <span className="text-amber-200/90">• ✨ {captionStats.alaap} Alaap holds</span>
                  </div>
                  {captionStats.total > 0 && captionStats.dualPct < 80 && (
                    <button
                      onClick={handleRealignExistingLines}
                      disabled={isProcessing}
                      className="px-2.5 py-1 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-[11px] font-bold flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${isProcessing ? 'animate-spin' : ''}`} />
                      Fix EN + हिंदी
                    </button>
                  )}
                </div>

                {/* V6 BILINGUAL STACK MODE */}
                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">Bilingual Stack Mode</h3>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      ['inline', 'Inline Mix'],
                      ['en_top', 'EN Top + हिं'],
                      ['hi_top', 'हिं Top + EN'],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        onClick={() => setBilingualStackMode(id)}
                        className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
                          bilingualStackMode === id
                            ? 'bg-gradient-to-r from-fuchsia-600/35 to-indigo-600/35 border-fuchsia-400 text-white'
                            : 'bg-[#12121c] border-white/10 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="p-4 rounded-xl bg-[#12121c] border border-white/10 space-y-3">
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Caption Lines & Word Count</h3>
                      <p className="mt-1 text-[11px] text-zinc-500">Reflow existing captions into the selected line and word limits.</p>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-[11px] text-zinc-400">
                        Lines per caption
                        <select
                          value={captionLineCount}
                          onChange={(e) => setCaptionLineCount(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg bg-[#090910] border border-white/15 px-3 py-2 text-zinc-100"
                        >
                          {[1, 2, 3].map((count) => <option key={count} value={count}>{count} line{count === 1 ? '' : 's'}</option>)}
                        </select>
                      </label>
                      <label className="text-[11px] text-zinc-400">
                        Words per line
                        <select
                          value={captionWordsPerLine}
                          onChange={(e) => setCaptionWordsPerLine(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg bg-[#090910] border border-white/15 px-3 py-2 text-zinc-100"
                        >
                          {[2, 3, 4, 5, 6, 8, 10, 12].map((count) => <option key={count} value={count}>{count} words</option>)}
                        </select>
                      </label>
                    </div>
                    <button
                      onClick={applyCaptionLayout}
                      className="w-full px-3 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-fuchsia-600 text-xs font-bold"
                    >
                      Apply Caption Layout
                    </button>
                  </div>
                </div>

                {/* V6 Vertical SCRIPT MODES List */}
                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
                    Script Modes (Strict Alaap-Only Stylizer)
                  </h3>
                  <div className="space-y-2">
                    {SCRIPT_MODES.map((m) => {
                      const active = scriptMode === m.id;
                      return (
                        <button
                          key={m.id}
                          onClick={() => setScriptMode(m.id)}
                          className={`w-full p-3 rounded-xl border text-left transition flex items-center justify-between gap-3 ${
                            active
                              ? 'bg-fuchsia-500/15 border-fuchsia-400 text-white'
                              : 'bg-[#12121c] border-white/10 text-zinc-200 hover:border-white/25'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-bold">{m.name}</div>
                            <div className="text-[11px] text-zinc-400 mt-0.5">{getScriptModeDesc(m)}</div>
                          </div>
                          <span className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                            active ? 'border-fuchsia-400' : 'border-zinc-600'
                          }`}>
                            {active && <span className="w-2 h-2 rounded-full bg-fuchsia-400" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Alaap Visual Effects */}
                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-2 flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5" /> Alaap / Sustained Note Visual Effect
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {MEGA_ALAAP_EFFECTS.map((ef) => (
                      <button
                        key={ef.id}
                        onClick={() => setAlaapVisualEffect(ef.id)}
                        className={`p-2 rounded-xl border transition ${
                          alaapVisualEffect === ef.id
                            ? 'bg-amber-500/15 border-amber-400'
                            : 'bg-[#12121c] border-white/10 hover:border-white/25'
                        }`}
                      >
                        <LiveMiniPreview type="alaap" id={ef.id} active={alaapVisualEffect === ef.id} />
                        <div className="text-xs font-medium text-center">{ef.name}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: V6 ANIMATE (TALL REVEAL CARDS + TRANSITIONS + MOTION + SIZING) */}
            {activeTab === 'animate' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">Caption Reveal Modes</h3>
                  <div className="grid grid-cols-2 gap-3">
                    {MEGA_REVEAL_MODES.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setRevealMode(m.id)}
                        className={`p-2.5 rounded-2xl border transition ${
                          revealMode === m.id
                            ? 'border-fuchsia-400 bg-fuchsia-500/15'
                            : 'border-white/10 bg-[#12121c] hover:border-white/25'
                        }`}
                      >
                        <LiveMiniPreview type="reveal" id={m.id} active={revealMode === m.id} tall />
                        <div className="text-xs font-semibold text-center">{m.name}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Word Transition (Zero-Glitch)</h3>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                      <span>Speed: {transitionSpeed}ms</span>
                      <input
                        type="range" min={120} max={600} step={20} value={transitionSpeed}
                        onChange={(e) => setTransitionSpeed(Number(e.target.value))}
                        className="w-24 accent-fuchsia-500"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {MEGA_WORD_TRANSITIONS.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setWordTransition(t.id)}
                        className={`p-2 rounded-xl border ${
                          wordTransition === t.id ? 'border-fuchsia-400 bg-fuchsia-500/15' : 'border-white/10 bg-[#12121c]'
                        }`}
                      >
                        <LiveMiniPreview type="transition" id={t.id} active={wordTransition === t.id} />
                        <div className="text-xs font-medium text-center">{t.name}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">Motion Effect (None First)</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {MEGA_MOTION_EFFECTS.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setMotionEffect(m.id)}
                        className={`p-2 rounded-xl border ${
                          motionEffect === m.id ? 'border-fuchsia-400 bg-fuchsia-500/15' : 'border-white/10 bg-[#12121c]'
                        }`}
                      >
                        <LiveMiniPreview type="motion" id={m.id} active={motionEffect === m.id} />
                        <div className="text-xs font-medium text-center">{m.name}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">Dynamic Text Sizing Style</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {MEGA_SIZING_STYLES.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => setSizingStyle(s.id)}
                        className={`p-2 rounded-xl border ${
                          sizingStyle === s.id ? 'border-fuchsia-400 bg-fuchsia-500/15' : 'border-white/10 bg-[#12121c]'
                        }`}
                      >
                        <LiveMiniPreview type="sizing" id={s.id} active={sizingStyle === s.id} />
                        <div className="text-xs font-medium text-center">{s.name}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: V6 STYLE & FONTS (COMBINED) */}
            {activeTab === 'style' && (
              <div className="space-y-6">
                <div className="p-4 rounded-xl bg-[#12121c] border border-white/10">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-3">Fun Preview Background</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {PREVIEW_BACKGROUNDS.map((background) => (
                      <button
                        key={background.id}
                        onClick={() => setPreviewBackgroundMode(background.id)}
                        className={`rounded-xl border overflow-hidden transition ${previewBackgroundMode === background.id ? 'border-fuchsia-400 ring-1 ring-fuchsia-400/60' : 'border-white/10 hover:border-white/30'}`}
                      >
                        <div className="h-12" style={{ background: background.value }} />
                        <div className="px-2 py-1.5 text-[10px] font-semibold text-zinc-300">{background.label}</div>
                      </button>
                    ))}
                  </div>
                </div>
                {/* AI Vibe & Font Director */}
                <div className="p-4 rounded-xl bg-gradient-to-br from-fuchsia-950/40 to-indigo-950/40 border border-fuchsia-500/30 space-y-2.5">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <Wand2 className="w-4 h-4 text-fuchsia-400" /> AI Vibe & Font Director
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={vibePrompt}
                      onChange={(e) => setVibePrompt(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-lg bg-[#0b0b12] border border-white/15 text-xs"
                    />
                    <button
                      onClick={handleRunVibeDirector}
                      disabled={vibeBusy}
                      className="px-4 py-2 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-bold"
                    >
                      {vibeBusy ? 'Directing...' : 'Auto-Style'}
                    </button>
                  </div>
                </div>

                {/* Layout, Alignment, Case, Colors, Stroke & Shadow */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-3 p-4 rounded-xl bg-[#12121c] border border-white/10">
                    <div className="font-bold text-zinc-300">Alignment, Case & Rotation</div>
                    <div className="flex gap-2">
                      {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]].map(([al, Icon]) => (
                        <button
                          key={al}
                          onClick={() => setTextAlign(al)}
                          className={`p-2 rounded-lg border ${textAlign === al ? 'border-fuchsia-400 bg-fuchsia-500/20' : 'border-white/10 bg-[#090910]'}`}
                        >
                          <Icon className="w-4 h-4" />
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      {[['normal', 'Normal'], ['upper', 'UPPER'], ['lower', 'lower']].map(([c, lbl]) => (
                        <button
                          key={c}
                          onClick={() => setTextCase(c)}
                          className={`px-3 py-1.5 rounded-lg border ${textCase === c ? 'border-fuchsia-400 bg-fuchsia-500/20' : 'border-white/10 bg-[#090910]'}`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <div>
                      <label className="text-zinc-400">Rotation: {rotation}°</label>
                      <input type="range" min={-15} max={15} value={rotation} onChange={(e) => setRotation(Number(e.target.value))} className="w-full accent-fuchsia-500" />
                    </div>
                    <div>
                      <label className="text-zinc-400">Letter Spacing: {letterSpacing}px</label>
                      <input type="range" min={-1} max={6} step={0.5} value={letterSpacing} onChange={(e) => setLetterSpacing(Number(e.target.value))} className="w-full accent-fuchsia-500" />
                    </div>
                  </div>

                  <div className="space-y-3 p-4 rounded-xl bg-[#12121c] border border-white/10">
                    <div className="font-bold text-zinc-300">Colors, Pill, Stroke & Shadow</div>
                    <div className="flex gap-4">
                      <label className="flex flex-col gap-1">Text <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="w-10 h-8 rounded" /></label>
                      <label className="flex flex-col gap-1">Accent <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-10 h-8 rounded" /></label>
                      <label className="flex flex-col gap-1">
                        Pill
                        <button
                          onClick={() => setPillBg(pillBg === 'transparent' ? '#facc15' : 'transparent')}
                          className="px-2.5 py-1.5 rounded border border-white/15"
                        >
                          {pillBg === 'transparent' ? 'Off' : 'On'}
                        </button>
                      </label>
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

                {/* Curated Pairs */}
                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">Curated Latin + Devanagari Pairings</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {FONT_PAIRS.map((fp) => (
                      <button
                        key={fp.id}
                        onClick={() => { setFontPairId(fp.id); setLatinFont(fp.latin); setDevanagariFont(fp.devanagari); }}
                        className={`p-2.5 rounded-xl border text-left ${
                          fontPairId === fp.id ? 'border-fuchsia-400 bg-fuchsia-500/15' : 'border-white/10 bg-[#12121c]'
                        }`}
                      >
                        <div className="text-xs font-bold">{fp.name}</div>
                        <div className="text-[11px] text-zinc-400">{fp.latin} + {fp.devanagari} • {fp.vibe}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Market Font Explorer */}
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={fontSearch}
                      onChange={(e) => setFontSearch(e.target.value)}
                      placeholder="Search Latin & Devanagari Google Fonts..."
                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-[#12121c] border border-white/15 text-xs"
                    />
                    <input
                      value={customFontInput}
                      onChange={(e) => setCustomFontInput(e.target.value)}
                      placeholder="Load ANY Google Font..."
                      className="w-48 px-3 py-1.5 rounded-lg bg-[#12121c] border border-white/15 text-xs"
                    />
                    <button
                      onClick={() => {
                        if (customFontInput.trim()) {
                          loadGoogleFont(customFontInput.trim());
                          setLatinFont(customFontInput.trim());
                          setCustomFontInput('');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-semibold"
                    >
                      Load
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-2.5 rounded-xl bg-[#12121c] border border-white/10 max-h-44 overflow-y-auto space-y-1">
                      <div className="text-[10px] font-bold text-zinc-400 uppercase mb-1">English / Hinglish ({latinFont})</div>
                      {filteredLatin.map((f) => (
                        <button
                          key={f}
                          onClick={() => setLatinFont(f)}
                          className={`block w-full text-left px-2 py-1 rounded text-xs ${latinFont === f ? 'bg-fuchsia-500/25 text-white' : 'text-zinc-300 hover:bg-white/5'}`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#12121c] border border-white/10 max-h-44 overflow-y-auto space-y-1">
                      <div className="text-[10px] font-bold text-zinc-400 uppercase mb-1">Devanagari ({devanagariFont})</div>
                      {filteredDeva.map((f) => (
                        <button
                          key={f}
                          onClick={() => setDevanagariFont(f)}
                          className={`block w-full text-left px-2 py-1 rounded text-xs ${devanagariFont === f ? 'bg-amber-500/25 text-amber-200' : 'text-zinc-300 hover:bg-white/5'}`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: HYBRID LRCLIB SYNC */}
            {activeTab === 'lrclib' && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-gradient-to-r from-emerald-950/40 to-indigo-950/40 border border-emerald-500/25 text-xs text-zinc-300 leading-relaxed">
                  <b className="text-emerald-300">Hybrid Sync Pipeline (Fixed):</b> Attaching LRCLIB lyrics <b>no longer bypasses Whisper</b>.
                  Whisper supplies <b>real word-level timestamps</b> from your audio, LRCLIB anchors the <b>exact official spelling</b> via Gemini (generating real <b>EN + हिंदी</b> scripts for mixing & dual-stack), and RMS detection activates <b>Alaap holds</b> automatically.
                </div>

                <div className="flex gap-2">
                  <input
                    value={songQuery}
                    onChange={(e) => setSongQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearchLRCLIB()}
                    placeholder="Search song & artist (e.g., OK Jaanu A. R. Rahman)..."
                    className="flex-1 px-3 py-2 rounded-lg bg-[#12121c] border border-white/15 text-xs"
                  />
                  <button
                    onClick={handleSearchLRCLIB}
                    className="px-4 py-2 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Search className="w-3.5 h-3.5" /> Search
                  </button>
                </div>

                {attachedTrackName && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-emerald-200 truncate">
                      Anchored: <b>{attachedTrackName}</b> {syncedLrc ? '(Synced LRC windowing active)' : '(Plain lyrics active)'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {lines.length > 0 && (
                        <button
                          onClick={handleRealignExistingLines}
                          disabled={isProcessing}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold flex items-center gap-1"
                        >
                          <RefreshCw className={`w-3 h-3 ${isProcessing ? 'animate-spin' : ''}`} />
                          Re-Align Captions
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setSyncedLrc('');
                          setReferenceLyrics('');
                          setAttachedTrackName('');
                          setStatusLog('Cleared attached LRCLIB reference lyrics.');
                        }}
                        className="text-zinc-400 hover:text-white text-[11px]"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}

                {lrclibResults.length > 0 && (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {lrclibResults.map((r) => (
                      <div key={r.id} className="p-2.5 rounded-xl bg-[#12121c] border border-white/10 flex items-center justify-between gap-2">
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
                            setReferenceLyrics(r.plainLyrics || stripLrcTimestamps(r.syncedLyrics || ''));
                            setSyncedLrc(r.syncedLyrics || '');
                            setAttachedTrackName(`${r.trackName}${r.artistName ? ` — ${r.artistName}` : ''}`);
                            setContentType('song');
                            setStatusLog(
                              uploadedFile
                                ? `Attached "${r.trackName}" as lyric anchor — click "Sync Song + LRCLIB" (or "Re-Align Captions").`
                                : `Attached "${r.trackName}" — upload the audio file and click "Sync Song + LRCLIB".`
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold shrink-0"
                        >
                          Attach Reference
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
                  placeholder="Paste official song lyrics (plain text or [mm:ss.xx] LRC) to anchor Whisper spelling & Gemini dual-script..."
                  className="w-full p-3 rounded-xl bg-[#12121c] border border-white/15 text-xs font-mono"
                />

                <label className="flex items-center gap-2 text-[11px] text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={forceRawLrc}
                    onChange={(e) => setForceRawLrc(e.target.checked)}
                    className="accent-fuchsia-500"
                  />
                  Use raw LRC line timestamps instead of Whisper (less accurate word timing; leaves dual-script + Alaap active)
                </label>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible Edit Captions Drawer (with Inline Word Edit + Line Timing Nudge) */}
      {showEditDrawer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-2xl bg-[#0e0e17] border-l border-white/15 h-full flex flex-col">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold">Edit Captions, Scripts & Alaap Sustains</h2>
                <p className="text-[11px] text-zinc-400">Click a timestamp to jump • Flip EN↔हिंदी • Toggle ~ for Alaap</p>
              </div>
              <button onClick={() => setShowEditDrawer(false)} className="p-1.5 rounded hover:bg-white/10"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-3 border-b border-white/10 bg-[#0a0a12]">
              <div className="text-[10px] text-zinc-400 mb-1">Vocal Waveform (click anywhere to seek)</div>
              <div onClick={handleScrubWaveform} className="h-12 flex items-end gap-[2px] cursor-pointer">
                {waveform.map((v, i) => {
                  const activeBar = i / waveform.length <= currentTime / (duration || 1);
                  return (
                    <div key={i} style={{ height: `${Math.max(12, v * 100)}%` }} className={`flex-1 rounded-t ${activeBar ? 'bg-fuchsia-500' : 'bg-zinc-700'}`} />
                  );
                })}
              </div>
            </div>

            <div className="p-3 border-b border-white/10 flex gap-2 bg-[#11111c]">
              <input value={findText} onChange={(e) => setFindText(e.target.value)} placeholder="Find word..." className="flex-1 px-2.5 py-1.5 rounded bg-[#0a0a12] border border-white/10 text-xs" />
              <input value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder="Replace with..." className="flex-1 px-2.5 py-1.5 rounded bg-[#0a0a12] border border-white/10 text-xs" />
              <button onClick={runFindReplace} className="px-3 py-1.5 rounded bg-indigo-600 text-xs font-semibold flex items-center gap-1"><Replace className="w-3.5 h-3.5" /> Replace</button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {lines.map((line, lIdx) => {
                const isEditing = editingLineId === line.id;
                return (
                  <div key={line.id} className="p-3 rounded-xl bg-[#151523] border border-white/10 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-400">
                      <button
                        onClick={() => seekTo(line.start)}
                        className="hover:text-fuchsia-300 transition"
                        title="Jump preview to this line"
                      >
                        Line {lIdx + 1} • {line.start.toFixed(2)}s → {(line.display_end || line.end).toFixed(2)}s
                      </button>
                      <div className="flex items-center gap-1.5 font-sans">
                        {line.has_alaap && <span className="text-amber-300 font-bold text-[10px]">✨ Alaap</span>}
                        <button onClick={() => nudgeLineTiming(lIdx, -0.1)} className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 font-mono text-[10px]">-0.1s</button>
                        <button onClick={() => nudgeLineTiming(lIdx, 0.1)} className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 font-mono text-[10px]">+0.1s</button>
                        <button
                          onClick={() => setEditingLineId(isEditing ? null : line.id)}
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${isEditing ? 'bg-fuchsia-600 text-white' : 'bg-white/10 text-zinc-300'}`}
                        >
                          {isEditing ? 'Done' : 'Edit Text'}
                        </button>
                        <button onClick={() => setLines((prev) => prev.filter((_, i) => i !== lIdx))} className="text-red-400 hover:text-red-300"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-1.5">
                        <p className="text-[10px] text-zinc-500">
                          Tap any Hindi field below to open the floating Devanagari keyboard with live word suggestions.
                        </p>
                        {line.words.map((w, wIdx) => (
                          <div key={w.id} className="grid grid-cols-12 gap-1.5 items-center text-xs">
                            <input
                              value={w.en}
                              onChange={(e) => updateWordField(lIdx, wIdx, 'en', e.target.value)}
                              placeholder="Roman / EN"
                              className="col-span-5 px-2 py-1 rounded bg-[#0a0a12] border border-white/15"
                            />
                            <input
                              value={w.hi}
                              onFocus={(e) => {
                                activeHindiInputRef.current = e.target;
                                setActiveHindiEdit({ lIdx, wIdx });
                              }}
                              onClick={(e) => {
                                activeHindiInputRef.current = e.target;
                                setActiveHindiEdit({ lIdx, wIdx });
                              }}
                              onChange={(e) => updateWordField(lIdx, wIdx, 'hi', e.target.value)}
                              placeholder="हिंदी"
                              lang="hi-IN"
                              inputMode="text"
                              autoComplete="off"
                              autoCorrect="on"
                              spellCheck="true"
                              enterKeyHint="done"
                              className="col-span-5 px-2 py-1 rounded bg-[#0a0a12] border border-white/15"
                            />
                            <button
                              onClick={() => toggleWordAlaap(lIdx, wIdx)}
                              title="Toggle Alaap hold"
                              className={`col-span-2 py-1 rounded text-[10px] font-bold ${w.is_alaap ? 'bg-amber-500/30 text-amber-200' : 'bg-white/5 text-zinc-400'}`}
                            >
                              ~ {w.is_alaap ? 'On' : 'Off'}
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {line.words.map((w, wIdx) => (
                          <div key={w.id} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0d0d16] border border-white/10 text-xs">
                            <button
                              onClick={() => flipWordScript(lIdx, wIdx)}
                              title={`Flip EN (${w.en}) ↔ हिंदी (${w.hi})`}
                            >
                              {getWordDisplayText(w, scriptMode, wIdx, lIdx)}
                            </button>
                            <button
                              onClick={() => toggleWordAlaap(lIdx, wIdx)}
                              title="Toggle Strict Alaap Stretch (...)"
                              className={`text-[10px] px-1 rounded ${w.is_alaap ? 'bg-amber-500/30 text-amber-200 font-bold' : 'bg-white/5 text-zinc-500'}`}
                            >
                              ~
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Pro Export Modal */}
      {showExportModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowExportModal(false)}
        >
          <div
            className="w-full max-w-md max-h-[calc(100vh-2rem)] overflow-y-auto overscroll-contain rounded-2xl bg-[#11111c] border border-white/15 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between bg-[#11111c]/95 py-2 backdrop-blur">
              <h2 className="text-sm font-bold">Pro Export Studio</h2>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="rounded-lg border border-white/15 bg-[#19192a] p-2 text-zinc-300 hover:border-fuchsia-400 hover:text-white"
                aria-label="Close export panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <label className="block rounded-xl bg-[#19192a] border border-white/10 p-3">
                <span className="block mb-2 text-zinc-300">Output aspect ratio</span>
                <select
                  value={aspectMode}
                  onChange={(e) => setAspectMode(e.target.value)}
                  className="w-full rounded-lg bg-[#11111c] border border-white/15 px-3 py-2 text-zinc-100"
                >
                  {ASPECT_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id}>{option.label}</option>
                  ))}
                </select>
                <span className="block mt-2 text-[10px] text-zinc-500">
                  {exportDimensions.width}×{exportDimensions.height} · {aspectMode === 'original' ? 'Preserves source ratio' : 'Crops to selected ratio'}
                </span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="rounded-xl bg-[#19192a] border border-white/10 p-3">
                  <span className="block mb-2 text-zinc-300">Quality</span>
                  <select
                    value={qualityMode}
                    onChange={(e) => setQualityMode(e.target.value)}
                    className="w-full rounded-lg bg-[#11111c] border border-white/15 px-3 py-2 text-zinc-100"
                  >
                    {QUALITY_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <label className="rounded-xl bg-[#19192a] border border-white/10 p-3">
                  <span className="block mb-2 text-zinc-300">Frame rate</span>
                  <select
                    value={frameRate}
                    onChange={(e) => setFrameRate(Number(e.target.value))}
                    className="w-full rounded-lg bg-[#11111c] border border-white/15 px-3 py-2 text-zinc-100"
                  >
                    {FRAME_RATES.map((fps) => (
                      <option key={fps} value={fps}>{fps} FPS</option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="text-[10px] text-zinc-500">
                4K and 60 FPS require a capable mobile/desktop browser. The source video cannot add detail that was not present in the original.
              </p>
              <label className="block rounded-xl bg-[#19192a] border border-white/10 p-3">
                <span className="block mb-2 text-zinc-300">Export background</span>
                <select
                  value={exportBackgroundMode}
                  onChange={(e) => setExportBackgroundMode(e.target.value)}
                  className="w-full rounded-lg bg-[#11111c] border border-white/15 px-3 py-2 text-zinc-100"
                >
                  <option value="with_background">With preview background / source video</option>
                  <option value="captions_only">Captions only — backgroundless</option>
                </select>
              </label>
              <button onClick={() => handleExportVideo('mp4')} disabled={exportProgress !== null} className="w-full p-3 rounded-xl bg-gradient-to-r from-pink-600 to-orange-500 font-bold flex items-center justify-between">
                <span className="flex items-center gap-2"><Film className="w-4 h-4" /> Export Captioned Video (.MP4)</span>
                <span>{exportProgress !== null ? `${exportProgress}%` : 'Mobile / Social'}</span>
              </button>
              <p className="-mt-1 text-[10px] text-zinc-500">MP4: best for Instagram, TikTok, YouTube, WhatsApp, and mobile editors. Current Safari/Chrome is required for browser recording.</p>
              <button onClick={() => handleExportVideo('webm')} disabled={exportProgress !== null} className="w-full p-3 rounded-xl bg-gradient-to-r from-fuchsia-600 to-indigo-600 font-bold flex items-center justify-between">
                <span className="flex items-center gap-2"><Film className="w-4 h-4" /> Export Captioned Video (.WebM)</span>
                <span>{exportProgress !== null ? `${exportProgress}%` : `${exportDimensions.width}×${exportDimensions.height}`}</span>
              </button>
              <p className="-mt-1 text-[10px] text-zinc-500">WebM: best for Chrome/Firefox and transparent backgroundless exports.</p>
              <button
                onClick={handleShareToInstagram}
                disabled={exportProgress !== null}
                className="w-full p-3 rounded-xl bg-gradient-to-r from-pink-600 via-fuchsia-600 to-orange-500 font-bold flex items-center justify-between disabled:opacity-50"
              >
                <span className="flex items-center gap-2"><Share2 className="w-4 h-4" /> Share to Instagram / Edits</span>
                <span>{exportProgress !== null ? `${exportProgress}%` : 'Mobile'}</span>
              </button>
              <button onClick={() => downloadTextFile('lipisync.srt', exportSRT(lines, scriptMode))} className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 hover:border-fuchsia-500/50 flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-300" /> Download Subtitles (.SRT — Premiere / CapCut / Filmora Desktop; not mobile)
              </button>
              <button onClick={() => downloadTextFile('lipisync.vtt', exportVTT(lines, scriptMode))} className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 hover:border-fuchsia-500/50 flex items-center gap-2">
                <FileText className="w-4 h-4 text-sky-300" /> Download Web Subtitles (.VTT — browsers / YouTube / Vimeo)
              </button>
              <button
                onClick={() => downloadTextFile('lipisync-project.json', exportProjectJSON({ lines, scriptMode, revealMode, wordTransition, motionEffect, sizingStyle, alaapVisualEffect, latinFont, devanagariFont }), 'application/json')}
                className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 hover:border-fuchsia-500/50 flex items-center gap-2"
              >
                <FileJson className="w-4 h-4 text-emerald-300" /> Save Full LipiSync Project (.JSON)
              </button>
              <label className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 hover:border-emerald-500/50 flex items-center gap-2 cursor-pointer">
                <FolderOpen className="w-4 h-4 text-teal-300" /> Import Saved Project (.JSON)
                <input ref={importProjectRef} type="file" accept=".json,application/json" className="hidden" onChange={handleImportProject} />
              </label>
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
              <h2 className="text-sm font-bold">Model Selection Panel</h2>
              <button onClick={() => setShowEngineModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setModelSettingsTab('asr')}
                className={`p-2 rounded-lg border text-xs font-bold ${modelSettingsTab === 'asr' ? 'border-fuchsia-500 bg-fuchsia-500/20 text-fuchsia-100' : 'border-white/10 bg-[#0a0a12] text-zinc-400'}`}
              >
                ASR / Transcription
              </button>
              <button
                onClick={() => setModelSettingsTab('translit')}
                className={`p-2 rounded-lg border text-xs font-bold ${modelSettingsTab === 'translit' ? 'border-fuchsia-500 bg-fuchsia-500/20 text-fuchsia-100' : 'border-white/10 bg-[#0a0a12] text-zinc-400'}`}
              >
                Transliteration
              </button>
            </div>
            <div className="space-y-3 text-xs">
              {modelSettingsTab === 'asr' ? (
                <>
                  <div>
                    <label className="text-zinc-400 block mb-1">Active Speech Recognition Engine</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => setAsrEngine('python_engine')}
                        className={`p-2 rounded-lg border font-semibold ${asrEngine === 'python_engine' ? 'border-fuchsia-500 bg-fuchsia-500/20' : 'border-white/10 bg-[#0a0a12]'}`}
                      >
                        Python GPU Engine
                      </button>
                      <button
                        onClick={() => setAsrEngine('groq_whisper')}
                        className={`p-2 rounded-lg border font-semibold ${asrEngine === 'groq_whisper' ? 'border-fuchsia-500 bg-fuchsia-500/20' : 'border-white/10 bg-[#0a0a12]'}`}
                      >
                        Groq Whisper + fallback ASR
                      </button>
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
                        <label className="text-zinc-400 block mb-1">Groq Whisper Model</label>
                        <select value={groqModel} onChange={(e) => setGroqModel(e.target.value)} className="w-full px-2 py-2 rounded-lg bg-[#0a0a12] border border-white/15">
                          <option value="whisper-large-v3">whisper-large-v3 (Best accuracy)</option>
                          <option value="whisper-large-v3-turbo">whisper-large-v3-turbo (Fastest)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-zinc-400 block mb-1">Optional Groq API Key (blank uses Vercel env)</label>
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
                      <p className="text-[10px] text-zinc-500">
                        If Groq fails, the server can fall back to Cloudflare Whisper or Deepgram when those keys are configured.
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-zinc-400 block mb-1">Audio Mode</label>
                      <select value={contentType} onChange={(e) => setContentType(e.target.value)} className="w-full px-2 py-2 rounded-lg bg-[#0a0a12] border border-white/15">
                        <option value="song">Song (Whisper + LRCLIB + Alaap)</option>
                        <option value="voiceover">Voiceover (Direct Speech)</option>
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
                </>
              ) : (
                (() => {
                  const detectedProvider = detectLlmProviderFromKey(geminiKey);
                  const needsManualUrl = detectedProvider === 'ambiguous' || Boolean(String(llmProviderUrl || '').trim());
                  const searchNeedle = String(modelSearchQuery || '').trim().toLowerCase();
                  const baseCatalog =
                    detectedProvider && detectedProvider !== 'ambiguous'
                      ? LLM_MODEL_CATALOG.filter((m) => m.provider === detectedProvider)
                      : LLM_MODEL_CATALOG;
                  const filteredModels = (baseCatalog.length ? baseCatalog : LLM_MODEL_CATALOG).filter(
                    (m) =>
                      !searchNeedle ||
                      m.id.toLowerCase().includes(searchNeedle) ||
                      m.label.toLowerCase().includes(searchNeedle)
                  );
                  const exactMatch = filteredModels.some((m) => m.id.toLowerCase() === searchNeedle);

                  return (
                    <>
                      <div>
                        <label className="text-zinc-400 block mb-1">Transliteration Mode</label>
                        <select
                          value={translitMode}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTranslitMode(val);
                            try { localStorage.setItem(TRANSLIT_MODE_STORAGE, val); } catch {}
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-[#0a0a12] border border-white/15 text-xs font-semibold"
                        >
                          <option value="hybrid">IndicXlit + LLM</option>
                          <option value="indicxlit">IndicXlit</option>
                          <option value="llm">LLM</option>
                        </select>
                      </div>

                      {translitMode !== 'indicxlit' && (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-zinc-400">API Key (optional)</label>
                                {detectedProvider && detectedProvider !== 'ambiguous' ? (
                                  <span className="text-[10px] text-emerald-300 font-semibold">
                                    {LLM_PROVIDER_LABELS[detectedProvider]}
                                  </span>
                                ) : detectedProvider === 'ambiguous' ? (
                                  <span className="text-[10px] text-amber-300 font-semibold">
                                    Set Provider URL
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-zinc-500">
                                    Auto failover
                                  </span>
                                )}
                              </div>
                              <input
                                type="password"
                                value={geminiKey}
                                onChange={(e) => {
                                  setGeminiKey(e.target.value);
                                  try { localStorage.setItem(GEMINI_KEY_STORAGE, e.target.value); } catch {}
                                }}
                                placeholder="Blank = Vercel / .env failover"
                                className="w-full px-3 py-2 rounded-lg bg-[#0a0a12] border border-white/15 text-[11px]"
                              />
                            </div>

                            <div className="relative">
                              <label className="text-zinc-400 block mb-1">Model (search or custom)</label>
                              <input
                                value={modelDropdownOpen ? modelSearchQuery : (geminiModel || '')}
                                onFocus={() => {
                                  setModelSearchQuery('');
                                  setModelDropdownOpen(true);
                                }}
                                onBlur={() => {
                                  setTimeout(() => setModelDropdownOpen(false), 160);
                                }}
                                onChange={(e) => {
                                  setModelSearchQuery(e.target.value);
                                  setModelDropdownOpen(true);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && String(modelSearchQuery || '').trim()) {
                                    e.preventDefault();
                                    const custom = modelSearchQuery.trim();
                                    setGeminiModel(custom);
                                    try { localStorage.setItem(GEMINI_MODEL_STORAGE, custom); } catch {}
                                    setModelDropdownOpen(false);
                                  }
                                }}
                                placeholder="Search or type model ID..."
                                className="w-full px-3 py-2 rounded-lg bg-[#0a0a12] border border-white/15 font-mono text-[11px]"
                              />
                              {modelDropdownOpen && (
                                <div className="absolute z-50 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg bg-[#121220] border border-white/15 shadow-xl">
                                  {filteredModels.map((m) => (
                                    <button
                                      key={`${m.provider}:${m.id}`}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        setGeminiModel(m.id);
                                        try { localStorage.setItem(GEMINI_MODEL_STORAGE, m.id); } catch {}
                                        setModelDropdownOpen(false);
                                      }}
                                      className={`w-full text-left px-3 py-1.5 text-[11px] hover:bg-fuchsia-500/20 flex flex-col ${
                                        geminiModel === m.id ? 'bg-fuchsia-500/15 text-fuchsia-200' : 'text-zinc-200'
                                      }`}
                                    >
                                      <span className="font-mono truncate">{m.id}</span>
                                      <span className="text-[10px] text-zinc-400 truncate">{m.label}</span>
                                    </button>
                                  ))}
                                  {searchNeedle && !exactMatch && (
                                    <button
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        const custom = modelSearchQuery.trim();
                                        setGeminiModel(custom);
                                        try { localStorage.setItem(GEMINI_MODEL_STORAGE, custom); } catch {}
                                        setModelDropdownOpen(false);
                                      }}
                                      className="w-full text-left px-3 py-2 text-[11px] text-emerald-300 border-t border-white/10 hover:bg-emerald-500/15 font-mono"
                                    >
                                      Use custom model: "{modelSearchQuery.trim()}"
                                    </button>
                                  )}
                                  {!filteredModels.length && !searchNeedle && (
                                    <div className="px-3 py-2 text-[11px] text-zinc-500">No models found</div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          {needsManualUrl && (() => {
                            const presetUrls = AMBIGUOUS_PROVIDER_PRESETS.filter(([u]) => u !== '__custom__').map(([u]) => u);
                            const selectVal = !llmProviderUrl
                              ? ''
                              : presetUrls.includes(llmProviderUrl)
                                ? llmProviderUrl
                                : '__custom__';
                            return (
                              <div className="space-y-2">
                                <div>
                                  <label className="text-zinc-400 block mb-1">
                                    Provider URL {detectedProvider === 'ambiguous' ? '(select for sk-... keys)' : '(optional override)'}
                                  </label>
                                  <select
                                    value={selectVal}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      const nextUrl = val === '__custom__' ? (presetUrls.includes(llmProviderUrl) ? '' : llmProviderUrl) : val;
                                      setLlmProviderUrl(nextUrl);
                                      try { localStorage.setItem(LLM_PROVIDER_URL_STORAGE, nextUrl); } catch {}
                                    }}
                                    className="w-full px-3 py-2 rounded-lg bg-[#0a0a12] border border-white/15 text-[11px]"
                                  >
                                    <option value="">Choose provider endpoint...</option>
                                    {AMBIGUOUS_PROVIDER_PRESETS.map(([url, label]) => (
                                      <option key={url} value={url}>{label}</option>
                                    ))}
                                  </select>
                                </div>
                                {selectVal === '__custom__' && (() => {
                                  const resolved = resolveProviderUrlInput(llmProviderUrl);
                                  const isRawUrl = /^https?:\/\//i.test(String(llmProviderUrl || '').trim());
                                  return (
                                    <div className="space-y-1">
                                      <input
                                        value={llmProviderUrl}
                                        onChange={(e) => {
                                          const rawVal = e.target.value;
                                          setLlmProviderUrl(rawVal);
                                          const autoUrl = resolveProviderUrlInput(rawVal);
                                          try { localStorage.setItem(LLM_PROVIDER_URL_STORAGE, autoUrl || rawVal); } catch {}
                                        }}
                                        onBlur={() => {
                                          const autoUrl = resolveProviderUrlInput(llmProviderUrl);
                                          if (autoUrl && autoUrl !== llmProviderUrl) {
                                            setLlmProviderUrl(autoUrl);
                                            try { localStorage.setItem(LLM_PROVIDER_URL_STORAGE, autoUrl); } catch {}
                                          }
                                        }}
                                        placeholder="Type provider name (e.g. cerebras, sambanova, deepinfra) or URL"
                                        className="w-full px-3 py-2 rounded-lg bg-[#0a0a12] border border-white/15 font-mono text-[11px]"
                                      />
                                      {llmProviderUrl && !isRawUrl && resolved && (
                                        <p className="text-[10px] text-emerald-300 font-mono truncate">→ {resolved}</p>
                                      )}
                                      {llmProviderUrl && !isRawUrl && !resolved && (
                                        <p className="text-[10px] text-amber-300">Unknown provider name — paste full https://... URL</p>
                                      )}
                                    </div>
                                  );
                                })()}
                              </div>
                            );
                          })()}

                          <p className="text-[10px] text-zinc-500">
                            Leave API Key blank to use automatic failover: Gemini → Groq → Inferway → OpenRouter → DeepSeek → OpenAI.
                          </p>
                        </>
                      )}

                      {translitMode !== 'llm' && (
                        <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-emerald-100">
                          IndicXlit is a separate CTranslate2 model hosted on Modal. It is used only when selected here.
                        </div>
                      )}
                    </>
                  );
                })()
              )}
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

      <FloatingDevanagariKeyboard
        open={Boolean(activeHindiEdit && lines[activeHindiEdit.lIdx]?.words?.[activeHindiEdit.wIdx])}
        value={
          activeHindiEdit
            ? lines[activeHindiEdit.lIdx]?.words?.[activeHindiEdit.wIdx]?.hi || ''
            : ''
        }
        wordLabel={
          activeHindiEdit
            ? lines[activeHindiEdit.lIdx]?.words?.[activeHindiEdit.wIdx]?.en || ''
            : ''
        }
        onInsert={(ch) => {
          if (!activeHindiEdit) return;
          const { lIdx, wIdx } = activeHindiEdit;
          const cur = lines[lIdx]?.words?.[wIdx]?.hi || '';
          const el = activeHindiInputRef.current;
          const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : cur.length;
          const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : cur.length;
          const next = `${cur.slice(0, start)}${ch}${cur.slice(end)}`;
          updateWordField(lIdx, wIdx, 'hi', next);
          requestAnimationFrame(() => {
            if (el) {
              const p = start + ch.length;
              el.focus();
              try { el.setSelectionRange(p, p); } catch {}
            }
          });
        }}
        onReplace={(nextText) => {
          if (!activeHindiEdit) return;
          const { lIdx, wIdx } = activeHindiEdit;
          updateWordField(lIdx, wIdx, 'hi', nextText);
          requestAnimationFrame(() => {
            const el = activeHindiInputRef.current;
            if (el) {
              el.focus();
              try { el.setSelectionRange(nextText.length, nextText.length); } catch {}
            }
          });
        }}
        onBackspace={() => {
          if (!activeHindiEdit) return;
          const { lIdx, wIdx } = activeHindiEdit;
          const cur = lines[lIdx]?.words?.[wIdx]?.hi || '';
          const el = activeHindiInputRef.current;
          const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : cur.length;
          const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : cur.length;
          const delStart = start === end ? Math.max(0, start - 1) : start;
          const next = `${cur.slice(0, delStart)}${cur.slice(end)}`;
          updateWordField(lIdx, wIdx, 'hi', next);
          requestAnimationFrame(() => {
            if (el) {
              el.focus();
              try { el.setSelectionRange(delStart, delStart); } catch {}
            }
          });
        }}
        onClose={() => setActiveHindiEdit(null)}
      />
    </div>
  );
}