import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles, Upload, Play, Pause, Download, Wand2,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, ShieldCheck, Search, Edit3, X,
  Cpu, Flame, Trash2, Save, Replace, Film, FileJson, FileText, Copy, Check,
  Music, Mic, AlertTriangle, RefreshCw, FolderOpen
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
const GEMINI_KEY_STORAGE = 'lipisync_gemini_api_key';
const GEMINI_MODEL_STORAGE = 'lipisync_gemini_model';
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

const DEVA_RX = /[\u0900-\u097F]/;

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
          return { ...w, en: roman, hi: src, script: wIdx % 2 === 0 ? 'en' : 'hi' };
        }
      }
      return w;
    }),
  }));
  return { lines: next, changed };
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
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
  if (key.includes('smart') || (key.includes('mix') && !key.includes('random'))) return 'Hero & emotional words in हिंदी, setup words in English';
  if (key.includes('random')) return 'Editorial blend of Roman Hinglish & Devanagari';
  if (key.includes('alternate') && key.includes('line')) return 'Alternates full lines between EN and हिंदी';
  if (key.includes('alternate')) return 'Alternates EN and हिंदी word by word';
  if (key.includes('alaap')) return 'Setup lyrics in Hinglish, held Alaap notes in हिंदी';
  if (key.includes('deva') || (key.includes('हिंदी') && !key.includes('en'))) return '100% crisp Hindi Devanagari script';
  return '100% natural Romanized Hinglish / English';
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

function getLyricsWindowForTime(syncedLrc, plainLyrics, startSec, endSec, totalDur, maxChars = 650, padSec = 10) {
  if (syncedLrc && syncedLrc.trim()) {
    const entries = parseLrcEntries(syncedLrc);
    if (entries.length) {
      const sliced = entries.filter((e) => e.start >= startSec - padSec && e.start <= endSec + padSec);
      return (sliced.length ? sliced : entries).map((e) => e.text).join('\n').slice(0, maxChars);
    }
  }
  const cleanPlain = stripLrcTimestamps(plainLyrics);
  if (!cleanPlain) return '';
  if (cleanPlain.length <= maxChars || !totalDur) return cleanPlain.slice(0, maxChars);
  const lines = cleanPlain.split('\n').filter(Boolean);
  const i0 = Math.max(0, Math.floor(((startSec - padSec) / totalDur) * lines.length));
  const i1 = Math.min(lines.length, Math.ceil(((endSec + padSec) / totalDur) * lines.length) + 1);
  return lines.slice(i0, i1).join('\n').slice(0, maxChars);
}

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
  const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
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
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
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
      const hpf = offline.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = isSong ? 130 : 85;
      if (isSong) {
        const presence = offline.createBiquadFilter();
        presence.type = 'peaking';
        presence.frequency.value = 2400;
        presence.Q.value = 1.1;
        presence.gain.value = 4.5;
        const lpf = offline.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = 7000;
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
        mono16k[i] = rawMono[i0] * (1 - (pos - i0)) + rawMono[i1] * (pos - i0);
      }
    }

    let peak = 0;
    for (let i = 0; i < mono16k.length; i++) {
      const a = Math.abs(mono16k[i]);
      if (a > peak) peak = a;
    }
    if (peak > 0.005 && peak < 0.85) {
      const gain = Math.min(4.0, 0.92 / peak);
      for (let i = 0; i < mono16k.length; i++) mono16k[i] = Math.max(-1, Math.min(1, mono16k[i] * gain));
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
    return {
      mono16k,
      sampleRate: TARGET_RATE,
      duration,
      waveform: Array.from(rawBars, (v) => Number(Math.min(1, v / maxRms).toFixed(2))),
    };
  } finally {
    ctx.close().catch(() => {});
  }
}

function buildSmartChunks(mono16k, sampleRate = 16000, targetSec = 45) {
  const totalSec = mono16k.length / sampleRate;
  if (totalSec <= targetSec + 8) return [{ startSec: 0, endSec: totalSec, samples: mono16k }];
  const chunks = [];
  let startSample = 0;
  const win = Math.floor(0.2 * sampleRate);
  while (startSample < mono16k.length) {
    const idealEnd = startSample + targetSec * sampleRate;
    if (idealEnd >= mono16k.length - 5 * sampleRate) {
      chunks.push({ startSec: startSample / sampleRate, endSec: totalSec, samples: mono16k.subarray(startSample) });
      break;
    }
    const searchFrom = Math.max(startSample + 2 * sampleRate, idealEnd - 6 * sampleRate);
    const searchTo = Math.min(mono16k.length - win, idealEnd + 6 * sampleRate);
    let bestCut = idealEnd;
    let lowestSq = Infinity;
    for (let i = searchFrom; i < searchTo; i += Math.floor(0.05 * sampleRate)) {
      let sq = 0;
      for (let j = 0; j < win; j++) sq += mono16k[i + j] * mono16k[i + j];
      if (sq < lowestSq) { lowestSq = sq; bestCut = i + Math.floor(win / 2); }
    }
    chunks.push({ startSec: startSample / sampleRate, endSec: bestCut / sampleRate, samples: mono16k.subarray(startSample, bestCut) });
    startSample = bestCut;
  }
  return chunks;
}

const HALLUCINATION_RX = /^(thank you for watching|thanks for watching|subtitles by|subscribe|amara\.org|mbc|www\.|\.com|\.+)$/i;

function groupWhisperWordsToLines(rawWords, rawSegments) {
  if (!rawWords.length) return [];
  const cleanWords = [];
  for (const w of rawWords) {
    const txt = String(w.word || '').trim();
    if (!txt || HALLUCINATION_RX.test(txt)) continue;
    cleanWords.push({
      word: txt,
      start: Number((Math.max(0, Number(w.start) || 0)).toFixed(2)),
      end: Number((Math.max((Number(w.start) || 0) + 0.07, Number(w.end) || (Number(w.start) || 0) + 0.25)).toFixed(2)),
    });
  }
  const segEnds = Array.isArray(rawSegments) ? rawSegments.map((s) => Number(s.end)).filter(Number.isFinite) : [];
  const buckets = [];
  let current = [];
  let segIdx = 0;

  for (let i = 0; i < cleanWords.length; i++) {
    const w = cleanWords[i];
    const prev = current[current.length - 1];
    while (segIdx < segEnds.length && prev && prev.end > segEnds[segIdx] + 0.08) segIdx++;
    const crossed = segIdx < segEnds.length && prev && prev.end <= segEnds[segIdx] + 0.08 && w.start >= segEnds[segIdx] - 0.08;
    const gap = prev ? w.start - prev.end : 0;
    const hitPunct = prev && /[.!?।]$/.test(prev.word);
    const curChars = current.reduce((acc, cw) => acc + cw.word.length + 1, 0);
    if (current.length > 0 && (current.length >= 5 || curChars + w.word.length > 30 || gap > 0.55 || (crossed && current.length >= 2) || hitPunct)) {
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
    const displayEnd = gap > 0 && gap <= 0.9 ? nextStart - 0.03 : Math.min(end + 0.35, nextStart - 0.03);
    return {
      id: `asr_line_${lIdx}`,
      start,
      end,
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
      const cleanEn = String(w.en || '').replace(/\.+$/, '');
      const cleanHi = String(w.hi || '').replace(/\.+$/, '');
      const nextWordStart = wIdx < line.words.length - 1 ? line.words[wIdx + 1].start : nextLineStart;
      const maxExtend = Math.min(nextWordStart - 0.05, w.end + 3.4);
      if (maxExtend - w.end < 0.45) return { ...w, en: cleanEn, hi: cleanHi, is_alaap: false, alaap_duration: 0 };

      const ws = Math.max(0, Math.floor(w.start / 0.02));
      const we = Math.min(frameCount - 1, Math.floor(w.end / 0.02));
      let wordPeak = 0;
      for (let f = ws; f <= we; f++) if (rmsFrames[f] > wordPeak) wordPeak = rmsFrames[f];

      const threshold = Math.max(noiseFloor * 2.0, wordPeak * 0.26, 0.022);
      const maxFrame = Math.min(frameCount - 1, Math.floor(maxExtend / 0.02));
      let lastSustained = we;
      let dips = 0;
      for (let f = we + 1; f <= maxFrame; f++) {
        if (rmsFrames[f] >= threshold) { lastSustained = f; dips = 0; }
        else if (++dips > 3) break;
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

    return {
      ...line,
      words,
      end: Number(lineEnd.toFixed(2)),
      display_end: lineHasAlaap ? Number(Math.min(lineEnd + 0.28, Math.max(lineEnd, nextLineStart - 0.03)).toFixed(2)) : line.display_end,
      has_alaap: lineHasAlaap,
    };
  });

  return { lines: updated, alaapCount };
}

async function callGeminiProxy(payload, geminiKey, model = DEFAULT_GEMINI_MODEL) {
  const chosenModel = (model || DEFAULT_GEMINI_MODEL).trim();
  const headers = { 'Content-Type': 'application/json' };
  if (geminiKey?.trim()) headers['x-gemini-key'] = geminiKey.trim();

  let resp = null;
  try {
    resp = await fetch('/api/gemini', {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: chosenModel, payload }),
    });
  } catch {
    resp = null;
  }

  if (resp && resp.ok) {
    const data = await resp.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Empty Gemini response from /api/gemini');
    return text;
  }

  if ((!resp || resp.status === 404) && geminiKey?.trim()) {
    const direct = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(geminiKey.trim())}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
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

  throw new Error('Gemini proxy (/api/gemini) unavailable — add GEMINI_API_KEY in Vercel or Engine Settings.');
}

