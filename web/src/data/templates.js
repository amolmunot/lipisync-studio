export const LATIN_FONTS = [
  'Playfair Display', 'Montserrat', 'Poppins', 'Caveat', 'Cinzel', 'Cormorant Garamond',
  'DM Serif Display', 'Libre Baskerville', 'Lora', 'Merriweather', 'Bebas Neue', 'Oswald',
  'Anton', 'Archivo Black', 'Syne', 'Space Grotesk', 'Plus Jakarta Sans', 'Outfit',
  'Inter', 'Manrope', 'Raleway', 'Quicksand', 'Josefin Sans', 'Comfortaa',
  'Dancing Script', 'Pacifico', 'Satisfy', 'Great Vibes', 'Sacramento', 'Shadows Into Light',
  'Indie Flower', 'Permanent Marker', 'Amatic SC', 'Fredoka', 'Righteous', 'Lobster',
  'Abril Fatface', 'Bodoni Moda', 'Fraunces', 'Instrument Serif', 'Crimson Pro', 'Spectral'
];

export const DEVANAGARI_FONTS = [
  'Rozha One', 'Yatra One', 'Kalam', 'Noto Sans Devanagari', 'Noto Serif Devanagari',
  'Tiro Devanagari Hindi', 'Tiro Devanagari Marathi', 'Tiro Devanagari Sanskrit',
  'Poppins', 'Hind', 'Teko', 'Khand', 'Rajdhani', 'Mukta', 'Martel', 'Martel Sans',
  'Anek Devanagari', 'Baloo 2', 'Glegoo', 'Gotu', 'Laila', 'Modak', 'Pragati Narrow',
  'Sahitya', 'Sura', 'Vesper Libre', 'Amita', 'Arya', 'Asar', 'Biryani', 'Cambay',
  'Dekko', 'Eczar', 'Halant', 'Inknut Antiqua', 'Jaldi', 'Karma', 'Kurale', 'Palanquin',
  'Rhodium Libre', 'Sarala', 'Sumana', 'Tillana'
];

const loadedFonts = new Set([
  'Caveat', 'Kalam', 'Montserrat', 'Noto Sans Devanagari',
  'Playfair Display', 'Poppins', 'Rozha One', 'Yatra One'
]);

