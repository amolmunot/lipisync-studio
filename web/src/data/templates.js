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
  'Abril Fatface', 'Oswald', 'Plus Jakarta Sans', 'Bodoni Moda',
];

export const DEVANAGARI_FONTS = [
  'Rozha One', 'Tiro Devanagari Hindi', 'Yatra One', 'Hind', 'Noto Sans Devanagari',
  'Khand', 'Laila', 'Martel', 'Mukta', 'Teko', 'Kalam', 'Gotu', 'Modak',
];

export const FONT_PAIRS = [
  { id: 'editorial_romance', name: 'Editorial Romance', latin: 'Playfair Display', devanagari: 'Rozha One', vibe: 'Poetic Bollywood' },
  { id: 'modern_reel', name: 'Modern Reel', latin: 'Montserrat', devanagari: 'Hind', vibe: 'Clean IG Creator' },
  { id: 'royal_cinema', name: 'Royal Cinema', latin: 'Cinzel', devanagari: 'Tiro Devanagari Hindi', vibe: 'Classical Alaap' },
  { id: 'street_hype', name: 'Street Hype', latin: 'Bebas Neue', devanagari: 'Khand', vibe: 'Punchy CapCut' },
  { id: 'soft_lofi', name: 'Soft Lo-Fi', latin: 'DM Sans', devanagari: 'Mukta', vibe: 'Rainy Night' },
  { id: 'handwritten_diary', name: 'Handwritten Diary', latin: 'Cormorant Garamond', devanagari: 'Kalam', vibe: 'Acoustic Indie' },
];

export const TEMPLATES = [
  {
    id: 'ig_alaap_gold', name: 'Golden Alaap Reel', badge: 'Instagram', category: 'instagram',
    scriptMode: 'mix', revealMode: 'buildup_highlight', wordTransition: 'smooth_rise',
    motionEffect: 'none', sizingStyle: 'en_small_hi_big', alaapVisualEffect: 'ethereal_bloom',
    fontPairId: 'editorial_romance', primaryColor: '#ffffff', accentColor: '#fbbf24',
    pillBg: 'transparent', strokeWidth: 0, shadowBlur: 18,
  },
  {
    id: 'ig_midnight_silk', name: 'Midnight Silk', badge: 'Instagram', category: 'instagram',
    scriptMode: 'alaap_focus', revealMode: 'buildup_highlight', wordTransition: 'blur_in',
    motionEffect: 'float', sizingStyle: 'crescendo', alaapVisualEffect: 'silk_breathe',
    fontPairId: 'handwritten_diary', primaryColor: '#f4f4f5', accentColor: '#f9a8d4',
    pillBg: 'transparent', strokeWidth: 0, shadowBlur: 22,
  },
  {
    id: 'filmora_cinema', name: 'Cinematic Lyric Bars', badge: 'Filmora', category: 'filmora',
    scriptMode: 'alternate_line', revealMode: 'karaoke_line', wordTransition: 'fade',
    motionEffect: 'float', sizingStyle: 'hero_emphasizer', alaapVisualEffect: 'golden_shimmer',
    fontPairId: 'royal_cinema', primaryColor: '#f8fafc', accentColor: '#f59e0b',
    pillBg: 'transparent', strokeWidth: 0.5, shadowBlur: 20,
  },
  {
    id: 'filmora_trailer_bold', name: 'Epic Trailer Bold', badge: 'Filmora', category: 'filmora',
    scriptMode: 'mix', revealMode: 'word_buildup', wordTransition: 'flip_up',
    motionEffect: 'none', sizingStyle: 'top_big_bottom_small', alaapVisualEffect: 'golden_shimmer',
    fontPairId: 'royal_cinema', primaryColor: '#ffffff', accentColor: '#38bdf8',
    pillBg: 'transparent', strokeWidth: 1, shadowBlur: 24,
  },
  {
    id: 'capcut_bubble', name: 'Hinglish Pop Pill', badge: 'CapCut', category: 'capcut',
    scriptMode: 'random_mix', revealMode: 'word_pop', wordTransition: 'pop_bounce',
    motionEffect: 'pulse', sizingStyle: 'last_word_bigger', alaapVisualEffect: 'neon_pulse',
    fontPairId: 'street_hype', primaryColor: '#ffffff', accentColor: '#000000',
    pillBg: '#facc15', strokeWidth: 1, shadowBlur: 10,
  },
  {
    id: 'capcut_neon_beat', name: 'Neon Beat Drop', badge: 'CapCut', category: 'capcut',
    scriptMode: 'alternate_word', revealMode: 'word_pop', wordTransition: 'pop_bounce',
    motionEffect: 'wave', sizingStyle: 'random_editorial', alaapVisualEffect: 'neon_pulse',
    fontPairId: 'modern_reel', primaryColor: '#ffffff', accentColor: '#f472b6',
    pillBg: '#1e1b4b', strokeWidth: 1.5, shadowBlur: 16,
  },
  {
    id: 'sig_rain_echo', name: 'Late Night Dual Echo', badge: 'Signature', category: 'signature',
    scriptMode: 'alaap_focus', revealMode: 'dual_script_echo', wordTransition: 'slide_left',
    motionEffect: 'drift', sizingStyle: 'crescendo', alaapVisualEffect: 'ethereal_bloom',
    fontPairId: 'soft_lofi', primaryColor: '#e4e4e7', accentColor: '#f472b6',
    pillBg: 'transparent', strokeWidth: 0, shadowBlur: 14,
  },
  {
    id: 'sig_sufi_gold', name: 'Sufi Mehfil Gold', badge: 'Signature', category: 'signature',
    scriptMode: 'devanagari', revealMode: 'karaoke_line', wordTransition: 'blur_in',
    motionEffect: 'float', sizingStyle: 'hero_emphasizer', alaapVisualEffect: 'ethereal_bloom',
    fontPairId: 'editorial_romance', primaryColor: '#fef3c7', accentColor: '#fbbf24',
    pillBg: 'transparent', strokeWidth: 0, shadowBlur: 26,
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
  { id: 'blur_in', name: 'Cinematic Blur' },
  { id: 'flip_up', name: '3D Flip Up' },
];

export const MOTION_EFFECTS = [
  { id: 'none', name: 'None' },
  { id: 'float', name: 'Float' },
  { id: 'pulse', name: 'Pulse' },
  { id: 'drift', name: 'Drift' },
  { id: 'wave', name: 'Gentle Wave' },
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
  { id: 'silk_breathe', name: 'Silk Breathe' },
  { id: 'off', name: 'Off' },
];