async function alignAndTransliterateWithGemini({
  lines, syncedLrc, plainLyrics, totalDuration, geminiKey, geminiModel, isSong, onProgress,
}) {
  if (!lines.length) return { lines, warning: null, alignedCount: 0 };
  const batches = [];
  let cur = [];
  let wordCount = 0;
  for (const line of lines) {
    if (cur.length > 0 && (cur.length >= 6 || wordCount + line.words.length > 42)) {
      batches.push(cur); cur = []; wordCount = 0;
    }
    cur.push(line); wordCount += line.words.length;
  }
  if (cur.length > 0) batches.push(cur);

  const mapping = new Map();
  let lastError = null;
  let alignedCount = 0;

  for (let b = 0; b < batches.length; b++) {
    const batchLines = batches[b];
    const batchWords = batchLines.flatMap((l) => l.words);
    if (!batchWords.length) continue;
    const officialSnippet = isSong
      ? getLyricsWindowForTime(syncedLrc, plainLyrics, batchLines[0].start, batchLines[batchLines.length - 1].end, totalDuration, 900, 12)
      : '';
    onProgress?.(`Gemini EN/हिंदी alignment (${b + 1}/${batches.length})...`);
    const compact = batchWords.map((w, idx) => ({ i: idx, w: w.raw || w.hi || w.en, t: Number(w.start.toFixed(1)) }));
    const instruction = officialSnippet
      ? `Align ASR words to OFFICIAL LYRICS while keeping exact count (${compact.length}).
OFFICIAL LYRICS: """${officialSnippet}"""
WORDS: ${JSON.stringify(compact)}
Return ONLY JSON array: [{"i":0,"en":"Roman","hi":"हिंदी","s":"en","scale":1.0}]`
      : `Convert words to Roman EN + Devanagari HI. Count: ${compact.length}.
WORDS: ${JSON.stringify(compact)}
Return ONLY JSON array: [{"i":0,"en":"Roman","hi":"हिंदी","s":"en","scale":1.0}]`;

    try {
      let rawText = await callGeminiProxy(
        { contents: [{ parts: [{ text: instruction }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.1 } },
        geminiKey, geminiModel
      );
      rawText = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      const parsed = JSON.parse(rawText);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const target = batchWords[item.i];
          if (target) { mapping.set(target.id, item); alignedCount++; }
        }
      }
    } catch (err) {
      lastError = err.message || 'Gemini call failed';
      if (/401|403|404|key|not found|quota/i.test(lastError)) break;
    }
  }

  let updatedLines = lines.map((l) => ({
    ...l,
    words: l.words.map((w) => {
      const hit = mapping.get(w.id);
      if (!hit) return w;
      const finalHi = String(hit.hi || '').trim() || w.hi || w.raw;
      const enRaw = String(hit.en || '').trim();
      const finalEn = enRaw && !DEVA_RX.test(enRaw) ? enRaw : romanizeDevanagariWord(finalHi || w.en);
      return {
        ...w,
        raw: w.raw || w.en,
        en: finalEn || w.en,
        hi: finalHi || w.hi,
        script: hit.s === 'hi' || hit.s === 'en' ? hit.s : w.script,
        scale: Number.isFinite(Number(hit.scale)) ? Math.max(0.85, Math.min(1.45, Number(hit.scale))) : (w.scale || 1),
      };
    }),
  }));

  let warning = null;
  if (lastError || mapping.size === 0) {
    const fb = applyRomanFallbackToLines(updatedLines);
    updatedLines = fb.lines;
    warning = lastError
      ? `Gemini skipped (${lastError}). Applied basic phonetic Roman fallback.`
      : 'Gemini returned no mappings. Applied basic phonetic Roman fallback.';
  }
  return { lines: updatedLines, warning, alignedCount };
}

async function generateVibeViaGeminiProxy(vibePrompt, sampleLyrics, geminiKey, geminiModel) {
  const pick = (arr) => arr.map((x) => x.id).join(', ');
  const prompt = `Choose a reel caption aesthetic for "${vibePrompt}"${sampleLyrics ? ` (lyrics: "${sampleLyrics}")` : ''}.
Return ONLY JSON with keys: moodTag, fontPairId [${pick(FONT_PAIRS)}], revealMode [${pick(REVEAL_MODES)}], wordTransition [${pick(WORD_TRANSITIONS)}], motionEffect [${pick(MOTION_EFFECTS)}], sizingStyle [${pick(SIZING_STYLES)}], alaapVisualEffect [${pick(ALAAP_VISUAL_EFFECTS)}], primaryColor, accentColor.`;
  let raw = await callGeminiProxy(
    { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } },
    geminiKey, geminiModel
  );
  raw = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const style = JSON.parse(raw);
  const valid = (arr, id) => arr.some((x) => x.id === id);
  return {
    moodTag: style.moodTag,
    fontPairId: valid(FONT_PAIRS, style.fontPairId) ? style.fontPairId : undefined,
    revealMode: valid(REVEAL_MODES, style.revealMode) ? style.revealMode : undefined,
    wordTransition: valid(WORD_TRANSITIONS, style.wordTransition) ? style.wordTransition : undefined,
    motionEffect: valid(MOTION_EFFECTS, style.motionEffect) ? style.motionEffect : undefined,
    sizingStyle: valid(SIZING_STYLES, style.sizingStyle) ? style.sizingStyle : undefined,
    alaapVisualEffect: valid(ALAAP_VISUAL_EFFECTS, style.alaapVisualEffect) ? style.alaapVisualEffect : undefined,
    primaryColor: /^#[0-9a-f]{6}$/i.test(style.primaryColor || '') ? style.primaryColor : undefined,
    accentColor: /^#[0-9a-f]{6}$/i.test(style.accentColor || '') ? style.accentColor : undefined,
  };
}

async function transcribeWithGroqHybrid({
  file, groqKey, geminiKey, geminiModel, groqModel, languageHint,
  contentType, syncedLrc, referenceLyrics, onProgress,
}) {
  const isSong = contentType === 'song';
  onProgress?.(isSong ? 'Decoding song & isolating vocals...' : 'Decoding voiceover audio...');
  const decoded = await decodeAudioToMono16k(file, isSong);
  const chunks = buildSmartChunks(decoded.mono16k, decoded.sampleRate, 45);
  const isoLang = mapLanguageToIso(languageHint);
  const allWords = [];
  const allSegments = [];
  let prevChunkTail = '';

  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    onProgress?.(`Transcribing part ${i + 1}/${chunks.length} with Groq ${groqModel}...`);
    const promptBias = isSong && (syncedLrc?.trim() || referenceLyrics?.trim())
      ? getLyricsWindowForTime(syncedLrc, referenceLyrics, ch.startSec, ch.endSec, decoded.duration, 650, 10)
      : prevChunkTail.slice(-220);
    const wavBuffer = encodeMono16kWav(ch.samples, decoded.sampleRate);
    const headers = { 'Content-Type': 'application/json' };
    if (groqKey?.trim()) headers['x-groq-key'] = groqKey.trim();

    let data = null;
    let proxyResp = null;
    try {
      proxyResp = await fetch('/api/transcribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({ audioBase64: arrayBufferToBase64(wavBuffer), model: groqModel, language: isoLang, prompt: promptBias }),
      });
    } catch {
      proxyResp = null;
    }

    if (proxyResp && proxyResp.ok) {
      data = await proxyResp.json();
    } else if ((!proxyResp || proxyResp.status === 404) && groqKey?.trim()) {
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
      if (!directResp.ok) throw new Error(`Groq HTTP ${directResp.status}`);
      data = await directResp.json();
    } else {
      throw new Error('Transcription proxy /api/transcribe unavailable — set GROQ_API_KEY in Vercel or Engine Settings.');
    }

    if (Array.isArray(data?.words)) {
      const chunkText = [];
      for (const w of data.words) {
        chunkText.push(String(w.word || '').trim());
        allWords.push({ word: w.word, start: ch.startSec + (Number(w.start) || 0), end: ch.startSec + (Number(w.end) || 0) });
      }
      prevChunkTail = chunkText.join(' ');
    }
    if (Array.isArray(data?.segments)) {
      for (const s of data.segments) allSegments.push({ start: ch.startSec + (Number(s.start) || 0), end: ch.startSec + (Number(s.end) || 0) });
    }
  }

  let lines = groupWhisperWordsToLines(allWords, allSegments);
  let warning = null;
  if (lines.length > 0 && (isSong || languageHint !== 'english' || Boolean(syncedLrc?.trim() || referenceLyrics?.trim()))) {
    const res = await alignAndTransliterateWithGemini({
      lines, syncedLrc: isSong ? syncedLrc : '', plainLyrics: isSong ? referenceLyrics : '',
      totalDuration: decoded.duration, geminiKey, geminiModel, isSong, onProgress,
    });
    lines = res.lines;
    warning = res.warning;
  }

  let alaapCount = 0;
  if (isSong && lines.length > 0) {
    const ext = applyClientAlaapExtension(lines, decoded.mono16k, decoded.sampleRate);
    lines = ext.lines;
    alaapCount = ext.alaapCount;
  }

  return { lines, duration: decoded.duration, waveform: decoded.waveform, mono16k: decoded.mono16k, sampleRate: decoded.sampleRate, warning, pipeline: { alaap_words_detected: alaapCount, total_words: allWords.length } };
}

