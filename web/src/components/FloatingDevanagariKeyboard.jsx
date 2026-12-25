import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Delete, CornerDownLeft, GripHorizontal, Sparkles } from 'lucide-react';

const VOWELS = ['अ', 'आ', 'इ', 'ई', 'उ', 'ऊ', 'ए', 'ऐ', 'ओ', 'औ', 'ऋ'];
const MATRAS = ['ा', 'ि', 'ी', 'ु', 'ू', 'े', 'ै', 'ो', 'ौ', 'ं', 'ँ', '्', 'ः', 'ऽ', '़'];
const CONSONANT_ROWS = [
  ['क', 'ख', 'ग', 'घ', 'ङ', 'च', 'छ', 'ज', 'झ', 'ञ'],
  ['ट', 'ठ', 'ड', 'ढ', 'ण', 'त', 'थ', 'द', 'ध', 'न'],
  ['प', 'फ', 'ब', 'भ', 'म', 'य', 'र', 'ल', 'व', 'श'],
  ['ष', 'स', 'ह', 'क्ष', 'त्र', 'ज्ञ', 'श्र', 'ड़', 'ढ़', 'फ़'],
];

// Fast local Bollywood/Hindi lyric dictionary for instant offline suggestions
const LOCAL_SUGGESTIONS = {
  a: ['आ', 'आज', 'आँख', 'आवाज़', 'अपना', 'अब'],
  aa: ['आ', 'आजा', 'आँखें', 'आसमान', 'आवारगी'],
  ab: ['अब', 'अभी', 'अबर'],
  ba: ['बात', 'बस', 'बरसात', 'बना', 'बादल'],
  be: ['बे', 'बेवफ़ा', 'बेचैन', 'बेशुमार'],
  ch: ['चाँद', 'चलो', 'चाहत', 'चेहरा', 'चुप'],
  d: ['दिल', 'दुनिया', 'दीवाना', 'दूर', 'दुआ', 'धड़कन'],
  di: ['दिल', 'दिन', 'दिया', 'दीवाना', 'दिखा'],
  do: ['दो', 'दोस्त', 'दोनो', 'दोर'],
  e: ['एक', 'एहसास', 'ऐ'],
  g: ['गम', 'गीत', 'गले', 'गया', 'गुल'],
  h: ['है', 'हैं', 'हम', 'हमदम', 'हवा', 'हो'],
  ha: ['हाँ', 'हम', 'हवा', 'हाथ', 'हँसी'],
  hu: ['हुआ', 'हूँ', 'हुए'],
  i: ['इश्क़', 'इंतज़ार', 'इस', 'इन'],
  j: ['जान', 'जानूँ', 'जीना', 'जहाँ', 'जुदा', 'ज़िन्दगी'],
  ja: ['जान', 'जानूँ', 'जाना', 'जाने', 'जहाँ'],
  je: ['जी', 'जीना', 'जीत', 'जैसे'],
  k: ['क्या', 'कोई', 'क्यों', 'कहानी', 'ख़्वाब', 'कभी'],
  ka: ['क्या', 'कभी', 'कल', 'कहना', 'कसम', 'काफ़ी'],
  kh: ['ख़ुशी', 'ख़्वाब', 'खोया', 'ख़ामोशी', 'खुद'],
  ki: ['कि', 'कितना', 'किसी', 'किया'],
  l: ['ले', 'लगे', 'लम्हा', 'लफ़्ज़', 'लोग'],
  m: ['मैं', 'मेरा', 'मेरी', 'मोहब्बत', 'मिलना', 'मन'],
  ma: ['मैं', 'मन', 'मगर', 'महफ़िल', 'माँ'],
  me: ['मेरा', 'मेरी', 'मेरे', 'में'],
  mu: ['मुझे', 'मुझको', 'मुस्कान', 'मुलाक़ात'],
  n: ['ना', 'नहीं', 'नज़र', 'नींद', 'नाम', 'निगाह'],
  na: ['ना', 'नहीं', 'नज़र', 'नाम', 'नया'],
  o: ['ओ', 'ओए', 'ओर'],
  oy: ['ओए', 'ओये'],
  p: ['प्यार', 'पल', 'पास', 'परदेसी', 'पागल'],
  py: ['प्यार', 'प्यारा', 'प्यारी', 'प्यास'],
  r: ['रात', 'रब', 'राह', 'रोशनी', 'रंग', 'रूठा'],
  ra: ['रात', 'राह', 'रब', 'रंग', 'रास्ता'],
  s: ['साथ', 'सपना', 'सुन', 'साँस', 'सितारे', 'सफ़र'],
  sa: ['साथ', 'साँस', 'सारा', 'सपनो', 'सफ़र'],
  sh: ['शाम', 'शायरी', 'शहर', 'शुक्रिया', 'शायद'],
  t: ['तुम', 'तेरा', 'तेरी', 'तेरे', 'तन्हा', 'तुझे'],
  te: ['तेरा', 'तेरी', 'तेरे'],
  tu: ['तुम', 'तुझे', 'तुमसे', 'तू'],
  w: ['वो', 'वक्त', 'वादा', 'वफ़ा'],
  y: ['याद', 'ये', 'यहाँ', 'यकीन', 'यार'],
  z: ['ज़िन्दगी', 'ज़माना', 'ज़ुबान', 'ज़्यादा', 'ज़ख़्म'],
};

