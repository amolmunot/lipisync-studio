const loadedFonts = new Set();

export function loadGoogleFont(fontName) {
  if (!fontName || typeof document === 'undefined') return;
  const clean = String(fontName).trim();
  if (!clean || loadedFonts.has(clean)) return;
  loadedFonts.add(clean);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(clean)}:wght@400;600;700;800;900&display=swap`;
  document.head.appendChild(link);
}

export const LATIN_FONTS = [
  'Playfair Display', 'Montserrat', 'Poppins', 'Cinzel', 'Cormorant Garamond',
  'Space Grotesk', 'Bebas Neue', 'DM Sans', 'Inter', 'Lora', 'Outfit', 'Syne',
];

export const DEVANAGARI_FONTS = [
  'Rozha One', 'Tiro Devanagari Hindi', 'Yatra One', 'Hind', 'Noto Sans Devanagari',
  'Khand', 'Laila', 'Martel', 'Mukta', 'Teko',
];

export const FONT_PAIRS = [
  { id: 'editorial_romance', name: 'Editorial Romance', latin: 'Playfair Display', devanagari: 'Rozha One', vibe: 'Poetic Bollywood' },
  { id: 'modern_reel', name: 'Modern Reel', latin: 'Montserrat', devanagari: 'Hind', vibe: 'Clean IG Creator' },
  { id: 'royal_cinema', name: 'Royal Cinema', latin: 'Cinzel', devanagari: 'Tiro Devanagari Hindi', vibe: 'Classical Alaap' },
  { id: 'street_hype', name: 'Street Hype', latin: 'Bebas Neue', devanagari: 'Khand', vibe: 'Punchy CapCut' },
  { id: 'soft_lofi', name: 'Soft Lo-Fi', latin: 'DM Sans', devanagari: 'Mukta', vibe: 'Rainy Night' },
];

export const TEMPLATES = [
  {
    id: 'ig_alaap_gold',
    name: 'Golden Alaap Reel',
    badge: 'Instagram',
    category: 'instagram',
    scriptMode: 'mix',
    revealMode: 'buildup_highlight',
    wordTransition: 'smooth_rise',
    motionEffect: 'none',
    sizingStyle: 'en_small_hi_big',
    alaapVisualEffect: 'ethereal_bloom',
    fontPairId: 'editorial_romance',
    primaryColor: '#ffffff',
    accentColor: '#fbbf24',
    pillBg: 'transparent',
    strokeWidth: 0,
    shadowBlur: 18,
  },
  {
    id: 'filmora_cinema',
    name: 'Cinematic Lyric Bars',
    badge: 'Filmora',
    category: 'filmora',
    scriptMode: 'alternate_line',
    revealMode: 'karaoke_line',
    wordTransition: 'fade',
    motionEffect: 'float',
    sizingStyle: 'hero_emphasizer',
    alaapVisualEffect: 'golden_shimmer',
    fontPairId: 'royal_cinema',
    primaryColor: '#f8fafc',
    accentColor: '#f59e0b',
    pillBg: 'transparent',
    strokeWidth: 0.5,
    shadowBlur: 20,
  },
  {
    id: 'capcut_bubble',
    name: 'Hinglish Pop Pill',
    badge: 'CapCut',
    category: 'capcut',
    scriptMode: 'random_mix',
    revealMode: 'word_pop',
    wordTransition: 'pop_bounce',
    motionEffect: 'pulse',
    sizingStyle: 'last_word_bigger',
    alaapVisualEffect: 'neon_pulse',
    fontPairId: 'street_hype',
    primaryColor: '#ffffff',
    accentColor: '#000000',
    pillBg: '#facc15',
    strokeWidth: 1,
    shadowBlur: 10,
  },
  {
    id: 'sig_rain_echo',
    name: 'Late Night Dual Echo',
    badge: 'Signature',
    category: 'signature',
    scriptMode: 'alaap_focus',
    revealMode: 'dual_script_echo',
    wordTransition: 'slide_left',
    motionEffect: 'drift',
    sizingStyle: 'crescendo',
    alaapVisualEffect: 'ethereal_bloom',
    fontPairId: 'soft_lofi',
    primaryColor: '#e4e4e7',
    accentColor: '#f472b6',
    pillBg: 'transparent',
    strokeWidth: 0,
    shadowBlur: 14,
  },
];

export const SCRIPT_MODES = [
  { id: 'mix', name: 'Smart EN + हिंदी Mix', desc: 'Hero & emotional words in हिंदी, setup words in English' },
  { id: 'random_mix', name: 'Editorial Random Blend', desc: 'Editorial blend of Roman Hinglish & Devanagari' },
  { id: 'alternate_word', name: 'Alternate Words', desc: 'Alternates EN and हिंदी word by word' },
  { id: 'alternate_line', name: 'Alternate Lines', desc: 'Alternates full lines between EN and हिंदी' },
  { id: 'alaap_focus', name: 'Alaap Focus', desc: 'Setup lyrics in Hinglish, held Alaap notes in हिंदी' },
  { id: 'english', name: 'Roman / English Only', desc: '100% natural Romanized Hinglish / English' },
  { id: 'devanagari', name: 'Devanagari (हिंदी) Only', desc: '100% crisp Hindi Devanagari script' },
];

export const REVEAL_MODES = [
  { id: 'buildup_highlight', name: 'Buildup + Highlight' },
  { id: 'word_buildup', name: 'Word Buildup' },
  { id: 'word_pop', name: 'Word Pop' },
  { id: 'karaoke_line', name: 'Karaoke Line' },
  { id: 'dual_script_echo', name: 'Dual Script Echo' },
  { id: 'typewriter', name: 'Typewriter' },
];

export const WORD_TRANSITIONS = [
  { id: 'smooth_rise', name: 'Smooth Rise' },
  { id: 'pop_bounce', name: 'Pop Bounce' },
  { id: 'slide_left', name: 'Slide Left' },
  { id: 'fade', name: 'Soft Fade' },
];

export const MOTION_EFFECTS = [
  { id: 'none', name: 'None' },
  { id: 'float', name: 'Float' },
  { id: 'pulse', name: 'Pulse' },
  { id: 'drift', name: 'Drift' },
];

export const SIZING_STYLES = [
  { id: 'en_small_hi_big', name: 'EN Small / हिं Big' },
  { id: 'en_big_hi_small', name: 'EN Big / हिं Small' },
  { id: 'hero_emphasizer', name: 'Hero Emphasis' },
  { id: 'last_word_bigger', name: 'Last Word Big' },
  { id: 'crescendo', name: 'Crescendo' },
  { id: 'top_big_bottom_small', name: 'Top Big' },
  { id: 'random_editorial', name: 'Editorial Mix' },
  { id: 'uniform', name: 'Uniform' },
];

export const ALAAP_VISUAL_EFFECTS = [
  { id: 'ethereal_bloom', name: 'Ethereal Bloom' },
  { id: 'golden_shimmer', name: 'Golden Shimmer' },
  { id: 'neon_pulse', name: 'Neon Pulse' },
  { id: 'off', name: 'Off' },
];