function LiveMiniPreview({ type, id, active, template, tall = false }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setTick((t) => (t + 1) % 3), 850);
    return () => clearInterval(iv);
  }, []);

  if (type === 'template' && template) {
    const fp = FONT_PAIRS.find((f) => f.id === template.fontPairId);
    const lFont = template.latinFont || fp?.latin || 'Playfair Display';
    const dFont = template.devanagariFont || fp?.devanagari || 'Rozha One';
    const activeAlaap = template.alaapVisualEffect && template.alaapVisualEffect !== 'off';
    return (
      <div className={`h-24 w-full rounded-xl flex items-center justify-center gap-2 overflow-hidden px-3 border transition ${active ? 'bg-gradient-to-br from-fuchsia-950/70 via-[#161224] to-indigo-950/70 border-fuchsia-400/70' : 'bg-[#090910] border-white/10 group-hover:border-white/25'}`}>
        <span className="font-bold leading-none" style={{ fontFamily: `"${lFont}", sans-serif`, color: template.primaryColor || '#ffffff', fontSize: '15px' }}>Oye</span>
        <span className={`font-bold leading-none px-1.5 py-0.5 rounded ${activeAlaap ? `ls-alaap-${template.alaapVisualEffect}` : ''}`} style={{ fontFamily: `"${dFont}", sans-serif`, color: template.accentColor || '#fbbf24', backgroundColor: template.pillBg && template.pillBg !== 'transparent' ? template.pillBg : 'transparent', fontSize: '18px' }}>जानूँ...</span>
      </div>
    );
  }

  const isAlaap = type === 'alaap';
  const words = isAlaap ? ['Oye', 'Jaanuuu...'] : ['Dheere', 'गम'];
  return (
    <div className={`${tall ? 'h-20' : 'h-12'} w-full rounded-xl flex items-center justify-center gap-1.5 overflow-hidden px-2 mb-1.5 border ${active ? 'bg-gradient-to-br from-fuchsia-950/80 to-indigo-950/80 border-fuchsia-500/70' : 'bg-[#0a0a12] border-white/10'}`}>
      {words.map((w, i) => {
        const show = type === 'reveal' && id === 'word_pop' ? tick % 2 === i : tick >= i || type !== 'reveal';
        if (!show) return null;
        const isBig = (type === 'sizing' && id === 'en_small_hi_big' && i === 1) || (type === 'sizing' && id === 'en_big_hi_small' && i === 0) || (type === 'sizing' && id === 'top_big_bottom_small' && i === 0) || (type === 'sizing' && (id === 'last_word_bigger' || id === 'crescendo') && i === 1);
        const cls = type === 'transition' ? `ls-tr-${id}` : type === 'motion' && id !== 'none' ? `ls-mo-${id}` : type === 'alaap' && id !== 'off' && i === 1 ? `ls-alaap-${id}` : '';
        return <span key={`${id}-${i}-${type === 'transition' ? tick : 0}`} className={`font-bold leading-none ${cls} ${i === 1 ? 'text-amber-300' : 'text-white'}`} style={{ fontSize: tall ? (isBig ? '17px' : '13px') : (isBig ? '13px' : '10px') }}>{w}</span>;
      })}
    </div>
  );
}