const QUICK_PHONETIC_MAP = {
  a: 'ा', i: 'ि', u: 'ु', e: 'े', o: 'ो',
  k: 'क', g: 'ग', c: 'च', j: 'ज', t: 'त', d: 'द', n: 'न',
  p: 'प', f: 'फ', b: 'ब', m: 'म', y: 'य', r: 'र', l: 'ल',
  v: 'व', w: 'व', s: 'स', h: 'ह', z: 'ज़', q: 'क़',
};

function getLocalSuggestions(query) {
  const clean = String(query || '').trim().toLowerCase();
  if (!clean) return ['दिल', 'प्यार', 'तेरा', 'मेरा', 'जानूँ', 'याद', 'साथ', 'तुम'];
  const matches = [];
  if (LOCAL_SUGGESTIONS[clean]) matches.push(...LOCAL_SUGGESTIONS[clean]);
  for (const [k, words] of Object.entries(LOCAL_SUGGESTIONS)) {
    if (k !== clean && (k.startsWith(clean) || clean.startsWith(k))) {
      for (const w of words) {
        if (!matches.includes(w)) matches.push(w);
      }
    }
  }
  return matches.slice(0, 7);
}

export default function FloatingDevanagariKeyboard({
  open,
  value = '',
  wordLabel = '',
  onInsert,
  onReplace,
  onBackspace,
  onClose,
}) {
  const [pos, setPos] = useState({ x: null, y: null });
  const [phoneticMode, setPhoneticMode] = useState(true);
  const [romBuffer, setRomBuffer] = useState('');
  const [activeKey, setActiveKey] = useState('');
  const [onlineSuggestions, setOnlineSuggestions] = useState([]);
  const dragRef = useRef(null);
  const keyFlashRef = useRef(null);

  // Extract trailing Latin word (if user typed phonetic English inside the Hindi box)
  const trailingLatin = useMemo(() => {
    const m = String(value || '').match(/([a-zA-Z]+)$/);
    return m ? m[1] : '';
  }, [value]);

  const activeQuery = (phoneticMode && romBuffer) || trailingLatin || '';

  // Live Google Input Tools transliteration suggestions (graceful fallback to local dict)
  useEffect(() => {
    if (!open || !activeQuery) {
      setOnlineSuggestions([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const url = `https://inputtools.google.com/request?text=${encodeURIComponent(activeQuery)}&itc=hi-t-i0-und&num=6&cp=0&cs=1&ie=utf-8&oe=utf-8`;
        const resp = await fetch(url, { signal: ctrl.signal });
        if (!resp.ok) return;
        const data = await resp.json();
        const list = data?.[1]?.[0]?.[1];
        if (Array.isArray(list) && list.length) {
          setOnlineSuggestions(list);
        }
      } catch {}
    }, 120);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, activeQuery]);

  const suggestions = useMemo(() => {
    const local = getLocalSuggestions(activeQuery);
    const merged = [...onlineSuggestions];
    for (const w of local) {
      if (!merged.includes(w)) merged.push(w);
    }
    return merged.slice(0, 7);
  }, [activeQuery, onlineSuggestions]);

  // Listen to physical keyboard to flash matching keys & track phonetic buffer
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const lower = e.key.toLowerCase();
      if (/^[a-z]$/.test(lower)) {
        const mapped = QUICK_PHONETIC_MAP[lower] || lower;
        setActiveKey(mapped);
        if (phoneticMode) setRomBuffer((prev) => `${prev}${lower}`.slice(-18));
      } else if (e.key === 'Backspace') {
        setActiveKey('BACK');
        setRomBuffer((prev) => prev.slice(0, -1));
      } else if (e.key === ' ') {
        setActiveKey('SPACE');
        setRomBuffer('');
      } else if (e.key === 'Enter') {
        setRomBuffer('');
        onClose?.();
      } else {
        setActiveKey(e.key);
      }
      clearTimeout(keyFlashRef.current);
      keyFlashRef.current = setTimeout(() => setActiveKey(''), 180);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearTimeout(keyFlashRef.current);
    };
  }, [open, phoneticMode, onClose]);

  if (!open) return null;

  const startDrag = (e) => {
    const panel = e.currentTarget.closest('[data-deva-kb="1"]');
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    dragRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    const onMove = (ev) => {
      if (!dragRef.current) return;
      const nextX = Math.max(8, Math.min(window.innerWidth - rect.width - 8, ev.clientX - dragRef.current.dx));
      const nextY = Math.max(8, Math.min(window.innerHeight - rect.height - 8, ev.clientY - dragRef.current.dy));
      setPos({ x: nextX, y: nextY });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleSuggestionClick = (word) => {
    if (trailingLatin) {
      const next = String(value || '').replace(/[a-zA-Z]+$/, word);
      onReplace?.(next);
    } else {
      onReplace?.(word);
    }
    setRomBuffer('');
  };

  const keyBtnClass = (k) =>
    `min-w-[28px] h-8 px-1.5 rounded-md border text-sm font-medium transition-all select-none ${
      activeKey === k
        ? 'bg-fuchsia-500 border-fuchsia-300 text-white scale-95 shadow-lg shadow-fuchsia-500/40'
        : 'bg-[#1a1a2b] border-white/10 text-zinc-100 hover:bg-fuchsia-500/25 hover:border-fuchsia-400/50 active:scale-95'
    }`;

  const panelStyle =
    pos.x !== null && pos.y !== null
      ? { left: `${pos.x}px`, top: `${pos.y}px`, transform: 'none' }
      : { left: '50%', bottom: '16px', transform: 'translateX(-50%)' };

  return (
    <div
      data-deva-kb="1"
      style={panelStyle}
      className="fixed z-[120] w-[min(96vw,560px)] rounded-2xl bg-[#11111c]/95 backdrop-blur-xl border border-fuchsia-500/35 shadow-2xl shadow-black/70 overflow-hidden"
    >
      {/* Drag Header */}
      <div
        onPointerDown={startDrag}
        className="flex items-center justify-between px-3 py-1.5 bg-[#181829] border-b border-white/10 cursor-move select-none"
      >
        <div className="flex items-center gap-2 text-[11px] font-semibold text-zinc-200">
          <GripHorizontal className="w-3.5 h-3.5 text-zinc-400" />
          <span>Devanagari Keyboard</span>
          {wordLabel && <span className="text-fuchsia-300 font-normal truncate max-w-[140px]">• {wordLabel}</span>}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              setPhoneticMode((v) => !v);
            }}
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
              phoneticMode
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                : 'bg-white/5 border-white/15 text-zinc-400'
            }`}
          >
            {phoneticMode ? 'Suggestions: ON' : 'Suggestions: OFF'}
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onClose?.();
            }}
            className="text-zinc-400 hover:text-white p-0.5"
            aria-label="Close Devanagari keyboard"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Auto-Suggestions Bar */}
      <div className="flex items-center gap-1.5 px-2.5 py-2 bg-[#0d0d16] border-b border-white/10 overflow-x-auto no-scrollbar">
        <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
        {activeQuery && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-zinc-400 font-mono shrink-0">
            {activeQuery} →
          </span>
        )}
        {suggestions.map((word) => (
          <button
            key={word}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleSuggestionClick(word);
            }}
            className="px-2.5 py-1 rounded-full bg-fuchsia-500/15 hover:bg-fuchsia-500/35 border border-fuchsia-400/30 text-xs text-fuchsia-100 whitespace-nowrap shrink-0 transition"
          >
            {word}
          </button>
        ))}
      </div>

      {/* Key Rows */}
      <div className="p-2 space-y-1.5">
        {/* Vowels */}
        <div className="flex flex-wrap justify-center gap-1">
          {VOWELS.map((k) => (
            <button
              key={k}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onInsert?.(k);
              }}
              className={keyBtnClass(k)}
            >
              {k}
            </button>
          ))}
        </div>

        {/* Matras */}
        <div className="flex flex-wrap justify-center gap-1">
          {MATRAS.map((k) => (
            <button
              key={k}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onInsert?.(k);
              }}
              className={`${keyBtnClass(k)} text-amber-200`}
            >
              ◌{k}
            </button>
          ))}
        </div>

        {/* Consonants */}
        {CONSONANT_ROWS.map((row, ri) => (
          <div key={ri} className="flex flex-wrap justify-center gap-1">
            {row.map((k) => (
              <button
                key={k}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onInsert?.(k);
                }}
                className={keyBtnClass(k)}
              >
                {k}
              </button>
            ))}
          </div>
        ))}

        {/* Action Row */}
        <div className="flex items-center justify-center gap-1.5 pt-1">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onBackspace?.();
            }}
            className={`px-3 h-8 rounded-md border flex items-center gap-1 text-xs font-semibold ${
              activeKey === 'BACK'
                ? 'bg-red-500 border-red-300 text-white'
                : 'bg-[#1f1a28] border-white/10 text-red-200 hover:bg-red-500/20'
            }`}
          >
            <Delete className="w-3.5 h-3.5" /> Backspace
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onInsert?.(' ');
              setRomBuffer('');
            }}
            className={`flex-1 max-w-[200px] h-8 rounded-md border text-xs font-semibold ${
              activeKey === 'SPACE'
                ? 'bg-fuchsia-500 border-fuchsia-300 text-white'
                : 'bg-[#1a1a2b] border-white/10 text-zinc-200 hover:bg-white/10'
            }`}
          >
            Space
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              setRomBuffer('');
              onClose?.();
            }}
            className="px-3 h-8 rounded-md bg-fuchsia-600 hover:bg-fuchsia-500 text-white flex items-center gap-1 text-xs font-bold"
          >
            <CornerDownLeft className="w-3.5 h-3.5" /> Done
          </button>
        </div>
      </div>
    </div>
  );
}