export function loadGoogleFont(fontName) {
  const clean = (fontName || '').trim();
  if (!clean || loadedFonts.has(clean) || typeof document === 'undefined') return;
  loadedFonts.add(clean);
  const encoded = encodeURIComponent(clean).replace(/%20/g, '+');
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,600;0,700;0,800;1,600&display=swap`;
  document.head.appendChild(link);
}

export const FONT_PAIRS = [
  { id: 'editorial_romance', name: 'Editorial Romance', latin: 'Playfair Display', devanagari: 'Rozha One', vibe: 'Bollywood / Sad / Poetic' },
  { id: 'modern_pop', name: 'Modern Reels Pop', latin: 'Montserrat', devanagari: 'Poppins', vibe: 'Viral IG Reels / Clean' },
  { id: 'handwritten_diary', name: 'Handwritten Diary', latin: 'Caveat', devanagari: 'Kalam', vibe: 'Indie / Lo-Fi / Aesthetic' },
  { id: 'bollywood_cinema', name: 'Bollywood Poster', latin: 'Playfair Display', devanagari: 'Yatra One', vibe: 'Classic Cinema / Drama' },
  { id: 'street_hype', name: 'Desi Hip-Hop Hype', latin: 'Bebas Neue', devanagari: 'Teko', vibe: 'Rap / Trap / High Energy' },
  { id: 'minimal_indie', name: 'Minimalist Sans', latin: 'Poppins', devanagari: 'Noto Sans Devanagari', vibe: 'Crisp / Broadcast / Edits' },
  { id: 'royal_shayari', name: 'Royal Ghazals & Shayari', latin: 'Cormorant Garamond', devanagari: 'Tiro Devanagari Hindi', vibe: 'Sufi / Classical / Velvet' },
  { id: 'retro_lofi', name: 'Retro Vinyl Lo-Fi', latin: 'Fraunces', devanagari: 'Eczar', vibe: 'Warm / Nostalgic / Slowed+Reverb' },
];

export const TEMPLATES = [
  {
    id: 'lipisync_signature',
    name: 'LipiSync Signature Mix',
    badge: 'SIGNATURE',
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
    id: 'ig_edits_karaoke',
    name: 'IG Edits Karaoke Pill',
    badge: 'IG EDITS',
    scriptMode: 'hinglish',
    revealMode: 'buildup_highlight',
    wordTransition: 'elastic_pop',
    motionEffect: 'none',
    sizingStyle: 'uniform',
    alaapVisualEffect: 'letter_stretch',
    fontPairId: 'modern_pop',
    primaryColor: '#ffffff',
    accentColor: '#000000',
    pillBg: '#facc15',
    strokeWidth: 0,
    shadowBlur: 10,
  },
  {
    id: 'ig_classic_pill',
    name: 'IG Classic Pill',
    badge: 'INSTAGRAM',
    scriptMode: 'hinglish',
    revealMode: 'karaoke_line',
    wordTransition: 'silk_fade',
    motionEffect: 'none',
    sizingStyle: 'uniform',
    alaapVisualEffect: 'ethereal_bloom',
    fontPairId: 'minimal_indie',
    primaryColor: '#ffffff',
    accentColor: '#f472b6',
    pillBg: 'rgba(0,0,0,0.72)',
    strokeWidth: 0,
    shadowBlur: 8,
  },
  {
    id: 'ig_neon_alaap',
    name: 'IG Neon Alaap Glow',
    badge: 'INSTAGRAM',
    scriptMode: 'mix',
    revealMode: 'word_buildup',
    wordTransition: 'blur_dissolve',
    motionEffect: 'neon_pulse',
    sizingStyle: 'last_word_bigger',
    alaapVisualEffect: 'aura_pulse',
    fontPairId: 'handwritten_diary',
    primaryColor: '#fde68a',
    accentColor: '#f472b6',
    pillBg: 'transparent',
    strokeWidth: 0,
    shadowBlur: 24,
  },
  {
    id: 'filmora_active_pop',
    name: 'Filmora Active Pop',
    badge: 'FILMORA',
    scriptMode: 'hinglish',
    revealMode: 'word_pop',
    wordTransition: 'elastic_pop',
    motionEffect: 'none',
    sizingStyle: 'hero_emphasizer',
    alaapVisualEffect: 'golden_shimmer',
    fontPairId: 'modern_pop',
    primaryColor: '#ffffff',
    accentColor: '#38bdf8',
    pillBg: 'transparent',
    strokeWidth: 2,
    shadowBlur: 14,
  },
  {
    id: 'capcut_viral_dual',
    name: 'CapCut Viral Dual-Line',
    badge: 'CAPCUT',
    scriptMode: 'mix',
    revealMode: 'buildup_highlight',
    wordTransition: 'mask_wipe_up',
    motionEffect: 'none',
    sizingStyle: 'top_big_bottom_small',
    alaapVisualEffect: 'letter_stretch',
    fontPairId: 'modern_pop',
    primaryColor: '#ffffff',
    accentColor: '#4ade80',
    pillBg: 'transparent',
    strokeWidth: 2,
    shadowBlur: 16,
  },
  {
    id: 'premiere_cinema',
    name: 'Premiere Cinema Bar',
    badge: 'PREMIERE',
    scriptMode: 'devanagari',
    revealMode: 'karaoke_line',
    wordTransition: 'silk_fade',
    motionEffect: 'none',
    sizingStyle: 'uniform',
    alaapVisualEffect: 'ethereal_bloom',
    fontPairId: 'minimal_indie',
    primaryColor: '#f8fafc',
    accentColor: '#fde047',
    pillBg: 'rgba(10,10,16,0.82)',
    strokeWidth: 0,
    shadowBlur: 4,
  },
  {
    id: 'bollywood_shayari',
    name: 'Shayari Wobble Scrapbook',
    badge: 'AESTHETIC',
    scriptMode: 'mix',
    revealMode: 'word_buildup',
    wordTransition: 'glide_right',
    motionEffect: 'wobble',
    sizingStyle: 'en_small_hi_big',
    alaapVisualEffect: 'golden_shimmer',
    fontPairId: 'bollywood_cinema',
    primaryColor: '#fffbeb',
    accentColor: '#fb7185',
    pillBg: 'transparent',
    strokeWidth: 0,
    shadowBlur: 20,
  },
];

export const REVEAL_MODES = [
  { id: 'buildup_highlight', name: 'Build-Up + Highlight' },
  { id: 'word_buildup', name: 'Word-by-Word Build' },
  { id: 'word_pop', name: 'Single Word Pop' },
  { id: 'karaoke_line', name: 'Full Line Karaoke' },
  { id: 'typewriter', name: 'Typewriter Flow' },
  { id: 'dual_script_echo', name: 'Dual-Script Stack' },
];

export const WORD_TRANSITIONS = [
  { id: 'smooth_rise', name: 'Smooth Rise' },
  { id: 'silk_fade', name: 'Silk Fade' },
  { id: 'blur_dissolve', name: 'Blur Dissolve' },
  { id: 'elastic_pop', name: 'Elastic Pop' },
  { id: 'mask_wipe_up', name: 'Mask Wipe Up' },
  { id: 'glide_right', name: 'Glide Right' },
  { id: 'flip_3d', name: '3D Flip' },
];

export const MOTION_EFFECTS = [
  { id: 'none', name: 'None (Static)' },
  { id: 'wobble', name: 'Wobble' },
  { id: 'lofi_float', name: 'Lo-Fi Float' },
  { id: 'neon_pulse', name: 'Neon Pulse' },
  { id: 'heartbeat', name: 'Heartbeat' },
];

export const SIZING_STYLES = [
  { id: 'en_small_hi_big', name: 'EN Small / हिंदी Big' },
  { id: 'en_big_hi_small', name: 'EN Big / हिंदी Small' },
  { id: 'uniform', name: 'Uniform Clean' },
  { id: 'top_big_bottom_small', name: 'Top Big / Bottom Small' },
  { id: 'last_word_bigger', name: 'Last Word / Alaap Big' },
  { id: 'crescendo', name: 'Crescendo Scale' },
  { id: 'hero_emphasizer', name: 'Hero Emphasizer' },
  { id: 'random_editorial', name: 'Random Big & Small' },
];

export const ALAAP_VISUAL_EFFECTS = [
  { id: 'ethereal_bloom', name: 'Ethereal Bloom' },
  { id: 'letter_stretch', name: 'Slow Letter-Stretch' },
  { id: 'golden_shimmer', name: 'Golden Shimmer' },
  { id: 'aura_pulse', name: 'Aura Halo Pulse' },
  { id: 'off', name: 'Off (Text Only)' },
];

export const SCRIPT_MODES = [
  { id: 'mix', name: 'Smart Mix (EN + हिंदी)' },
  { id: 'hinglish', name: 'Hinglish Only (Roman)' },
  { id: 'devanagari', name: 'Devanagari Only (हिंदी)' },
  { id: 'random_mix', name: 'Random Mix (Hinglish / हिंदी)' },
  { id: 'alternate_words', name: 'Alternate Words (EN / हिंदी)' },
  { id: 'alternate_lines', name: 'Alternate Lines (EN / हिंदी)' },
  { id: 'alaap_devanagari', name: 'Hinglish + Alaap in हिंदी' },
];