export default function App() {
  const [lines, setLines] = useState(DEMO_OKE_JAANU.lines);
  const [waveform, setWaveform] = useState(() => Array.from({ length: 100 }, (_, i) => Number((0.25 + 0.6 * Math.abs(Math.sin(i * 0.28))).toFixed(2))));
  const [mediaUrl, setMediaUrl] = useState(null);
  const [mediaName, setMediaName] = useState('Oke Jaanu Alaap Demo');
  const [mediaIsVideo, setMediaIsVideo] = useState(false);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [duration, setDuration] = useState(DEMO_OKE_JAANU.duration);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [syncOffset, setSyncOffset] = useState(0);

  const [activeTab, setActiveTab] = useState('templates');
  const [templateFilter, setTemplateFilter] = useState('all');
  const [activeTemplateId, setActiveTemplateId] = useState(TEMPLATES[0]?.id || '');
  const [scriptMode, setScriptMode] = useState('mix');
  const [bilingualStackMode, setBilingualStackMode] = useState('inline');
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

  const [primaryColor, setPrimaryColor] = useState('#ffffff');
  const [accentColor, setAccentColor] = useState('#fbbf24');
  const [pillBg, setPillBg] = useState('transparent');
  const [strokeWidth, setStrokeWidth] = useState(0);
  const [shadowBlur, setShadowBlur] = useState(16);
  const [textCase, setTextCase] = useState('normal');
  const [rotation, setRotation] = useState(0);
  const [textAlign, setTextAlign] = useState('center');
  const [showSafeZone, setShowSafeZone] = useState(false);

  const [savedKits, setSavedKits] = useState(() => {
    try { return JSON.parse(localStorage.getItem('lipisync_kits') || '[]'); } catch { return []; }
  });
  const [kitName, setKitName] = useState('');

  const [boxX, setBoxX] = useState(50);
  const [boxY, setBoxY] = useState(46);
  const [boxWidth, setBoxWidth] = useState(86);
  const [boxHeight, setBoxHeight] = useState(190);
  const [overflowShiftY, setOverflowShiftY] = useState(0);
  const stageRef = useRef(null);
  const contentRef = useRef(null);
  const mediaRef = useRef(null);
  const decodedAudioRef = useRef(null);
  const importProjectRef = useRef(null);

  const [asrEngine, setAsrEngine] = useState('groq_whisper');
  const [engineUrl, setEngineUrl] = useState(import.meta.env.VITE_ENGINE_URL || 'http://localhost:8000');
  const [engineStatus, setEngineStatus] = useState('checking');
  const [groqKey, setGroqKey] = useState(() => { try { return localStorage.getItem(GROQ_KEY_STORAGE) || ''; } catch { return ''; } });
  const [geminiKey, setGeminiKey] = useState(() => { try { return localStorage.getItem(GEMINI_KEY_STORAGE) || ''; } catch { return ''; } });
  const [geminiModel, setGeminiModel] = useState(() => { try { return localStorage.getItem(GEMINI_MODEL_STORAGE) || DEFAULT_GEMINI_MODEL; } catch { return DEFAULT_GEMINI_MODEL; } });
  const [groqModel, setGroqModel] = useState('whisper-large-v3');
  const [contentType, setContentType] = useState('song');
  const [languageHint, setLanguageHint] = useState('auto');
  const [songQuery, setSongQuery] = useState('');
  const [lrclibResults, setLrclibResults] = useState([]);
  const [referenceLyrics, setReferenceLyrics] = useState('');
  const [syncedLrc, setSyncedLrc] = useState('');
  const [attachedTrackName, setAttachedTrackName] = useState('');
  const [forceRawLrc, setForceRawLrc] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusLog, setStatusLog] = useState('Loaded Oke Jaanu Alaap Demo — upload any song or reel to sync.');
  const [pipelineWarning, setPipelineWarning] = useState(null);

  const [vibePrompt, setVibePrompt] = useState('Melancholic late-night Bollywood rain reel, poetic and aesthetic');
  const [vibeBusy, setVibeBusy] = useState(false);

  const [showEditDrawer, setShowEditDrawer] = useState(false);
  const [editingLineId, setEditingLineId] = useState(null);
  const [showEngineModal, setShowEngineModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [exportProgress, setExportProgress] = useState(null);
  const [copiedFlag, setCopiedFlag] = useState(false);

  useEffect(() => { loadGoogleFont(latinFont); loadGoogleFont(devanagariFont); }, [latinFont, devanagariFont]);
  useEffect(() => { checkEngineHealth(engineUrl).then(() => setEngineStatus('online')).catch(() => setEngineStatus('offline')); }, [engineUrl]);
  useEffect(() => () => { if (mediaUrl) URL.revokeObjectURL(mediaUrl); }, [mediaUrl]);

  useEffect(() => {
    if (!contentRef.current) return;
    const ro = new ResizeObserver(() => {
      const h = contentRef.current?.scrollHeight || 0;
      setOverflowShiftY(h > boxHeight ? -(h - boxHeight) : 0);
    });
    ro.observe(contentRef.current);
    return () => ro.disconnect();
  }, [boxHeight, lines, currentTime]);

  useEffect(() => {
    if (!isPlaying) return;
    let raf;
    let last = performance.now();
    const step = (now) => {
      if (mediaRef.current && mediaUrl) setCurrentTime(mediaRef.current.currentTime);
      else {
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
      else mediaRef.current.play().catch(() => {});
    }
    setIsPlaying((p) => !p);
  };

  const seekTo = (t) => {
    const c = Math.max(0, Math.min(duration || 1, t));
    setCurrentTime(c);
    if (mediaRef.current) mediaRef.current.currentTime = c;
  };

  const handleScrubWaveform = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    seekTo(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (duration || 1));
  };

  const applyTemplate = (tpl) => {
    setActiveTemplateId(tpl.id);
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
      id: `kit_${Date.now()}`, name: kitName.trim(), badge: 'CUSTOM', category: 'signature',
      scriptMode, revealMode, wordTransition, motionEffect, sizingStyle, alaapVisualEffect,
      fontPairId, latinFont, devanagariFont, primaryColor, accentColor, pillBg, strokeWidth, shadowBlur,
    };
    const next = [kit, ...savedKits];
    setSavedKits(next);
    try { localStorage.setItem('lipisync_kits', JSON.stringify(next)); } catch {}
    setKitName('');
  };

  const deleteSavedKit = (id) => {
    const next = savedKits.filter((k) => k.id !== id);
    setSavedKits(next);
    try { localStorage.setItem('lipisync_kits', JSON.stringify(next)); } catch {}
  };

  const loadDemo = () => {
    setMediaUrl(null); setUploadedFile(null); setMediaName('Oke Jaanu Alaap Demo'); setMediaIsVideo(false);
    setLines(DEMO_OKE_JAANU.lines); setDuration(DEMO_OKE_JAANU.duration); setCurrentTime(0); setIsPlaying(false);
    setPipelineWarning(null); decodedAudioRef.current = null;
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setUploadedFile(file); setMediaUrl(url); setMediaName(file.name); setMediaIsVideo(file.type.startsWith('video/'));
    setCurrentTime(0); setIsPlaying(false); setPipelineWarning(null); decodedAudioRef.current = null;
    decodeAudioToMono16k(file, contentType === 'song').then((d) => {
      decodedAudioRef.current = d;
      if (d.duration) setDuration(d.duration);
      if (d.waveform?.length) setWaveform(d.waveform);
    }).catch(() => {});
    e.target.value = '';
  };

  const handleRealignExistingLines = async () => {
    if (!lines.length) return;
    setIsProcessing(true); setPipelineWarning(null);
    try {
      const isSong = contentType === 'song';
      const res = await alignAndTransliterateWithGemini({
        lines, syncedLrc: isSong ? syncedLrc : '', plainLyrics: isSong ? referenceLyrics : '',
        totalDuration: duration, geminiKey, geminiModel, isSong, onProgress: setStatusLog,
      });
      let updated = res.lines;
      let alaapCount = 0;
      if (isSong && decodedAudioRef.current?.mono16k) {
        const ext = applyClientAlaapExtension(updated, decodedAudioRef.current.mono16k, decodedAudioRef.current.sampleRate);
        updated = ext.lines; alaapCount = ext.alaapCount;
      }
      setLines(updated);
      if (res.warning) setPipelineWarning(res.warning);
      setStatusLog(`Re-aligned ${res.alignedCount} words • ${alaapCount} Alaap holds`);
    } catch (err) {
      setPipelineWarning(err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const runPrecisionSync = async () => {
    if (!uploadedFile) {
      if (contentType === 'song' && syncedLrc.trim()) {
        setLines(parseLrcToLines(syncedLrc, duration));
        setStatusLog('Previewed LRCLIB lines.');
      }
      return;
    }
    setIsProcessing(true); setPipelineWarning(null);
    try {
      if (contentType === 'song' && forceRawLrc && syncedLrc.trim()) {
        const decoded = decodedAudioRef.current || await decodeAudioToMono16k(uploadedFile, true);
        decodedAudioRef.current = decoded;
        const parsed = parseLrcToLines(syncedLrc, decoded.duration);
        const res = await alignAndTransliterateWithGemini({ lines: parsed, syncedLrc: '', plainLyrics: '', totalDuration: decoded.duration, geminiKey, geminiModel, isSong: true, onProgress: setStatusLog });
        const ext = applyClientAlaapExtension(res.lines, decoded.mono16k, decoded.sampleRate);
        setLines(ext.lines);
        if (res.warning) setPipelineWarning(res.warning);
        return;
      }
      const data = asrEngine === 'python_engine'
        ? await transcribeWithPrecisionEngine({ file: uploadedFile, engineUrl, language: languageHint, contentType, songTitle: contentType === 'song' ? songQuery : '', referenceLyrics: contentType === 'song' ? stripLrcTimestamps(syncedLrc || referenceLyrics) : '', geminiKey })
        : await transcribeWithGroqHybrid({ file: uploadedFile, groqKey, geminiKey, geminiModel, groqModel, languageHint, contentType, syncedLrc: contentType === 'song' ? syncedLrc : '', referenceLyrics: contentType === 'song' ? referenceLyrics : '', onProgress: setStatusLog });
      if (data.mono16k) decodedAudioRef.current = { mono16k: data.mono16k, sampleRate: data.sampleRate, duration: data.duration, waveform: data.waveform };
      setLines(data.lines || []);
      if (data.duration) setDuration(data.duration);
      if (data.waveform?.length) setWaveform(data.waveform);
      if (data.warning) setPipelineWarning(data.warning);
      setStatusLog(`Synced ${data.lines?.length || 0} lines • ${data.pipeline?.alaap_words_detected || 0} Alaap holds`);
    } catch (err) {
      setPipelineWarning(err.message);
      setShowEngineModal(true);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSearchLRCLIB = async () => {
    if (!songQuery.trim()) return;
    try {
      const found = await searchSongLyricsLRCLIB(songQuery, engineStatus === 'online' ? engineUrl : '');
      setLrclibResults(found);
      setStatusLog(found.length ? `Found ${found.length} LRCLIB matches.` : 'No LRCLIB match found.');
    } catch (err) {
      setStatusLog(`LRCLIB error: ${err.message}`);
    }
  };

  const handleRunVibeDirector = async () => {
    setVibeBusy(true);
    try {
      const sample = lines.slice(0, 3).map((l) => l.words.map((w) => w.en).join(' ')).join(' / ');
      let style;
      try { style = await generateAiVibeStyle({ vibe: vibePrompt, sampleLyrics: sample, engineUrl: engineStatus === 'online' ? engineUrl : '', geminiKey }); }
      catch { style = await generateVibeViaGeminiProxy(vibePrompt, sample, geminiKey, geminiModel); }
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
      setStatusLog(`AI Vibe: ${style.moodTag || 'Custom'}`);
    } catch (err) {
      setPipelineWarning(`AI Vibe error: ${err.message}`);
    } finally {
      setVibeBusy(false);
    }
  };

  const startDrag = (e) => {
    if (e.target.dataset.resize || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY, ox = boxX, oy = boxY;
    const onMove = (ev) => {
      let nx = ox + ((ev.clientX - sx) / rect.width) * 100;
      const ny = oy + ((ev.clientY - sy) / rect.height) * 100;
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
      if (dir.includes('x')) setBoxWidth(Math.max(38, Math.min(96, ow + ((ev.clientX - sx) / rect.width) * 200)));
      if (dir.includes('y')) setBoxHeight(Math.max(60, Math.min(360, oh + (ev.clientY - sy))));
    };
    const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const effectiveTime = currentTime + syncOffset;
  const activeLineIndex = useMemo(() => lines.findIndex((l) => effectiveTime >= l.start && effectiveTime <= (l.display_end || l.end)), [lines, effectiveTime]);
  const activeLine = activeLineIndex >= 0 ? lines[activeLineIndex] : null;
  const activeAlaapWord = useMemo(() => activeLine?.words?.find((w) => w.is_alaap && effectiveTime >= w.start && effectiveTime <= w.end) || null, [activeLine, effectiveTime]);

  const captionStats = useMemo(() => {
    let total = 0, dual = 0, alaap = 0;
    for (const l of lines) for (const w of l.words || []) {
      total++;
      if (w.en && w.hi && w.en.trim() !== w.hi.trim()) dual++;
      if (w.is_alaap) alaap++;
    }
    return { total, dual, alaap, dualPct: total ? Math.round((dual / total) * 100) : 0 };
  }, [lines]);

  const quickToggleScript = () => {
    const order = [
      findScriptModeId(SCRIPT_MODES, 'smart', 'mix') || 'mix',
      findScriptModeId(SCRIPT_MODES, 'hinglish', 'roman', 'english') || 'english',
      findScriptModeId(SCRIPT_MODES, 'deva', 'devanagari') || 'devanagari',
    ];
    setScriptMode(order[(order.indexOf(scriptMode) + 1) % order.length]);
  };

  const formatCase = (txt) => (textCase === 'upper' ? txt.toUpperCase() : textCase === 'lower' ? txt.toLowerCase() : txt);

  const computeWordScale = (word, idx, total, isDeva) => {
    if (bilingualStackMode !== 'inline' && (sizingStyle === 'en_small_hi_big' || sizingStyle === 'en_big_hi_small')) return word.is_alaap ? 1.15 : 1;
    if (sizingStyle === 'uniform') return 1;
    if (sizingStyle === 'en_small_hi_big') return isDeva ? 1.32 : 0.9;
    if (sizingStyle === 'en_big_hi_small') return isDeva ? 0.9 : 1.3;
    if (sizingStyle === 'top_big_bottom_small') return idx < Math.ceil(total / 2) ? 1.28 : 0.86;
    if (sizingStyle === 'last_word_bigger') return idx === total - 1 || word.is_alaap ? 1.44 : 0.94;
    if (sizingStyle === 'crescendo') return 0.85 + (idx / Math.max(1, total - 1)) * 0.55;
    if (sizingStyle === 'random_editorial') return idx % 2 === 0 ? 1.26 : 0.88;
    return word.scale || 1;
  };

  const toggleWordAlaap = (lIdx, wIdx) => {
    setLines((prev) => prev.map((l, li) => li !== lIdx ? l : {
      ...l,
      has_alaap: l.words.some((w, wi) => (wi === wIdx ? !w.is_alaap : w.is_alaap)),
      words: l.words.map((w, wi) => {
        if (wi !== wIdx) return w;
        const next = !w.is_alaap;
        const baseEn = String(w.en || '').replace(/\.+$/, '');
        const baseHi = String(w.hi || '').replace(/\.+$/, '');
        return { ...w, is_alaap: next, alaap_duration: next ? Math.max(1.4, w.end - w.start) : 0, en: next ? deterministicAlaapStretch(baseEn, false) : baseEn, hi: next ? deterministicAlaapStretch(baseHi, true) : baseHi };
      }),
    }));
  };

  const flipWordScript = (lIdx, wIdx) => setLines((prev) => prev.map((l, li) => li !== lIdx ? l : { ...l, words: l.words.map((w, wi) => wi !== wIdx ? w : { ...w, script: w.script === 'hi' ? 'en' : 'hi' }) }));
  const updateWordField = (lIdx, wIdx, field, value) => setLines((prev) => prev.map((l, li) => li !== lIdx ? l : { ...l, words: l.words.map((w, wi) => wi !== wIdx ? w : { ...w, [field]: value }) }));
  const nudgeLineTiming = (lIdx, delta) => setLines((prev) => prev.map((l, li) => li !== lIdx ? l : {
    ...l, start: Number(Math.max(0, l.start + delta).toFixed(2)), end: Number(Math.max(0.2, l.end + delta).toFixed(2)), display_end: Number(Math.max(0.2, (l.display_end || l.end) + delta).toFixed(2)),
    words: l.words.map((w) => ({ ...w, start: Number(Math.max(0, w.start + delta).toFixed(2)), end: Number(Math.max(0.1, w.end + delta).toFixed(2)) })),
  }));

  const runFindReplace = () => {
    if (!findText) return;
    const rx = new RegExp(findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    setLines((prev) => prev.map((l) => ({ ...l, words: l.words.map((w) => ({ ...w, en: w.en.replace(rx, replaceText), hi: w.hi.replace(rx, replaceText) })) })));
  };

  const handleImportProject = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      if (Array.isArray(json.lines)) setLines(json.lines);
      if (json.scriptMode) setScriptMode(json.scriptMode);
      if (json.revealMode) setRevealMode(json.revealMode);
      if (json.wordTransition) setWordTransition(json.wordTransition);
      if (json.motionEffect) setMotionEffect(json.motionEffect);
      if (json.sizingStyle) setSizingStyle(json.sizingStyle);
      if (json.alaapVisualEffect) setAlaapVisualEffect(json.alaapVisualEffect);
      if (json.latinFont) setLatinFont(json.latinFont);
      if (json.devanagariFont) setDevanagariFont(json.devanagariFont);
      setShowExportModal(false);
    } catch (err) {
      setPipelineWarning(`Import error: ${err.message}`);
    }
    e.target.value = '';
  };

  const handleExportWebM = async () => {
    setExportProgress(1);
    try {
      await exportWebMVideo({ mediaEl: mediaRef.current, mediaIsVideo, duration, lines, scriptMode, revealMode, alaapVisualEffect, latinFont, devanagariFont, primaryColor, accentColor, boxY, syncOffset, onProgress: setExportProgress });
    } finally {
      setTimeout(() => setExportProgress(null), 1200);
    }
  };

  const visibleTemplates = useMemo(() => {
    const all = [...savedKits, ...TEMPLATES];
    return templateFilter === 'all' ? all : all.filter((t) => getTemplateCategory(t) === templateFilter);
  }, [savedKits, templateFilter]);

  const filteredLatin = useMemo(() => LATIN_FONTS.filter((f) => f.toLowerCase().includes(fontSearch.toLowerCase())), [fontSearch]);
  const filteredDeva = useMemo(() => DEVANAGARI_FONTS.filter((f) => f.toLowerCase().includes(fontSearch.toLowerCase())), [fontSearch]);

  const getMainWordDisplay = (word, wIdx) => {
    if (bilingualStackMode === 'en_top') return word.en || romanizeDevanagariWord(word.hi || word.raw);
    if (bilingualStackMode === 'hi_top') return word.hi || word.raw || word.en;
    return getWordDisplayText(word, scriptMode, wIdx, activeLineIndex);
  };

  const activeStackSubtitle = useMemo(() => {
    if (!activeLine?.words?.length) return { text: '', isDeva: false };
    if (bilingualStackMode === 'en_top') {
      const text = activeLine.words.map((w) => w.hi || w.en).join(' ');
      return { text, isDeva: DEVA_RX.test(text) };
    }
    if (bilingualStackMode === 'hi_top') {
      const text = activeLine.words.map((w) => w.en || romanizeDevanagariWord(w.hi)).join(' ');
      return { text, isDeva: DEVA_RX.test(text) };
    }
    if (revealMode === 'dual_script_echo') {
      const useEn = scriptMode.includes('deva');
      const text = activeLine.words.map((w) => (useEn ? w.en : w.hi)).join(' ');
      return { text, isDeva: DEVA_RX.test(text) };
    }
    return { text: '', isDeva: false };
  }, [activeLine, bilingualStackMode, revealMode, scriptMode]);

  return (
    <div className="min-h-screen bg-[#08080c] text-zinc-100 flex flex-col">
      <header className="min-h-14 py-2 border-b border-white/10 px-4 flex flex-wrap items-center justify-between gap-2 bg-[#0c0c13]/95 backdrop-blur">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-fuchsia-500 via-purple-500 to-amber-400 flex items-center justify-center font-black text-black shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-tight flex items-center gap-2">
              LipiSync Studio v6 Final
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-fuchsia-600/30 border border-fuchsia-400/30 text-fuchsia-200 font-bold">v6 PRO</span>
            </h1>
            <p className="text-[11px] text-zinc-400 truncate max-w-[320px]">{mediaName} • Hybrid Whisper + LRCLIB + Alaap</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg bg-[#141420] border border-white/10 p-0.5 text-xs">
            <button onClick={() => setContentType('song')} className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 ${contentType === 'song' ? 'bg-emerald-600 text-white' : 'text-zinc-400 hover:text-white'}`}>
              <Music className="w-3 h-3" /> Song
            </button>
            <button onClick={() => setContentType('voiceover')} className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 ${contentType === 'voiceover' ? 'bg-fuchsia-600 text-white' : 'text-zinc-400 hover:text-white'}`}>
              <Mic className="w-3 h-3" /> Voiceover
            </button>
          </div>
          <select value={languageHint} onChange={(e) => setLanguageHint(e.target.value)} className="px-2 py-1.5 rounded-lg bg-[#141420] border border-white/10 text-xs">
            <option value="auto">Auto Lang</option>
            <option value="hindi">Hindi (hi)</option>
            <option value="hinglish">Hinglish</option>
            <option value="english">English (en)</option>
            <option value="punjabi">Punjabi (pa)</option>
          </select>
          <label className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-black hover:bg-zinc-200 cursor-pointer flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5" /> Upload Reel / Song
            <input type="file" accept="audio/*,video/*" className="hidden" onChange={handleFileUpload} />
          </label>
          {uploadedFile && (
            <button onClick={runPrecisionSync} disabled={isProcessing} className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-fuchsia-500 to-amber-500 text-black disabled:opacity-50 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> {isProcessing ? 'Syncing...' : 'Run Sync'}
            </button>
          )}
          <button onClick={() => setShowEngineModal(true)} className="px-3 py-1.5 rounded-lg text-xs font-medium border bg-[#171724] border-white/15 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" /> {asrEngine === 'python_engine' ? (engineStatus === 'online' ? 'GPU Engine' : 'Engine Setup') : 'Groq Whisper'}
          </button>
          <button onClick={() => setShowExportModal(true)} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-indigo-600 to-fuchsia-600 flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Export
          </button>
        </div>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        <div className="lg:col-span-5 border-r border-white/10 p-4 flex flex-col items-center bg-[#09090f] gap-2.5 overflow-y-auto">
          <div className="w-full max-w-[340px] flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <button onClick={() => setShowEditDrawer(true)} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#151521] border border-white/10 flex items-center gap-1.5">
                <Edit3 className="w-3.5 h-3.5 text-fuchsia-400" /> Edit Captions ({lines.length})
              </button>
              <button onClick={loadDemo} className="px-2 py-1.5 rounded-lg text-[11px] bg-[#151521] border border-white/10 text-zinc-300">Oke Jaanu</button>
            </div>
            <div className="flex items-center gap-1.5">
              <button onClick={quickToggleScript} className="px-2 py-1.5 rounded-lg text-[11px] font-bold bg-[#151521] border border-white/10 text-amber-200">EN↔हिंदी</button>
              <button onClick={() => setShowSafeZone((s) => !s)} className={`p-1.5 rounded-lg border ${showSafeZone ? 'bg-pink-500/20 border-pink-400 text-pink-200' : 'bg-[#151521] border-white/10 text-zinc-400'}`}>
                <ShieldCheck className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div ref={stageRef} className="relative w-[300px] h-[534px] shrink-0 rounded-[28px] overflow-hidden border border-white/15 bg-gradient-to-b from-[#1e1033] via-[#121120] to-[#08080e] select-none">
            {mediaUrl && mediaIsVideo && <video ref={mediaRef} src={mediaUrl} className="absolute inset-0 w-full h-full object-cover" onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 30)} />}
            {mediaUrl && !mediaIsVideo && <audio ref={mediaRef} src={mediaUrl} onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 30)} />}
            {showSafeZone && (
              <div className="absolute inset-0 pointer-events-none z-20">
                <div className="absolute top-0 inset-x-0 h-14 bg-red-500/15 border-b border-dashed border-red-400/50 text-[9px] text-red-200 p-2">IG Top Bar</div>
                <div className="absolute bottom-0 inset-x-0 h-28 bg-red-500/15 border-t border-dashed border-red-400/50 text-[9px] text-red-200 p-2">IG Caption Area</div>
              </div>
            )}
            <div onPointerDown={startDrag} style={{ left: `${boxX}%`, top: `${boxY}%`, width: `${boxWidth}%`, height: `${boxHeight}px`, transform: `translateX(-50%) rotate(${rotation}deg)`, textAlign }} className="group absolute z-10 cursor-move px-2 py-2.5 rounded-lg border border-transparent hover:border-fuchsia-400/60 overflow-hidden">
              <div data-resize="1" onPointerDown={startResize('x')} className="opacity-0 group-hover:opacity-100 absolute right-0 top-1/2 -translate-y-1/2 w-2 h-8 bg-fuchsia-400 rounded-full cursor-ew-resize" />
              <div data-resize="1" onPointerDown={startResize('y')} className="opacity-0 group-hover:opacity-100 absolute bottom-0 left-1/2 -translate-x-1/2 h-2 w-8 bg-fuchsia-400 rounded-full cursor-ns-resize" />
              <div data-resize="1" onPointerDown={startResize('xy')} className="opacity-0 group-hover:opacity-100 absolute bottom-0 right-0 w-3 h-3 bg-amber-400 rounded-full cursor-nwse-resize" />
              <div ref={contentRef} style={{ transform: `translateY(${overflowShiftY}px)`, transition: 'transform 220ms ease-out' }}>
                {activeLine && (
                  <>
                    <div className={`flex flex-wrap gap-x-2 gap-y-1 items-baseline ${textAlign === 'center' ? 'justify-center' : textAlign === 'right' ? 'justify-end' : 'justify-start'}`}>
                      {activeLine.words.map((word, wIdx) => {
                        const isStarted = effectiveTime >= word.start;
                        const isActive = effectiveTime >= word.start && effectiveTime <= word.end;
                        if (revealMode === 'word_pop' && !isActive) return null;
                        if ((revealMode === 'word_buildup' || revealMode === 'buildup_highlight' || revealMode === 'typewriter') && !isStarted) return null;
                        const display = formatCase(getMainWordDisplay(word, wIdx));
                        const isDeva = DEVA_RX.test(display);
                        const scale = computeWordScale(word, wIdx, activeLine.words.length, isDeva) * (isDeva ? 1.12 : 1);
                        const alaapActive = isActive && word.is_alaap && alaapVisualEffect !== 'off';
                        return (
                          <span key={word.id} className={`inline-block ls-tr-${wordTransition}`} style={{ '--ls-dur': `${transitionSpeed}ms` }}>
                            <span className={`inline-block font-bold leading-tight px-1 rounded ${motionEffect !== 'none' ? `ls-mo-${motionEffect}` : ''} ${alaapActive ? `ls-alaap-${alaapVisualEffect}` : ''}`} style={{ fontFamily: isDeva ? `"${devanagariFont}", sans-serif` : `"${latinFont}", sans-serif`, fontSize: `${Math.round(22 * scale)}px`, color: isActive && (revealMode === 'buildup_highlight' || revealMode === 'karaoke_line') ? accentColor : primaryColor, backgroundColor: isActive && pillBg !== 'transparent' ? pillBg : 'transparent', WebkitTextStroke: strokeWidth > 0 ? `${strokeWidth}px #000` : undefined, textShadow: `0 2px ${shadowBlur}px rgba(0,0,0,0.88)`, '--alaap-dur': `${Math.max(1.0, word.alaap_duration || 1.8)}s` }}>
                              {display}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                    {activeStackSubtitle.text && (
                      <div className="mt-2 text-[12px] text-zinc-200/90 font-medium" style={{ fontFamily: activeStackSubtitle.isDeva ? `"${devanagariFont}", sans-serif` : `"${latinFont}", sans-serif` }}>
                        {activeStackSubtitle.text}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="w-full max-w-[340px] space-y-2">
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[#12121c] border border-white/10">
              <button onClick={togglePlay} className="w-8 h-8 shrink-0 rounded-full bg-white text-black flex items-center justify-center">
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>
              <div onClick={handleScrubWaveform} className="relative flex-1 h-9 flex items-center gap-[2px] cursor-pointer">
                {waveform.map((v, i) => (
                  <div key={i} style={{ height: `${Math.max(16, v * 100)}%` }} className={`flex-1 rounded-full ${i / waveform.length <= currentTime / (duration || 1) ? 'bg-gradient-to-t from-fuchsia-500 to-amber-300' : 'bg-zinc-700/80'}`} />
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-mono text-zinc-300">{formatClock(currentTime)} / {formatClock(duration)}</span>
              <div className="flex items-center gap-1">
                {[-0.5, -0.1].map((d) => <button key={d} onClick={() => setSyncOffset((o) => Number((o + d).toFixed(2)))} className="px-1.5 py-1 rounded bg-[#151521] border border-white/10 font-mono text-[10px]">{d}s</button>)}
                <button onClick={() => setSyncOffset(0)} className="px-2 py-1 rounded font-mono text-[10px] border bg-[#101018] border-white/10">{syncOffset >= 0 ? `+${syncOffset.toFixed(1)}s` : `${syncOffset.toFixed(1)}s`}</button>
                {[0.1, 0.5].map((d) => <button key={d} onClick={() => setSyncOffset((o) => Number((o + d).toFixed(2)))} className="px-1.5 py-1 rounded bg-[#151521] border border-white/10 font-mono text-[10px]">+{d}s</button>)}
              </div>
            </div>

            <div className="flex items-center gap-2 min-h-[24px]">
              {activeAlaapWord && <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 font-bold">✨ ALAAP HOLD</span>}
              <span className="text-[11px] text-zinc-400 truncate">{statusLog}</span>
            </div>

            {pipelineWarning && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/40 text-[11px] text-amber-100 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="flex-1">{pipelineWarning}</div>
                <button onClick={() => setPipelineWarning(null)}><X className="w-3.5 h-3.5" /></button>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col overflow-hidden">
          <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-2.5 bg-[#0c0c13] overflow-x-auto">
            {[['templates', 'Templates'], ['script', 'Script & Alaap'], ['animate', 'Animate'], ['style', 'Style & Fonts'], ['lrclib', 'LRCLIB Sync']].map(([id, label]) => (
              <button key={id} onClick={() => setActiveTab(id)} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${activeTab === id ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'}`}>{label}</button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {activeTab === 'templates' && (
              <div className="space-y-5">
                <div className="flex flex-wrap gap-2">
                  {[['all', 'All'], ['instagram', 'Instagram'], ['filmora', 'Filmora'], ['capcut', 'CapCut']].map(([cat, lbl]) => (
                    <button key={cat} onClick={() => setTemplateFilter(cat)} className={`px-3 py-1 rounded-full text-xs font-semibold border ${templateFilter === cat ? 'bg-fuchsia-600/25 border-fuchsia-400 text-white' : 'bg-[#12121c] border-white/10 text-zinc-400'}`}>{lbl}</button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {visibleTemplates.map((tpl) => {
                    const isCustom = String(tpl.id).startsWith('kit_');
                    const active = activeTemplateId === tpl.id;
                    return (
                      <div key={tpl.id} onClick={() => applyTemplate(tpl)} className={`group p-3 rounded-2xl bg-[#11111b] border cursor-pointer ${active ? 'border-fuchsia-400 bg-fuchsia-950/20' : 'border-white/10 hover:border-white/25'}`}>
                        <LiveMiniPreview type="template" template={tpl} active={active} />
                        <div className="flex items-center justify-between gap-2 mt-2.5">
                          <div className="text-xs font-bold truncate">{tpl.name}</div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-amber-300">{tpl.badge || getTemplateCategory(tpl)}</span>
                            {isCustom && <button onClick={(e) => { e.stopPropagation(); deleteSavedKit(tpl.id); }} className="text-zinc-500 hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="p-3 rounded-xl bg-[#12121c] border border-white/10 flex gap-2">
                  <input value={kitName} onChange={(e) => setKitName(e.target.value)} placeholder="Save current look as Custom Style Kit..." className="flex-1 px-3 py-1.5 rounded-lg bg-[#090910] border border-white/10 text-xs" />
                  <button onClick={saveCurrentStyleKit} className="px-3.5 py-1.5 rounded-lg bg-fuchsia-600 text-xs font-semibold flex items-center gap-1"><Save className="w-3.5 h-3.5" /> Save Kit</button>
                </div>
              </div>
            )}

            {activeTab === 'script' && (
              <div className="space-y-6">
                <div className="p-3 rounded-xl bg-[#12121c] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3">
                    <span className={captionStats.dualPct >= 50 ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>Dual-Script: {captionStats.dualPct}% ({captionStats.dual}/{captionStats.total})</span>
                    <span className="text-amber-200/90">• ✨ {captionStats.alaap} Alaap holds</span>
                  </div>
                  {captionStats.total > 0 && captionStats.dualPct < 80 && (
                    <button onClick={handleRealignExistingLines} disabled={isProcessing} className="px-2.5 py-1 rounded-lg bg-fuchsia-600 text-[11px] font-bold flex items-center gap-1">
                      <RefreshCw className={`w-3 h-3 ${isProcessing ? 'animate-spin' : ''}`} /> Fix EN + हिंदी
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[['inline', 'Inline Mix'], ['en_top', 'EN Top + हिं'], ['hi_top', 'हिं Top + EN']].map(([id, label]) => (
                    <button key={id} onClick={() => setBilingualStackMode(id)} className={`py-2.5 px-3 rounded-xl text-xs font-bold border ${bilingualStackMode === id ? 'bg-fuchsia-600/35 border-fuchsia-400' : 'bg-[#12121c] border-white/10 text-zinc-300'}`}>{label}</button>
                  ))}
                </div>
                <div className="space-y-2">
                  {SCRIPT_MODES.map((m) => (
                    <button key={m.id} onClick={() => setScriptMode(m.id)} className={`w-full p-3 rounded-xl border text-left flex items-center justify-between ${scriptMode === m.id ? 'bg-fuchsia-500/15 border-fuchsia-400' : 'bg-[#12121c] border-white/10'}`}>
                      <div>
                        <div className="text-xs font-bold">{m.name}</div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">{getScriptModeDesc(m)}</div>
                      </div>
                    </button>
                  ))}
                </div>
                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-2 flex items-center gap-1.5"><Flame className="w-3.5 h-3.5" /> Alaap Visual Effect</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {ALAAP_VISUAL_EFFECTS.map((ef) => (
                      <button key={ef.id} onClick={() => setAlaapVisualEffect(ef.id)} className={`p-2 rounded-xl border ${alaapVisualEffect === ef.id ? 'bg-amber-500/15 border-amber-400' : 'bg-[#12121c] border-white/10'}`}>
                        <LiveMiniPreview type="alaap" id={ef.id} active={alaapVisualEffect === ef.id} />
                        <div className="text-xs font-medium text-center">{ef.name}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'animate' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-3">
                  {REVEAL_MODES.map((m) => (
                    <button key={m.id} onClick={() => setRevealMode(m.id)} className={`p-2.5 rounded-2xl border ${revealMode === m.id ? 'border-fuchsia-400 bg-fuchsia-500/15' : 'border-white/10 bg-[#12121c]'}`}>
                      <LiveMiniPreview type="reveal" id={m.id} active={revealMode === m.id} tall />
                      <div className="text-xs font-semibold text-center">{m.name}</div>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {WORD_TRANSITIONS.map((t) => (
                    <button key={t.id} onClick={() => setWordTransition(t.id)} className={`p-2 rounded-xl border ${wordTransition === t.id ? 'border-fuchsia-400 bg-fuchsia-500/15' : 'border-white/10 bg-[#12121c]'}`}>
                      <LiveMiniPreview type="transition" id={t.id} active={wordTransition === t.id} />
                      <div className="text-xs font-medium text-center">{t.name}</div>
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Transition Speed: {transitionSpeed}ms</span>
                  <input type="range" min={120} max={600} step={20} value={transitionSpeed} onChange={(e) => setTransitionSpeed(Number(e.target.value))} className="w-40 accent-fuchsia-500" />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {MOTION_EFFECTS.map((m) => (
                    <button key={m.id} onClick={() => setMotionEffect(m.id)} className={`p-2 rounded-xl border ${motionEffect === m.id ? 'border-fuchsia-400 bg-fuchsia-500/15' : 'border-white/10 bg-[#12121c]'}`}>
                      <LiveMiniPreview type="motion" id={m.id} active={motionEffect === m.id} />
                      <div className="text-xs font-medium text-center">{m.name}</div>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {SIZING_STYLES.map((s) => (
                    <button key={s.id} onClick={() => setSizingStyle(s.id)} className={`p-2 rounded-xl border ${sizingStyle === s.id ? 'border-fuchsia-400 bg-fuchsia-500/15' : 'border-white/10 bg-[#12121c]'}`}>
                      <LiveMiniPreview type="sizing" id={s.id} active={sizingStyle === s.id} />
                      <div className="text-xs font-medium text-center">{s.name}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'style' && (
              <div className="space-y-6">
                <div className="p-4 rounded-xl bg-gradient-to-br from-fuchsia-950/40 to-indigo-950/40 border border-fuchsia-500/30 space-y-2.5">
                  <div className="text-xs font-bold flex items-center gap-1.5"><Wand2 className="w-4 h-4 text-fuchsia-400" /> AI Vibe & Font Director</div>
                  <div className="flex gap-2">
                    <input value={vibePrompt} onChange={(e) => setVibePrompt(e.target.value)} className="flex-1 px-3 py-2 rounded-lg bg-[#0b0b12] border border-white/15 text-xs" />
                    <button onClick={handleRunVibeDirector} disabled={vibeBusy} className="px-4 py-2 rounded-lg bg-fuchsia-600 text-xs font-bold">{vibeBusy ? 'Directing...' : 'Auto-Style'}</button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-3 p-4 rounded-xl bg-[#12121c] border border-white/10">
                    <div className="flex gap-2">
                      {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]].map(([al, Icon]) => (
                        <button key={al} onClick={() => setTextAlign(al)} className={`p-2 rounded-lg border ${textAlign === al ? 'border-fuchsia-400 bg-fuchsia-500/20' : 'border-white/10 bg-[#090910]'}`}><Icon className="w-4 h-4" /></button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      {[['normal', 'Normal'], ['upper', 'UPPER'], ['lower', 'lower']].map(([c, lbl]) => (
                        <button key={c} onClick={() => setTextCase(c)} className={`px-3 py-1.5 rounded-lg border ${textCase === c ? 'border-fuchsia-400 bg-fuchsia-500/20' : 'border-white/10 bg-[#090910]'}`}>{lbl}</button>
                      ))}
                    </div>
                    <div><label className="text-zinc-400">Rotation: {rotation}°</label><input type="range" min={-15} max={15} value={rotation} onChange={(e) => setRotation(Number(e.target.value))} className="w-full accent-fuchsia-500" /></div>
                  </div>
                  <div className="space-y-3 p-4 rounded-xl bg-[#12121c] border border-white/10">
                    <div className="flex gap-4">
                      <label className="flex flex-col gap-1">Text <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="w-10 h-8 rounded" /></label>
                      <label className="flex flex-col gap-1">Accent <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-10 h-8 rounded" /></label>
                      <label className="flex flex-col gap-1">Pill <button onClick={() => setPillBg(pillBg === 'transparent' ? '#facc15' : 'transparent')} className="px-2.5 py-1.5 rounded border border-white/15">{pillBg === 'transparent' ? 'Off' : 'On'}</button></label>
                    </div>
                    <div><label className="text-zinc-400">Stroke: {strokeWidth}px</label><input type="range" min={0} max={4} step={0.5} value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} className="w-full accent-fuchsia-500" /></div>
                    <div><label className="text-zinc-400">Shadow: {shadowBlur}px</label><input type="range" min={0} max={32} value={shadowBlur} onChange={(e) => setShadowBlur(Number(e.target.value))} className="w-full accent-fuchsia-500" /></div>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <input value={fontSearch} onChange={(e) => setFontSearch(e.target.value)} placeholder="Search fonts..." className="flex-1 px-3 py-1.5 rounded-lg bg-[#12121c] border border-white/15 text-xs" />
                    <input value={customFontInput} onChange={(e) => setCustomFontInput(e.target.value)} placeholder="Custom Google Font..." className="w-44 px-3 py-1.5 rounded-lg bg-[#12121c] border border-white/15 text-xs" />
                    <button onClick={() => { if (customFontInput.trim()) { loadGoogleFont(customFontInput.trim()); setLatinFont(customFontInput.trim()); setCustomFontInput(''); } }} className="px-3 py-1.5 rounded-lg bg-white/10 text-xs">Load</button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-2.5 rounded-xl bg-[#12121c] border border-white/10 max-h-44 overflow-y-auto space-y-1">
                      {filteredLatin.map((f) => <button key={f} onClick={() => setLatinFont(f)} className={`block w-full text-left px-2 py-1 rounded text-xs ${latinFont === f ? 'bg-fuchsia-500/25' : 'text-zinc-300'}`}>{f}</button>)}
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#12121c] border border-white/10 max-h-44 overflow-y-auto space-y-1">
                      {filteredDeva.map((f) => <button key={f} onClick={() => setDevanagariFont(f)} className={`block w-full text-left px-2 py-1 rounded text-xs ${devanagariFont === f ? 'bg-amber-500/25 text-amber-200' : 'text-zinc-300'}`}>{f}</button>)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'lrclib' && (
              <div className="space-y-4">
                <div className="flex gap-2">
                  <input value={songQuery} onChange={(e) => setSongQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSearchLRCLIB()} placeholder="Search LRCLIB song & artist..." className="flex-1 px-3 py-2 rounded-lg bg-[#12121c] border border-white/15 text-xs" />
                  <button onClick={handleSearchLRCLIB} className="px-4 py-2 rounded-lg bg-fuchsia-600 text-xs font-semibold flex items-center gap-1.5"><Search className="w-3.5 h-3.5" /> Search</button>
                </div>
                {attachedTrackName && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-xs">
                    <span className="text-emerald-200 truncate">Anchored: <b>{attachedTrackName}</b></span>
                    <button onClick={() => { setSyncedLrc(''); setReferenceLyrics(''); setAttachedTrackName(''); }} className="text-zinc-400 hover:text-white">Clear</button>
                  </div>
                )}
                {lrclibResults.length > 0 && (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {lrclibResults.map((r) => (
                      <div key={r.id} className="p-2.5 rounded-xl bg-[#12121c] border border-white/10 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{r.trackName}</div>
                          <div className="text-[11px] text-zinc-400">{r.artistName} • {Math.round(r.duration || 0)}s</div>
                        </div>
                        <button onClick={() => { setReferenceLyrics(r.plainLyrics || stripLrcTimestamps(r.syncedLyrics || '')); setSyncedLrc(r.syncedLyrics || ''); setAttachedTrackName(`${r.trackName}${r.artistName ? ` — ${r.artistName}` : ''}`); setContentType('song'); }} className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-[11px] font-semibold">Attach</button>
                      </div>
                    ))}
                  </div>
                )}
                <textarea rows={6} value={syncedLrc || referenceLyrics} onChange={(e) => { const v = e.target.value; if (/\[\d+:\d+(?:\.\d+)?\]/.test(v)) setSyncedLrc(v); else { setSyncedLrc(''); setReferenceLyrics(v); } }} placeholder="Paste lyrics or LRC..." className="w-full p-3 rounded-xl bg-[#12121c] border border-white/15 text-xs font-mono" />
                <label className="flex items-center gap-2 text-[11px] text-zinc-400">
                  <input type="checkbox" checked={forceRawLrc} onChange={(e) => setForceRawLrc(e.target.checked)} className="accent-fuchsia-500" /> Use raw LRC timestamps instead of Whisper
                </label>
              </div>
            )}
          </div>
        </div>
      </div>

      {showEditDrawer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-2xl bg-[#0e0e17] border-l border-white/15 h-full flex flex-col">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <h2 className="text-sm font-bold">Edit Captions</h2>
              <button onClick={() => setShowEditDrawer(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="p-3 border-b border-white/10 flex gap-2 bg-[#11111c]">
              <input value={findText} onChange={(e) => setFindText(e.target.value)} placeholder="Find..." className="flex-1 px-2.5 py-1.5 rounded bg-[#0a0a12] border border-white/10 text-xs" />
              <input value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder="Replace..." className="flex-1 px-2.5 py-1.5 rounded bg-[#0a0a12] border border-white/10 text-xs" />
              <button onClick={runFindReplace} className="px-3 py-1.5 rounded bg-indigo-600 text-xs font-semibold flex items-center gap-1"><Replace className="w-3.5 h-3.5" /> Replace</button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {lines.map((line, lIdx) => {
                const isEditing = editingLineId === line.id;
                return (
                  <div key={line.id} className="p-3 rounded-xl bg-[#151523] border border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                      <button onClick={() => seekTo(line.start)}>Line {lIdx + 1} • {line.start.toFixed(2)}s</button>
                      <div className="flex items-center gap-1.5 font-sans">
                        <button onClick={() => nudgeLineTiming(lIdx, -0.1)} className="px-1.5 py-0.5 rounded bg-white/5 text-[10px]">-0.1s</button>
                        <button onClick={() => nudgeLineTiming(lIdx, 0.1)} className="px-1.5 py-0.5 rounded bg-white/5 text-[10px]">+0.1s</button>
                        <button onClick={() => setEditingLineId(isEditing ? null : line.id)} className="px-2 py-0.5 rounded bg-white/10 text-[10px]">{isEditing ? 'Done' : 'Edit'}</button>
                        <button onClick={() => setLines((prev) => prev.filter((_, i) => i !== lIdx))} className="text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                    {isEditing ? (
                      <div className="space-y-1.5">
                        {line.words.map((w, wIdx) => (
                          <div key={w.id} className="grid grid-cols-12 gap-1.5 text-xs">
                            <input value={w.en} onChange={(e) => updateWordField(lIdx, wIdx, 'en', e.target.value)} className="col-span-5 px-2 py-1 rounded bg-[#0a0a12] border border-white/15" />
                            <input value={w.hi} onChange={(e) => updateWordField(lIdx, wIdx, 'hi', e.target.value)} className="col-span-5 px-2 py-1 rounded bg-[#0a0a12] border border-white/15" />
                            <button onClick={() => toggleWordAlaap(lIdx, wIdx)} className={`col-span-2 py-1 rounded text-[10px] font-bold ${w.is_alaap ? 'bg-amber-500/30 text-amber-200' : 'bg-white/5 text-zinc-400'}`}>~</button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {line.words.map((w, wIdx) => (
                          <div key={w.id} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0d0d16] border border-white/10 text-xs">
                            <button onClick={() => flipWordScript(lIdx, wIdx)}>{getWordDisplayText(w, scriptMode, wIdx, lIdx)}</button>
                            <button onClick={() => toggleWordAlaap(lIdx, wIdx)} className={`text-[10px] px-1 rounded ${w.is_alaap ? 'bg-amber-500/30 text-amber-200 font-bold' : 'bg-white/5 text-zinc-500'}`}>~</button>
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

      {showExportModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#11111c] border border-white/15 p-5 space-y-4">
            <div className="flex items-center justify-between"><h2 className="text-sm font-bold">Pro Export Studio</h2><button onClick={() => setShowExportModal(false)}><X className="w-4 h-4" /></button></div>
            <div className="space-y-2.5 text-xs">
              <button onClick={handleExportWebM} disabled={exportProgress !== null} className="w-full p-3 rounded-xl bg-gradient-to-r from-fuchsia-600 to-indigo-600 font-bold flex items-center justify-between">
                <span className="flex items-center gap-2"><Film className="w-4 h-4" /> Export 9:16 Video (.WebM)</span>
                <span>{exportProgress !== null ? `${exportProgress}%` : '720×1280'}</span>
              </button>
              <button onClick={() => downloadTextFile('lipisync.srt', exportSRT(lines, scriptMode))} className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 flex items-center gap-2"><FileText className="w-4 h-4 text-amber-300" /> Download .SRT</button>
              <button onClick={() => downloadTextFile('lipisync.vtt', exportVTT(lines, scriptMode))} className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 flex items-center gap-2"><FileText className="w-4 h-4 text-sky-300" /> Download .VTT</button>
              <button onClick={() => downloadTextFile('lipisync-project.json', exportProjectJSON({ lines, scriptMode, revealMode, wordTransition, motionEffect, sizingStyle, alaapVisualEffect, latinFont, devanagariFont }), 'application/json')} className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 flex items-center gap-2"><FileJson className="w-4 h-4 text-emerald-300" /> Save Project (.JSON)</button>
              <label className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 flex items-center gap-2 cursor-pointer">
                <FolderOpen className="w-4 h-4 text-teal-300" /> Import Project (.JSON)
                <input ref={importProjectRef} type="file" accept=".json,application/json" className="hidden" onChange={handleImportProject} />
              </label>
              <button onClick={() => { navigator.clipboard.writeText(lines.map((l, li) => l.words.map((w, wi) => getWordDisplayText(w, scriptMode, wi, li)).join(' ')).join('\n')); setCopiedFlag(true); setTimeout(() => setCopiedFlag(false), 1500); }} className="w-full p-2.5 rounded-xl bg-[#19192a] border border-white/10 flex items-center gap-2">
                {copiedFlag ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-zinc-400" />} Copy Styled Lyrics
              </button>
            </div>
          </div>
        </div>
      )}

      {showEngineModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#11111c] border border-white/15 p-5 space-y-4">
            <div className="flex items-center justify-between"><h2 className="text-sm font-bold">Engine Settings</h2><button onClick={() => setShowEngineModal(false)}><X className="w-4 h-4" /></button></div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setAsrEngine('python_engine')} className={`p-2 rounded-lg border font-semibold ${asrEngine === 'python_engine' ? 'border-fuchsia-500 bg-fuchsia-500/20' : 'border-white/10 bg-[#0a0a12]'}`}>Python GPU Engine</button>
                <button onClick={() => setAsrEngine('groq_whisper')} className={`p-2 rounded-lg border font-semibold ${asrEngine === 'groq_whisper' ? 'border-fuchsia-500 bg-fuchsia-500/20' : 'border-white/10 bg-[#0a0a12]'}`}>Groq Whisper v3</button>
              </div>
              {asrEngine === 'python_engine' ? (
                <input value={engineUrl} onChange={(e) => setEngineUrl(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#0a0a12] border border-white/15" />
              ) : (
                <>
                  <select value={groqModel} onChange={(e) => setGroqModel(e.target.value)} className="w-full px-2 py-2 rounded-lg bg-[#0a0a12] border border-white/15">
                    <option value="whisper-large-v3">whisper-large-v3</option>
                    <option value="whisper-large-v3-turbo">whisper-large-v3-turbo</option>
                  </select>
                  <input type="password" value={groqKey} onChange={(e) => { setGroqKey(e.target.value); try { localStorage.setItem(GROQ_KEY_STORAGE, e.target.value); } catch {} }} placeholder="gsk_..." className="w-full px-3 py-2 rounded-lg bg-[#0a0a12] border border-white/15" />
                </>
              )}
              <div className="grid grid-cols-3 gap-2">
                <input type="password" value={geminiKey} onChange={(e) => { setGeminiKey(e.target.value); try { localStorage.setItem(GEMINI_KEY_STORAGE, e.target.value); } catch {} }} placeholder="AIza..." className="col-span-2 px-3 py-2 rounded-lg bg-[#0a0a12] border border-white/15" />
                <input value={geminiModel} onChange={(e) => { setGeminiModel(e.target.value); try { localStorage.setItem(GEMINI_MODEL_STORAGE, e.target.value); } catch {} }} className="px-2 py-2 rounded-lg bg-[#0a0a12] border border-white/15 font-mono text-[11px]" />
              </div>
            </div>
            <button onClick={() => { checkEngineHealth(engineUrl).then(() => setEngineStatus('online')).catch(() => setEngineStatus('offline')); setShowEngineModal(false); }} className="w-full py-2 rounded-lg bg-fuchsia-600 text-xs font-bold">Save & Test</button>
          </div>
        </div>
      )}
    </div>
  );
}