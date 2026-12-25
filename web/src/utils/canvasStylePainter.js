// web/src/utils/canvasStylePainter.js
// Native High-DPI Canvas 2D Production Renderer
// Mirrors CaptionRenderer.jsx, StageOverlays.jsx, captionEffects.css, and megaTemplates.js
// with exact millisecond-driven animations, glows, gradients, filters, and layouts.

const DEVA_RX = /[\u0900-\u097F]/;

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t) {
  const u = clamp01(t);
  return 1 - Math.pow(1 - u, 3);
}

function easeOutQuint(t) {
  const u = clamp01(t);
  return 1 - Math.pow(1 - u, 5);
}

function easeOutBack(t, overshoot = 1.70158) {
  const u = clamp01(t);
  return 1 + (overshoot + 1) * Math.pow(u - 1, 3) + overshoot * Math.pow(u - 1, 2);
}

function easeInOutSine(t) {
  return -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;
}

function drawRoundedRect(ctx, x, y, w, h, r = 10) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function parseColorList(str) {
  if (typeof str !== 'string') return [];
  return str.match(/rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}/g) || [];
}

function parseCssPx(val, fallback = 0) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val !== 'string') return fallback;
  const m = val.match(/-?[\d.]+/);
  return m ? Number(m[0]) : fallback;
}

function parsePadding(paddingStr, s) {
  if (!paddingStr || typeof paddingStr !== 'string') {
    return { top: 6 * s, right: 10 * s, bottom: 6 * s, left: 10 * s };
  }
  const parts = paddingStr.trim().split(/\s+/).map((p) => parseCssPx(p, 0) * s);
  if (parts.length === 1) return { top: parts[0], right: parts[0], bottom: parts[0], left: parts[0] };
  if (parts.length === 2) return { top: parts[0], right: parts[1], bottom: parts[0], left: parts[1] };
  if (parts.length === 3) return { top: parts[0], right: parts[1], bottom: parts[2], left: parts[1] };
  return { top: parts[0], right: parts[1], bottom: parts[2], left: parts[3] };
}

function parseBorder(borderStr, s) {
  if (!borderStr || borderStr === 'none') return null;
  const m = String(borderStr).match(/([\d.]+)px\s+(?:solid|dashed)\s+(.+)/i);
  if (!m) return null;
  return { width: Number(m[1]) * s, color: m[2].trim() };
}

function parseBoxShadows(shadowStr, s) {
  if (!shadowStr || shadowStr === 'none') return [];
  // Split top-level commas not inside parentheses
  const parts = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < shadowStr.length; i++) {
    const ch = shadowStr[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());

  const out = [];
  for (const part of parts) {
    if (/^inset\b/i.test(part)) continue;
    const colorMatch = part.match(/rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}/);
    const color = colorMatch ? colorMatch[0] : 'rgba(0,0,0,0.5)';
    const stripped = part.replace(color, '').trim();
    const nums = stripped.split(/\s+/).map((n) => parseCssPx(n, 0));
    out.push({
      ox: (nums[0] || 0) * s,
      oy: (nums[1] || 0) * s,
      blur: (nums[2] || 0) * s,
      spread: (nums[3] || 0) * s,
      color,
    });
  }
  return out;
}

function makeFillStyle(ctx, value, x, y, w, h, fallback = 'rgba(18,18,28,0.72)') {
  if (!value || value === 'transparent') return null;
  if (typeof value !== 'string' || !value.includes('gradient(')) return value;
  const colors = parseColorList(value);
  if (colors.length < 2) return fallback;
  const g = value.includes('180deg')
    ? ctx.createLinearGradient(x, y, x, y + h)
    : ctx.createLinearGradient(x, y, x + w, y + h);
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
  return g;
}

function applyWordCase(text, textCase) {
  const s = String(text || '');
  if (textCase === 'upper') return s.toUpperCase();
  if (textCase === 'lower') return s.toLowerCase();
  if (textCase === 'title') {
    return s.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return s;
}

function computeScale(word, idx, total, isDeva, sizingStyle, bilingualStackMode) {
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
}

function getWordText(word, scriptMode, wIdx, lIdx) {
  const en = word.en || word.raw || word.hi || '';
  const hi = word.hi || word.raw || word.en || '';
  switch (scriptMode) {
    case 'english':
    case 'hinglish':
      return en;
    case 'devanagari':
      return hi;
    case 'alternate_line':
      return lIdx % 2 === 0 ? en : hi;
    case 'alternate_word':
      return wIdx % 2 === 0 ? en : hi;
    case 'alaap_focus':
      return word.is_alaap ? hi : en;
    case 'random_mix':
      return (wIdx + lIdx) % 2 === 0 ? hi : en;
    case 'mix':
    default:
      return word.script === 'hi' ? hi : en;
  }
}

function evalEntranceTransform(wordTransition, revealMode, isActive, age, durSec, s) {
  const state = {
    opacity: 1,
    tx: 0,
    ty: 0,
    scaleX: 1,
    scaleY: 1,
    rotRad: 0,
    blurPx: 0,
    brightness: 1,
    curtainFrac: 1,
    letterSpacingDelta: 0,
  };

  if (durSec <= 0.001) return state;
  const p = clamp01(age / durSec);

  if (p < 1) {
    switch (wordTransition) {
      case 'smooth_rise': {
        const e = easeOutQuint(p);
        state.opacity = e;
        state.ty = (1 - e) * 14 * s;
        break;
      }
      case 'snap_pop': {
        const e = easeOutBack(p, 1.8);
        state.opacity = clamp01(p * 2.2);
        const sc = 0.68 + 0.32 * e;
        state.scaleX = sc;
        state.scaleY = sc;
        break;
      }
      case 'whip_tilt': {
        const e = easeOutCubic(p);
        state.opacity = e;
        state.tx = (1 - e) * -10 * s;
        state.ty = (1 - e) * 8 * s;
        state.rotRad = ((1 - e) * -6 * Math.PI) / 180;
        const sc = 0.9 + 0.1 * e;
        state.scaleX = sc;
        state.scaleY = sc;
        break;
      }
      case 'magnetic_kerning': {
        const e = easeOutQuint(p);
        state.opacity = e;
        state.letterSpacingDelta = (1 - e) * -0.18;
        const sc = 0.94 + 0.06 * e;
        state.scaleX = sc;
        state.scaleY = sc;
        break;
      }
      case 'elastic_pop': {
        const e = easeOutBack(p, 2.2);
        state.opacity = clamp01(p * 2);
        const sc = 0.5 + 0.5 * e;
        state.scaleX = sc;
        state.scaleY = sc;
        state.ty = (1 - easeOutCubic(p)) * 10 * s;
        break;
      }
      case 'blur_focus': {
        const e = easeOutCubic(p);
        state.opacity = e;
        state.blurPx = (1 - e) * 10 * s;
        const sc = 1.06 - 0.06 * e;
        state.scaleX = sc;
        state.scaleY = sc;
        break;
      }
      case 'ink_dissolve': {
        const e = easeOutCubic(p);
        state.opacity = e;
        state.blurPx = (1 - e) * 12 * s;
        break;
      }
      case 'glitch_snap': {
        if (p < 0.35) {
          state.opacity = 0.35;
          state.tx = -4 * s;
          state.ty = 2 * s;
        } else if (p < 0.7) {
          state.opacity = 1;
          state.tx = 3 * s;
          state.ty = -2 * s;
        } else {
          state.opacity = 1;
          state.tx = -2 * s;
          state.ty = 1 * s;
        }
        break;
      }
      case 'split_curtain': {
        const e = easeOutCubic(p);
        state.curtainFrac = e;
        state.opacity = 0.4 + 0.6 * e;
        break;
      }
      case 'glow_rise': {
        const e = easeOutCubic(p);
        state.opacity = e;
        state.ty = (1 - e) * 10 * s;
        state.brightness = 1.8 - 0.8 * e;
        break;
      }
      case 'cinematic_drift': {
        const e = easeOutQuint(p);
        state.opacity = e;
        state.tx = (1 - e) * -18 * s;
        state.ty = (1 - e) * 8 * s;
        const sc = 1.08 - 0.08 * e;
        state.scaleX = sc;
        state.scaleY = sc;
        state.blurPx = (1 - e) * 7 * s;
        break;
      }
      case 'film_fade': {
        const e = easeOutCubic(p);
        state.opacity = e;
        state.ty = (1 - e) * 5 * s;
        const sc = 1.04 - 0.04 * e;
        state.scaleX = sc;
        state.scaleY = sc;
        state.blurPx = (1 - e) * 5 * s;
        break;
      }
      case 'cozy_float': {
        const e = easeOutBack(p, 1.1);
        state.opacity = clamp01(p * 1.4);
        state.ty = (1 - e) * 14 * s;
        state.rotRad = ((1 - easeOutCubic(p)) * -1 * Math.PI) / 180;
        const sc = 0.96 + 0.04 * e;
        state.scaleX = sc;
        state.scaleY = sc;
        state.blurPx = (1 - easeOutCubic(p)) * 4 * s;
        break;
      }
      case 'candle_glow': {
        const e = easeOutQuint(p);
        state.opacity = e;
        state.ty = (1 - e) * 7 * s;
        const sc = 0.92 + 0.08 * e;
        state.scaleX = sc;
        state.scaleY = sc;
        state.blurPx = (1 - e) * 5 * s;
        state.brightness = 1.8 - 0.8 * e;
        break;
      }
      default:
        break;
    }
  }

  // Reveal-mode overrides
  if (revealMode === 'kinetic_slam' && isActive && p < 1) {
    const e = easeOutBack(p, 2.0);
    state.ty += (1 - e) * -14 * s;
    const slamSc = 1.35 - 0.35 * e;
    state.scaleX *= slamSc;
    state.scaleY *= slamSc;
    state.blurPx = Math.max(state.blurPx, (1 - easeOutCubic(p)) * 5 * s);
  } else if (revealMode === 'split_curtain' && p < 1) {
    state.curtainFrac = Math.min(state.curtainFrac, easeOutCubic(p));
  }

  return state;
}

function evalMotionEffect(motionEffect, t, s) {
  let tx = 0;
  let ty = 0;
  let scale = 1;
  let rotRad = 0;
  let opacity = 1;

  switch (motionEffect) {
    case 'beat_breathe': {
      const wave = 0.5 + 0.5 * Math.sin((t / 0.9) * Math.PI);
      scale = 1 + 0.06 * wave;
      break;
    }
    case 'float_drift': {
      ty = Math.sin((t / 3.2) * Math.PI * 2) * -4 * s;
      break;
    }
    case 'pulse_glow': {
      opacity = 0.92 + 0.08 * Math.sin((t / 1.8) * Math.PI * 2);
      break;
    }
    case 'neon_flicker': {
      const phase = t % 2.8;
      if ((phase > 0.53 && phase < 0.59) || (phase > 0.64 && phase < 0.70) || (phase > 1.51 && phase < 1.57)) {
        opacity = 0.72;
      }
      break;
    }
    case 'wobble': {
      const p = (t % 1.7) / 1.7;
      const wave = Math.sin(p * Math.PI * 2);
      rotRad = (wave * 1.8 * Math.PI) / 180;
      ty = Math.sin(p * Math.PI * 4) * -1 * s;
      break;
    }
    case 'lofi_float': {
      const p = (t % 3.6) / 3.6;
      tx = Math.sin(p * Math.PI * 2) * 2 * s;
      ty = Math.cos(p * Math.PI * 2) * -2.5 * s;
      rotRad = (Math.sin(p * Math.PI * 2) * 0.4 * Math.PI) / 180;
      break;
    }
    default:
      break;
  }
  return { tx, ty, scale, rotRad, opacity };
}

function makeHeroTextGradient(ctx, gradClass, x, y, w, h, t) {
  if (gradClass === 'ls-gradient-lime') {
    const g = ctx.createLinearGradient(x, y - h * 0.55, x, y + h * 0.45);
    g.addColorStop(0, '#f7fee7');
    g.addColorStop(0.46, '#bef264');
    g.addColorStop(1, '#84cc16');
    return g;
  }
  if (gradClass === 'ls-gradient-gold') {
    const g = ctx.createLinearGradient(x, y - h * 0.55, x, y + h * 0.45);
    g.addColorStop(0, '#fffbeb');
    g.addColorStop(0.42, '#fde68a');
    g.addColorStop(1, '#d97706');
    return g;
  }
  if (gradClass === 'ls-gradient-chrome') {
    const shift = ((t / 3.2) % 1) * w;
    const g = ctx.createLinearGradient(x - w / 2 + shift * 0.6, y - h / 2, x + w / 2 + shift * 0.6, y + h / 2);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.28, '#cbd5e1');
    g.addColorStop(0.52, '#38bdf8');
    g.addColorStop(0.78, '#e879f9');
    g.addColorStop(1, '#ffffff');
    return g;
  }
  if (gradClass === 'ls-gradient-prism') {
    const shift = ((t / 2.6) % 1) * w;
    const g = ctx.createLinearGradient(x - w / 2 + shift * 0.5, y, x + w / 2 + shift * 0.5, y);
    g.addColorStop(0, '#22d3ee');
    g.addColorStop(0.2, '#a3e635');
    g.addColorStop(0.4, '#fde047');
    g.addColorStop(0.6, '#f472b6');
    g.addColorStop(0.8, '#a78bfa');
    g.addColorStop(1, '#22d3ee');
    return g;
  }
  if (gradClass === 'ls-alaap-gold_shimmer') {
    const shift = ((t / 1.4) % 1) * w;
    const g = ctx.createLinearGradient(x - w / 2 + shift * 0.6, y, x + w / 2 + shift * 0.6, y);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(0.35, '#ffffff');
    g.addColorStop(0.65, '#f59e0b');
    g.addColorStop(1, '#fef08a');
    return g;
  }
  return null;
}

function drawRedBrushSwoosh(ctx, x, y, w, h) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 180, h / 42);
  ctx.fillStyle = 'rgba(239,68,68,0.92)';
  ctx.beginPath();
  ctx.moveTo(6, 34);
  ctx.bezierCurveTo(38, 10, 98, 4, 174, 16);
  ctx.bezierCurveTo(122, 14, 62, 18, 12, 39);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPointerIcon(ctx, variant, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  if (variant === 'cursor') {
    ctx.scale(size / 28, size / 28);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#09090f';
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(5, 3);
    ctx.lineTo(23, 13);
    ctx.lineTo(14, 15.5);
    ctx.lineTo(11, 24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.scale(size / 40, size / 40);
    ctx.shadowColor = 'rgba(254,240,138,0.5)';
    ctx.shadowBlur = 10;
    ctx.strokeStyle = '#fef08a';
    ctx.fillStyle = 'rgba(190,242,100,0.16)';
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(6, 19);
    ctx.lineTo(34, 6);
    ctx.lineTo(22, 34);
    ctx.lineTo(17, 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawAlertVectorIcon(ctx, type, cx, cy, size) {
  ctx.save();
  ctx.translate(cx, cy);
  const r = size * 0.45;
  ctx.lineWidth = Math.max(1.5, size * 0.12);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (type === 'flame') {
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r, -r * 0.1, r * 0.5, r);
    ctx.quadraticCurveTo(0, r * 1.1, -r * 0.5, r);
    ctx.quadraticCurveTo(-r, -r * 0.1, 0, -r);
    ctx.fill();
  } else if (type === 'zap') {
    ctx.fillStyle = '#bef264';
    ctx.beginPath();
    ctx.moveTo(r * 0.2, -r);
    ctx.lineTo(-r * 0.6, r * 0.1);
    ctx.lineTo(0, r * 0.1);
    ctx.lineTo(-r * 0.2, r);
    ctx.lineTo(r * 0.6, -r * 0.1);
    ctx.lineTo(0, -r * 0.1);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'heart') {
    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.moveTo(0, r * 0.85);
    ctx.bezierCurveTo(-r * 1.2, r * 0.1, -r * 0.9, -r * 0.9, 0, -r * 0.25);
    ctx.bezierCurveTo(r * 0.9, -r * 0.9, r * 1.2, r * 0.1, 0, r * 0.85);
    ctx.fill();
  } else if (type === 'sparkles') {
    ctx.fillStyle = '#67e8f9';
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.25, -r * 0.25);
    ctx.lineTo(r, 0);
    ctx.lineTo(r * 0.25, r * 0.25);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.25, r * 0.25);
    ctx.lineTo(-r, 0);
    ctx.lineTo(-r * 0.25, -r * 0.25);
    ctx.closePath();
    ctx.fill();
  } else {
    // alert triangle (default)
    ctx.shadowColor = 'rgba(239,68,68,0.65)';
    ctx.shadowBlur = size * 0.5;
    ctx.strokeStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.9);
    ctx.lineTo(r * 0.95, r * 0.8);
    ctx.lineTo(-r * 0.95, r * 0.8);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.3);
    ctx.lineTo(0, r * 0.25);
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, r * 0.52, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function paintStageOverlayOnCanvas(ctx, W, H, hudOverlay, timeSec = 0) {
  if (!hudOverlay || hudOverlay === 'none') return;
  const s = W / 300;

  if (hudOverlay === 'rec_viewfinder') {
    const pad = 12 * s;
    const len = 20 * s;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1.5, 1.5 * s);
    ctx.beginPath();
    ctx.moveTo(pad, pad + len); ctx.lineTo(pad, pad); ctx.lineTo(pad + len, pad);
    ctx.moveTo(W - pad - len, pad); ctx.lineTo(W - pad, pad); ctx.lineTo(W - pad, pad + len);
    ctx.moveTo(pad, H - pad - len); ctx.lineTo(pad, H - pad); ctx.lineTo(pad + len, H - pad);
    ctx.moveTo(W - pad - len, H - pad); ctx.lineTo(W - pad, H - pad); ctx.lineTo(W - pad, H - pad - len);
    ctx.stroke();

    const pulse = (timeSec % 1.1) < 0.55;
    ctx.globalAlpha = pulse ? 1 : 0.25;
    ctx.fillStyle = '#ef4444';
    ctx.shadowColor = 'rgba(239,68,68,0.9)';
    ctx.shadowBlur = 10 * s;
    ctx.beginPath();
    ctx.arc(pad + 18 * s, pad + 16 * s, 5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(11 * s)}px monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('REC', pad + 28 * s, pad + 16 * s);
    ctx.restore();
    return;
  }

  if (hudOverlay === 'halo_ring') {
    ctx.save();
    const cy = H * 0.44;
    const rad = 96 * s;
    ctx.strokeStyle = 'rgba(253,230,138,0.8)';
    ctx.lineWidth = 2 * s;
    ctx.shadowColor = 'rgba(253,230,138,0.5)';
    ctx.shadowBlur = 32 * s;
    ctx.beginPath();
    ctx.arc(W / 2, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (hudOverlay === 'bokeh_spotlight') {
    ctx.save();
    const r = 110 * s;
    const glow = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, r * 1.4);
    glow.addColorStop(0, 'rgba(255,255,255,0.18)');
    glow.addColorStop(0.55, 'rgba(255,255,255,0.08)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }

  if (hudOverlay === 'halftone_vignette') {
    ctx.save();
    const step = Math.max(8, Math.round(9 * s));
    const maxR = Math.hypot(W / 2, H / 2);
    for (let y = step / 2; y < H; y += step) {
      for (let x = step / 2; x < W; x += step) {
        const dist = Math.hypot(x - W / 2, y - H / 2) / maxR;
        if (dist < 0.48) continue;
        const alpha = Math.min(0.18, ((dist - 0.48) / 0.52) * 0.18);
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, 1.2 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  if (hudOverlay === 'speed_lines') {
    ctx.save();
    const cx = W / 2;
    const cy = H / 2;
    const inner = Math.min(W, H) * 0.36;
    const outer = Math.hypot(W, H) * 0.6;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    const rays = 40;
    for (let i = 0; i < rays; i++) {
      const a0 = (i / rays) * Math.PI * 2;
      const a1 = a0 + (2 * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * inner, cy + Math.sin(a0) * inner);
      ctx.lineTo(cx + Math.cos(a0) * outer, cy + Math.sin(a0) * outer);
      ctx.lineTo(cx + Math.cos(a1) * outer, cy + Math.sin(a1) * outer);
      ctx.lineTo(cx + Math.cos(a1) * inner, cy + Math.sin(a1) * inner);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (hudOverlay === 'film_grain') {
    ctx.save();
    let seed = (Math.floor(timeSec * 12) + 1) * 7919;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const count = Math.min(2400, Math.round(900 * (s / 3.6 + 0.5)));
    for (let i = 0; i < count; i++) {
      const x = rand() * W;
      const y = rand() * H;
      const a = 0.03 + rand() * 0.11;
      ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      ctx.fillRect(x, y, Math.max(1, 0.8 * s), Math.max(1, 0.8 * s));
    }
    ctx.restore();
    return;
  }

  if (hudOverlay === 'scanlines') {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    const pitch = Math.max(3, Math.round(4 * s));
    for (let y = 0; y < H; y += pitch) ctx.fillRect(0, y, W, Math.max(1, Math.round(pitch * 0.4)));
    ctx.restore();
    return;
  }

  if (hudOverlay === 'vhs_osd') {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    const pitch = Math.max(3, Math.round(4 * s));
    for (let y = 0; y < H; y += pitch) ctx.fillRect(0, y, W, Math.max(1, Math.round(pitch * 0.38)));

    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `700 ${Math.round(14 * s)}px monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('PLAY ▶', 16 * s, 12 * s);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#fde68a';
    ctx.font = `700 ${Math.round(12 * s)}px monospace`;
    const mm = String(Math.floor(timeSec / 60)).padStart(2, '0');
    const ss = String(Math.floor(timeSec % 60)).padStart(2, '0');
    ctx.fillText(`SP • ${mm}:${ss}`, W - 16 * s, 12 * s);

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.textBaseline = 'bottom';
    ctx.fillText('DEC 20 1998', 16 * s, H - 44 * s);
    ctx.restore();
  }
}

export function paintVenetianFlashOnCanvas(ctx, W, H, progress = 0.25) {
  const alpha = (1 - clamp01(progress)) * 0.92;
  if (alpha <= 0.01) return;
  const s = W / 300;
  ctx.save();
  ctx.globalAlpha = alpha;
  const stripeDark = Math.max(2, Math.round(2 * s));
  const stripeLight = Math.max(3, Math.round(3 * s));
  const step = stripeDark + stripeLight;
  for (let x = 0; x < W; x += step) {
    ctx.fillStyle = '#09090f';
    ctx.fillRect(x, 0, stripeDark, H);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x + stripeDark, 0, stripeLight, H);
  }
  ctx.restore();
}

/**
 * Production native Canvas 2D renderer — exact parity with CaptionRenderer.jsx
 * and captionEffects.css, evaluated deterministically at exact time `eff`.
 */
export function renderProductionCaptionFrame(ctx, opts) {
  const {
    W,
    H,
    previewWidth = 300,
    lines = [],
    eff = 0,
    template = null,
    scriptMode = 'mix',
    bilingualStackMode = 'inline',
    revealMode = 'buildup_highlight',
    wordTransition = 'smooth_rise',
    transitionSpeed = 260,
    motionEffect = 'none',
    sizingStyle = 'uniform',
    alaapVisualEffect = 'ethereal_bloom',
    latinFont = 'Plus Jakarta Sans',
    devanagariFont = 'Rozha One',
    primaryColor = '#ffffff',
    accentColor = '#fbbf24',
    paletteColors = null,
    strokeWidth = 0,
    shadowBlur = 16,
    pillBg = 'transparent',
    letterSpacing = 0,
    textAlign = 'center',
    rotation = 0,
    boxX = 50,
    boxY = 46,
    boxWidth = 86,
    boxHeight = 190,
    wordsPerLine = 5,
    textCase = 'normal',
  } = opts;

  const lineIdx = lines.findIndex((l) => eff >= l.start && eff <= (l.display_end || l.end));
  const activeLine = lineIdx >= 0 ? lines[lineIdx] : null;
  if (!activeLine || !Array.isArray(activeLine.words) || !activeLine.words.length) return -1;

  const s = W / Math.max(1, previewWidth || 300);
  const layoutMode = template?.layoutMode || 'minimal_open';
  const boxStyle = template?.boxStyle || {};
  const dec = template?.decorations || {};
  const durSec = Math.max(0.08, (Number(transitionSpeed) || 260) / 1000);
  const anchorX = ((boxX ?? 50) / 100) * W;
  const anchorY = ((boxY ?? 46) / 100) * H;
  const maxBoxW = ((boxWidth ?? 86) / 100) * W;
  const safeWpl = Math.max(1, Number(wordsPerLine) || 5);
  const lsPx = (Number(letterSpacing) || 0) * s;

  ctx.save();
  if ('letterSpacing' in ctx) {
    ctx.letterSpacing = `${lsPx.toFixed(2)}px`;
  }
  ctx.translate(anchorX, anchorY);
  if (rotation) ctx.rotate((Number(rotation) * Math.PI) / 180);

  // ==============================================================
  // LAYOUT 1: STACKED DARK-CRIMSON ALERT CARDS
  // ==============================================================
  if (layoutMode === 'alert_stack') {
    const prevLine = lineIdx > 0 ? lines[lineIdx - 1] : null;
    const cardLines =
      revealMode === 'stagger_cards' && prevLine && eff - activeLine.start < 4.5
        ? [prevLine, activeLine]
        : [activeLine];
    const iconList = dec.cardIcons || ['alert', 'pin_off', 'flame', 'zap'];
    const pad = parsePadding(boxStyle.padding || '11px 16px', s);
    const radius = parseCssPx(boxStyle.radius || '14px', 14) * s;
    const gapY = 10 * s;
    const cardW = maxBoxW * 0.96;
    const fontSize = Math.round(14 * s);
    const cardH = Math.max(fontSize * 1.6 + pad.top + pad.bottom, 40 * s);
    let curY = 0;

    cardLines.forEach((ln, cIdx) => {
      const globalIdx = ln.id === activeLine.id ? lineIdx : Math.max(0, lineIdx - 1);
      const iconType = iconList[globalIdx % iconList.length];
      const text = (ln.words || [])
        .map((w, wi) => applyWordCase(getWordText(w, scriptMode, wi, globalIdx), textCase))
        .join(' ');
      const isDeva = DEVA_RX.test(text);
      const bx = -cardW / 2;
      const by = curY;
      const age = Math.max(0, eff - ln.start);
      const p = clamp01(age / durSec);

      ctx.save();
      ctx.globalAlpha = easeOutCubic(p);
      if (p < 1) ctx.filter = `blur(${((1 - easeOutCubic(p)) * 6 * s).toFixed(1)}px)`;

      const shadows = parseBoxShadows(boxStyle.offsetShadow || '0 12px 30px rgba(127,29,29,0.45)', s);
      if (shadows.length) {
        const sh = shadows[0];
        ctx.shadowColor = sh.color;
        ctx.shadowBlur = sh.blur;
        ctx.shadowOffsetX = sh.ox;
        ctx.shadowOffsetY = sh.oy;
      }
      ctx.fillStyle = makeFillStyle(ctx, boxStyle.bg || 'rgba(18,12,16,0.78)', bx, by, cardW, cardH);
      drawRoundedRect(ctx, bx, by, cardW, cardH, radius);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;

      const border = parseBorder(boxStyle.border || '1px solid rgba(254,202,202,0.32)', s);
      if (border) {
        ctx.strokeStyle = border.color;
        ctx.lineWidth = border.width;
        drawRoundedRect(ctx, bx, by, cardW, cardH, radius);
        ctx.stroke();
      }

      const iconSize = 16 * s;
      drawAlertVectorIcon(ctx, iconType, bx + pad.left + iconSize / 2, by + cardH / 2, iconSize);

      ctx.font = `600 ${fontSize}px ${isDeva ? `"${devanagariFont}", sans-serif` : `"${latinFont}", sans-serif`}`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + pad.left + iconSize + 10 * s, by + cardH / 2, cardW - pad.left - pad.right - iconSize - 10 * s);
      ctx.restore();
      curY += cardH + gapY;
    });

    ctx.restore();
    return lineIdx;
  }

  // ==============================================================
  // LAYOUT 2: RANSOM / ZINE CUTOUT COLLAGE
  // ==============================================================
  if (layoutMode === 'ransom_collage') {
    const bgPal = dec.ransomBgPalette || ['#fef08a', '#ffffff', '#f9a8d4', '#18181b'];
    const vis = activeLine.words
      .map((w, i) => ({ word: w, index: i }))
      .filter(({ word }) => revealMode === 'karaoke_line' || eff >= word.start);

    if (!vis.length) {
      ctx.restore();
      return lineIdx;
    }

    const gap = 6 * s;
    const rowGap = 8 * s;
    const measured = vis.map(({ word, index }) => {
      const display = applyWordCase(getWordText(word, scriptMode, index, lineIdx), textCase);
      const isDeva = DEVA_RX.test(display);
      const sc = computeScale(word, index, activeLine.words.length, isDeva, sizingStyle, bilingualStackMode);
      const fontSize = Math.round(18 * sc * s);
      const font = `900 ${fontSize}px ${isDeva ? `"${devanagariFont}", sans-serif` : `"${latinFont}", sans-serif`}`;
      ctx.font = font;
      const tw = ctx.measureText(display).width;
      return {
        word,
        index,
        display,
        font,
        fontSize,
        boxW: tw + 16 * s,
        boxH: fontSize * 1.25 + 4 * s,
        bg: bgPal[(index + lineIdx) % bgPal.length],
        tilt: (((index % 2 === 0 ? -1 : 1) * ((index % 3) + 1.5)) * Math.PI) / 180,
      };
    });

    const rows = [];
    let curRow = [];
    let curRowW = 0;
    measured.forEach((m) => {
      if (curRow.length > 0 && (curRowW + gap + m.boxW > maxBoxW || curRow.length >= safeWpl)) {
        rows.push({ items: curRow, width: curRowW, height: Math.max(...curRow.map((r) => r.boxH)) });
        curRow = [];
        curRowW = 0;
      }
      curRow.push(m);
      curRowW += (curRow.length > 1 ? gap : 0) + m.boxW;
    });
    if (curRow.length) {
      rows.push({ items: curRow, width: curRowW, height: Math.max(...curRow.map((r) => r.boxH)) });
    }

    let ry = 10 * s;
    rows.forEach((row) => {
      let rx =
        textAlign === 'left'
          ? -maxBoxW / 2
          : textAlign === 'right'
            ? maxBoxW / 2 - row.width
            : -row.width / 2;

      row.items.forEach((m) => {
        const isActive = eff >= m.word.start && eff <= m.word.end;
        const age = Math.max(0, eff - m.word.start);
        const ent = evalEntranceTransform(wordTransition, revealMode, isActive, age, durSec, s);
        const isDark = m.bg === '#18181b' || m.bg === '#09090f';
        const cx = rx + m.boxW / 2;
        const cy = ry + row.height / 2;

        ctx.save();
        ctx.globalAlpha = ent.opacity;
        ctx.translate(cx + ent.tx, cy + ent.ty);
        ctx.rotate(m.tilt + ent.rotRad);
        const activeScale = isActive ? 1.08 : 1;
        ctx.scale(ent.scaleX * activeScale, ent.scaleY * activeScale);

        // Hard offset shadow
        ctx.fillStyle = '#09090f';
        ctx.fillRect(-m.boxW / 2 + 3 * s, -m.boxH / 2 + 3 * s, m.boxW, m.boxH);

        ctx.fillStyle = m.bg;
        ctx.fillRect(-m.boxW / 2, -m.boxH / 2, m.boxW, m.boxH);
        ctx.strokeStyle = '#09090f';
        ctx.lineWidth = 2 * s;
        ctx.strokeRect(-m.boxW / 2, -m.boxH / 2, m.boxW, m.boxH);

        ctx.font = m.font;
        ctx.fillStyle = isDark ? '#ffffff' : '#09090f';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(m.display, 0, 0);
        ctx.restore();

        rx += m.boxW + gap;
      });
      ry += row.height + rowGap;
    });

    ctx.restore();
    return lineIdx;
  }

  // ==============================================================
  // LAYOUT 3: ALL STANDARD / CARD / EDITORIAL / COMIC / GLASS MODES
  // ==============================================================
  const words = activeLine.words;
  const total = words.length;
  const visible = words
    .map((word, index) => ({ word, index }))
    .filter(({ word: w }) => {
      if (revealMode === 'word_pop' || revealMode === 'kinetic_slam') {
        return eff >= w.start && eff <= w.end;
      }
      if (
        [
          'word_buildup',
          'buildup_highlight',
          'typewriter_cursor',
          'venetian_flash',
          'blur_focus',
          'split_curtain',
        ].includes(revealMode)
      ) {
        return eff >= w.start;
      }
      return true;
    });

  if (!visible.length) {
    ctx.restore();
    return lineIdx;
  }

  const hasCardContainer =
    ['comic_box', 'dialogue_card', 'glass_pill', 'magazine_rule', 'polaroid_tape', 'terminal_box', 'shayari_card'].includes(
      layoutMode
    ) || (boxStyle.bg && boxStyle.bg !== 'transparent');

  const pad = hasCardContainer
    ? parsePadding(boxStyle.padding || '10px 18px', s)
    : parsePadding(boxStyle.padding || '4px 8px', s);
  const innerMaxW = Math.max(40 * s, maxBoxW - pad.left - pad.right - 8 * s);
  const wordGapX = 8 * s;
  const rowGapY = 2 * s;
  const baseFontPx = layoutMode === 'editorial_tier' ? 23 : 20;

  const measured = visible.map(({ word, index }) => {
    let rawDisp = getWordText(word, scriptMode, index, lineIdx);
    if (dec.wrapQuotes && index === 0 && !rawDisp.startsWith('"')) rawDisp = `"${rawDisp}`;
    if (dec.wrapQuotes && index === total - 1 && !rawDisp.endsWith('"')) rawDisp = `${rawDisp}"`;
    if (dec.ellipsisPulse && index === total - 1 && !rawDisp.endsWith('...')) rawDisp = `${rawDisp}...`;
    const display = applyWordCase(rawDisp, textCase);
    const isDeva = DEVA_RX.test(display);
    const isActive = eff >= word.start && eff <= word.end;
    const isHero =
      (layoutMode === 'editorial_tier' && (index === total - 1 || word.is_alaap || (total >= 3 && index === 1))) ||
      (sizingStyle === 'last_word_bigger' && index === total - 1);
    const scale =
      computeScale(word, index, total, isDeva, sizingStyle, bilingualStackMode) *
      (isDeva ? 1.1 : 1) *
      (isHero && dec.depthScaleBoost ? dec.depthScaleBoost : 1);
    const fontSize = Math.round(baseFontPx * scale * s);
    const italic = template?.italic ? 'italic ' : '';
    const font = `${italic}800 ${fontSize}px ${isDeva ? `"${devanagariFont}", sans-serif` : `"${latinFont}", sans-serif`}`;
    const prefix = dec.promptPrefix && index === 0 ? dec.promptPrefix : '';
    ctx.font = font;
    const prefixW = prefix ? ctx.measureText(prefix).width + 4 * s : 0;
    const textW = ctx.measureText(display).width;
    const recDotExtra = dec.recAccentDot && isHero ? 12 * s : 0;
    const width = textW + prefixW + recDotExtra + 2 * s;
    const height = fontSize * 1.12;
    return {
      word,
      index,
      display,
      prefix,
      prefixW,
      textW,
      isDeva,
      isActive,
      isHero,
      alaapActive: isActive && word.is_alaap && alaapVisualEffect !== 'off',
      fontSize,
      font,
      width,
      height,
    };
  });

  // Wrap into rows respecting wordsPerLine and innerMaxW
  const rows = [];
  let curRow = [];
  let curW = 0;
  let lastWordIdx = -1;
  measured.forEach((m) => {
    const forcedBreak = lastWordIdx >= 0 && Math.floor(m.index / safeWpl) !== Math.floor(lastWordIdx / safeWpl);
    const overflow = curRow.length > 0 && curW + wordGapX + m.width > innerMaxW;
    if (curRow.length > 0 && (forcedBreak || overflow)) {
      rows.push({ items: curRow, width: curW, height: Math.max(...curRow.map((r) => r.height)) });
      curRow = [];
      curW = 0;
    }
    curRow.push(m);
    curW += (curRow.length > 1 ? wordGapX : 0) + m.width;
    lastWordIdx = m.index;
  });
  if (curRow.length) {
    rows.push({ items: curRow, width: curW, height: Math.max(...curRow.map((r) => r.height)) });
  }

  const contentW = Math.max(...rows.map((r) => r.width));
  const kickerH = layoutMode === 'magazine_rule' ? 18 * s : 0;
  const rowsTotalH = rows.reduce((sum, r) => sum + r.height, 0) + rowGapY * Math.max(0, rows.length - 1);

  // Dual-script / bilingual stack subtitle
  let subtitleText = '';
  let subtitleIsDeva = false;
  if (revealMode === 'dual_script_echo') {
    const lastVis = visible[visible.length - 1];
    const main = getWordText(lastVis.word, scriptMode, lastVis.index, lineIdx);
    subtitleText = visible
      .map(({ word }) => (DEVA_RX.test(main) ? word.en || word.raw || '' : word.hi || word.raw || ''))
      .filter(Boolean)
      .join(' ');
    subtitleIsDeva = DEVA_RX.test(subtitleText);
  } else if (bilingualStackMode && bilingualStackMode !== 'inline') {
    subtitleText = activeLine.words
      .map((w) => (bilingualStackMode === 'en_top_hi_bottom' ? w.hi || w.raw : w.en || w.raw))
      .filter(Boolean)
      .join(' ');
    subtitleIsDeva = DEVA_RX.test(subtitleText);
  }
  const subtitleH = subtitleText ? 20 * s : 0;

  const boxW = Math.min(maxBoxW, contentW + pad.left + pad.right);
  const boxH = kickerH + rowsTotalH + subtitleH + pad.top + pad.bottom;
  const bx = -boxW / 2;
  const by = 8 * s;

  // Container skew / rotate from template boxStyle
  ctx.save();
  const containerCX = bx + boxW / 2;
  const containerCY = by + boxH / 2;
  ctx.translate(containerCX, containerCY);
  if (boxStyle.rotateDeg) ctx.rotate((Number(boxStyle.rotateDeg) * Math.PI) / 180);
  if (boxStyle.skewX) ctx.transform(1, 0, Math.tan((Number(boxStyle.skewX) * Math.PI) / 180), 1, 0, 0);
  ctx.translate(-containerCX, -containerCY);

  // Draw card container (glass pill, comic slab, polaroid, magazine, shayari, terminal)
  if (hasCardContainer) {
    const radius = parseCssPx(boxStyle.radius || '8px', 8) * s;
    const shadows = parseBoxShadows(boxStyle.offsetShadow, s);

    // Draw hard offset shadows in reverse order so bottom plate sits underneath
    for (let si = shadows.length - 1; si >= 0; si--) {
      const sh = shadows[si];
      ctx.save();
      if (sh.blur > 0.5) {
        ctx.shadowColor = sh.color;
        ctx.shadowBlur = sh.blur;
        ctx.shadowOffsetX = sh.ox;
        ctx.shadowOffsetY = sh.oy;
        ctx.fillStyle = sh.color;
        drawRoundedRect(ctx, bx, by, boxW, boxH, radius);
        ctx.fill();
      } else {
        ctx.fillStyle = sh.color;
        drawRoundedRect(ctx, bx + sh.ox, by + sh.oy, boxW, boxH, radius);
        ctx.fill();
      }
      ctx.restore();
    }

    const fill = makeFillStyle(ctx, boxStyle.bg, bx, by, boxW, boxH);
    if (fill) {
      ctx.fillStyle = fill;
      drawRoundedRect(ctx, bx, by, boxW, boxH, radius);
      ctx.fill();
    }

    // Halftone dots inside Pop-Art comic card
    if (boxStyle.bgClass === 'ls-halftone-bg') {
      ctx.save();
      drawRoundedRect(ctx, bx, by, boxW, boxH, radius);
      ctx.clip();
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      const step = Math.max(4, 6 * s);
      for (let hy = by; hy < by + boxH; hy += step) {
        for (let hx = bx; hx < bx + boxW; hx += step) {
          ctx.beginPath();
          ctx.arc(hx, hy, 1.2 * s, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    const border = parseBorder(boxStyle.border, s);
    if (border) {
      ctx.strokeStyle = border.color;
      ctx.lineWidth = border.width;
      drawRoundedRect(ctx, bx, by, boxW, boxH, radius);
      ctx.stroke();
    }

    if (dec.washiTape) {
      ctx.save();
      ctx.fillStyle = 'rgba(254,243,199,0.78)';
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = s;
      // Left tape
      ctx.save();
      ctx.translate(bx + 28 * s, by - 2 * s);
      ctx.rotate((-14 * Math.PI) / 180);
      ctx.fillRect(-20 * s, -7 * s, 40 * s, 14 * s);
      ctx.strokeRect(-20 * s, -7 * s, 40 * s, 14 * s);
      ctx.restore();
      // Right tape
      ctx.save();
      ctx.translate(bx + boxW - 28 * s, by - 2 * s);
      ctx.rotate((12 * Math.PI) / 180);
      ctx.fillRect(-20 * s, -7 * s, 40 * s, 14 * s);
      ctx.strokeRect(-20 * s, -7 * s, 40 * s, 14 * s);
      ctx.restore();
      ctx.restore();
    }

    if (dec.cornerDots) {
      ctx.save();
      ctx.fillStyle = 'rgba(252,211,77,0.85)';
      const inset = 6 * s;
      const dr = 2.6 * s;
      [[bx + inset, by + inset], [bx + boxW - inset, by + inset], [bx + inset, by + boxH - inset], [bx + boxW - inset, by + boxH - inset]].forEach(([dx, dy]) => {
        ctx.beginPath();
        ctx.arc(dx, dy, dr, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    if (layoutMode === 'magazine_rule') {
      ctx.save();
      ctx.font = `600 ${Math.round(9 * s)}px "${latinFont}", sans-serif`;
      ctx.fillStyle = 'rgba(253,230,138,0.92)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(dec.kickerText || 'FEATURED LYRIC', 0, by + pad.top + 6 * s);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(bx + pad.left, by + pad.top + 14 * s, boxW - pad.left - pad.right, Math.max(1, s));
      ctx.restore();
    }
  }

  // Render rows of words with full entrance transitions, motion, alaap effects, gradients, strokes, glows
  const motion = evalMotionEffect(motionEffect, eff, s);
  let ry = by + pad.top + kickerH;

  rows.forEach((row) => {
    let rx =
      textAlign === 'left'
        ? bx + pad.left
        : textAlign === 'right'
          ? bx + boxW - pad.right - row.width
          : -row.width / 2;

    const baselineY = ry + row.height * 0.78;

    row.items.forEach((m) => {
      const age = Math.max(0, eff - m.word.start);
      const ent = evalEntranceTransform(wordTransition, revealMode, m.isActive, age, durSec, s);

      const cx = rx + m.width / 2;
      const cy = ry + row.height / 2;

      ctx.save();
      const baseOp = revealMode === 'blur_focus' && !m.isActive ? 0.62 : 1;
      ctx.globalAlpha = clamp01(ent.opacity * motion.opacity * baseOp);

      let extraBlur = ent.blurPx;
      if (revealMode === 'blur_focus' && !m.isActive) extraBlur = Math.max(extraBlur, 1.2 * s);
      if (extraBlur > 0.3) ctx.filter = `blur(${extraBlur.toFixed(1)}px)`;

      // Optional split-curtain horizontal clip
      if (ent.curtainFrac < 0.999) {
        const halfW = (m.width * ent.curtainFrac) / 2;
        ctx.beginPath();
        ctx.rect(cx - halfW - 4 * s, ry - 12 * s, halfW * 2 + 8 * s, row.height + 24 * s);
        ctx.clip();
      }

      // Alaap pulsing scale
      let alaapScale = 1;
      let alaapTy = 0;
      if (m.alaapActive) {
        const aDur = Math.max(1.0, Number(m.word.alaap_duration) || 1.8);
        const aWave = 0.5 + 0.5 * Math.sin(((eff - m.word.start) / aDur) * Math.PI * 2);
        if (alaapVisualEffect === 'ethereal_bloom') {
          alaapScale = 1 + 0.08 * aWave;
        } else if (alaapVisualEffect === 'chroma_kick') {
          alaapScale = 1 + 0.06 * Math.abs(Math.sin((eff / 0.6) * Math.PI));
        } else if (alaapVisualEffect === 'silk_fade') {
          alaapTy = Math.sin((eff / 2.0) * Math.PI * 2) * -3 * s;
        }
      }

      ctx.translate(cx + ent.tx + motion.tx, cy + ent.ty + motion.ty + alaapTy);
      ctx.rotate(ent.rotRad + motion.rotRad);
      ctx.scale(ent.scaleX * motion.scale * alaapScale, ent.scaleY * motion.scale * alaapScale);
      ctx.translate(-cx, -cy);

      // Curved red brush swoosh behind first word
      if (dec.redBrushSwoosh && m.index === 0) {
        drawRedBrushSwoosh(ctx, rx - 8 * s, cy - 14 * s, m.width * 1.3 + 16 * s, 28 * s);
      }

      // Active pill background
      if (m.isActive && pillBg && pillBg !== 'transparent') {
        ctx.fillStyle = pillBg;
        drawRoundedRect(ctx, rx - 4 * s, ry + 2 * s, m.width + 8 * s, row.height - 2 * s, 6 * s);
        ctx.fill();
      }

      ctx.font = m.font;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      let drawX = rx;
      if (m.prefix) {
        ctx.fillStyle = '#34d399';
        ctx.fillText(m.prefix, drawX, baselineY);
        drawX += m.prefixW;
      }

      const palColor = paletteColors?.length
        ? paletteColors[(m.index + lineIdx) % paletteColors.length]
        : null;
      const wordColor =
        palColor ||
        (m.isActive || m.isHero
          ? accentColor
          : dec.trailingMuted && m.index === total - 1
            ? 'rgba(255,255,255,0.62)'
            : primaryColor);

      const useHeroGrad = m.isHero && boxStyle.heroGradientClass;
      const useAlaapShimmer = m.alaapActive && alaapVisualEffect === 'gold_shimmer';
      const gradFill = useAlaapShimmer
        ? makeHeroTextGradient(ctx, 'ls-alaap-gold_shimmer', drawX + m.textW / 2, cy, m.textW, m.fontSize, eff)
        : useHeroGrad
          ? makeHeroTextGradient(ctx, boxStyle.heroGradientClass, drawX + m.textW / 2, cy, m.textW, m.fontSize, eff)
          : null;
      const fillStyle = gradFill || wordColor;

      // Apply exact shadows / strokes / glows matching captionEffects.css
      const textClass = boxStyle.textClass || '';
      if (textClass.includes('ls-stroke-comic')) {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillText(m.display, drawX + 5 * s, baselineY + 5 * s);
        ctx.fillStyle = '#09090f';
        ctx.fillText(m.display, drawX + 3 * s, baselineY + 3 * s);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#09090f';
        ctx.lineWidth = 4.5 * s;
        ctx.strokeText(m.display, drawX, baselineY);
        ctx.fillStyle = fillStyle;
        ctx.fillText(m.display, drawX, baselineY);
        ctx.restore();
      } else if (textClass.includes('ls-stroke-poster')) {
        ctx.save();
        ctx.fillStyle = '#09090f';
        ctx.fillText(m.display, drawX + 6 * s, baselineY + 6 * s);
        ctx.fillStyle = '#7f1d1d';
        ctx.fillText(m.display, drawX + 3 * s, baselineY + 3 * s);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#450a0a';
        ctx.lineWidth = 4 * s;
        ctx.strokeText(m.display, drawX, baselineY);
        ctx.fillStyle = fillStyle;
        ctx.fillText(m.display, drawX, baselineY);
        ctx.restore();
      } else if (textClass.includes('ls-retro-70s-shadow')) {
        ctx.save();
        ctx.fillStyle = '#581c87';
        ctx.fillText(m.display, drawX + 6 * s, baselineY + 6 * s);
        ctx.fillStyle = '#e11d48';
        ctx.fillText(m.display, drawX + 4 * s, baselineY + 4 * s);
        ctx.fillStyle = '#f97316';
        ctx.fillText(m.display, drawX + 2 * s, baselineY + 2 * s);
        ctx.fillStyle = fillStyle;
        ctx.fillText(m.display, drawX, baselineY);
        ctx.restore();
      } else if (dec.chromaRim || (m.alaapActive && alaapVisualEffect === 'chroma_kick')) {
        ctx.save();
        ctx.fillStyle = 'rgba(34,211,238,0.88)';
        ctx.fillText(m.display, drawX + 3 * s, baselineY);
        ctx.fillStyle = 'rgba(244,63,94,0.88)';
        ctx.fillText(m.display, drawX - 3 * s, baselineY);
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 16 * s;
        ctx.fillStyle = fillStyle;
        ctx.fillText(m.display, drawX, baselineY);
        ctx.restore();
      } else {
        ctx.save();
        // Alaap / Hero glow halos
        if (m.alaapActive && alaapVisualEffect === 'ethereal_bloom') {
          ctx.shadowColor = 'rgba(251,191,36,0.85)';
          ctx.shadowBlur = (12 + 12 * Math.abs(Math.sin(eff * 2.5))) * s;
        } else if (m.alaapActive && alaapVisualEffect === 'halo_expand') {
          ctx.shadowColor = 'rgba(190,242,100,0.9)';
          ctx.shadowBlur = 20 * s;
        } else if (m.alaapActive && alaapVisualEffect === 'silk_fade') {
          ctx.shadowColor = 'rgba(253,164,175,0.75)';
          ctx.shadowBlur = 16 * s;
        } else if (m.alaapActive && alaapVisualEffect === 'neon_pulse') {
          ctx.shadowColor = 'rgba(34,211,238,0.9)';
          ctx.shadowBlur = 22 * s;
        } else if (useHeroGrad && boxStyle.heroGradientClass === 'ls-gradient-lime') {
          ctx.shadowColor = 'rgba(132,204,22,0.45)';
          ctx.shadowBlur = 18 * s;
        } else if (useHeroGrad && boxStyle.heroGradientClass === 'ls-gradient-gold') {
          ctx.shadowColor = 'rgba(245,158,11,0.48)';
          ctx.shadowBlur = 18 * s;
        } else if (layoutMode !== 'comic_box' && layoutMode !== 'dialogue_card' && layoutMode !== 'polaroid_tape' && shadowBlur > 0) {
          ctx.shadowColor = 'rgba(0,0,0,0.88)';
          ctx.shadowBlur = shadowBlur * s;
          ctx.shadowOffsetY = 2 * s;
        }

        if (!useHeroGrad && strokeWidth > 0) {
          ctx.lineJoin = 'round';
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = strokeWidth * 1.8 * s;
          ctx.strokeText(m.display, drawX, baselineY);
          // Clear shadow after outer stroke so fillText doesn't double-darken the shadow
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
        }

        ctx.fillStyle = fillStyle;
        ctx.fillText(m.display, drawX, baselineY);
        // Second pass for dual neon halo on alaap neon_pulse
        if (m.alaapActive && alaapVisualEffect === 'neon_pulse') {
          ctx.shadowColor = 'rgba(232,121,249,0.75)';
          ctx.shadowBlur = 14 * s;
          ctx.fillText(m.display, drawX, baselineY);
        }
        ctx.restore();
      }

      // Active underline accent
      if (boxStyle.underlineAccent && m.isActive) {
        ctx.fillStyle = boxStyle.underlineColor || accentColor;
        ctx.fillRect(drawX, baselineY + 5 * s, m.textW, 3 * s);
      }

      // REC accent dot
      if (dec.recAccentDot && m.isHero && (eff % 1.1) < 0.65) {
        ctx.save();
        ctx.fillStyle = '#ef4444';
        ctx.shadowColor = 'rgba(239,68,68,0.9)';
        ctx.shadowBlur = 8 * s;
        ctx.beginPath();
        ctx.arc(drawX + m.textW + 6 * s, baselineY - m.fontSize * 0.68, 4 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Typewriter cursor
      if (revealMode === 'typewriter_cursor' && m.isActive && (eff % 0.75) < 0.4) {
        ctx.fillStyle = typeof wordColor === 'string' ? wordColor : '#ffffff';
        ctx.fillRect(drawX + m.textW + 2 * s, baselineY - m.fontSize * 0.75, 2 * s, m.fontSize * 0.82);
      }

      ctx.restore();
      rx += m.width + wordGapX;
    });

    ry += row.height + rowGapY;
  });

  // Bilingual / echo subtitle
  if (subtitleText) {
    ctx.save();
    ctx.font = `500 ${Math.round(12 * s)}px ${subtitleIsDeva ? `"${devanagariFont}", sans-serif` : `"${latinFont}", sans-serif`}`;
    ctx.fillStyle =
      layoutMode === 'comic_box' || layoutMode === 'dialogue_card' || layoutMode === 'polaroid_tape'
        ? 'rgba(39,39,42,0.88)'
        : 'rgba(244,244,245,0.85)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(subtitleText, 0, ry + 4 * s, boxW - pad.left - pad.right);
    ctx.restore();
  }

  // Optional floating paper-plane pointer for lime hook reels
  if (dec.pointerIcon === 'paper_plane') {
    drawPointerIcon(ctx, 'paper_plane', bx + 20 * s, by + boxH + 10 * s, 28 * s);
  }

  ctx.restore();

  // Optional floating pill badge ("Turn on sound")
  if (dec.floatingBadgeText) {
    ctx.save();
    const badgeFont = `600 ${Math.round(10 * s)}px "${latinFont}", sans-serif`;
    ctx.font = badgeFont;
    const textW = ctx.measureText(dec.floatingBadgeText).width;
    const bw = Math.max(96 * s, textW + 44 * s);
    const bh = 24 * s;
    const fx = -bw / 2;
    const fy = by + boxH + 12 * s;
    ctx.shadowColor = 'rgba(251,191,36,0.32)';
    ctx.shadowBlur = 18 * s;
    ctx.fillStyle = 'rgba(69,26,3,0.8)';
    drawRoundedRect(ctx, fx, fy, bw, bh, bh / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(253,230,138,0.65)';
    ctx.lineWidth = s;
    drawRoundedRect(ctx, fx, fy, bw, bh, bh / 2);
    ctx.stroke();

    ctx.font = badgeFont;
    ctx.fillStyle = '#fffbeb';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(dec.floatingBadgeText, -8 * s, fy + bh / 2);
    drawPointerIcon(ctx, 'cursor', fx + bw - 18 * s, fy + bh / 2 - 4 * s, 14 * s);
    ctx.restore();
  }

  ctx.restore();
  return lineIdx;
}

// Legacy compatibility wrapper
export function paintStyledCaptionBoxOnCanvas(ctx, params) {
  renderProductionCaptionFrame(ctx, {
    W: params.W,
    H: params.H,
    previewWidth: 300,
    lines: [
      {
        id: 'legacy',
        start: 0,
        end: 10,
        display_end: 10,
        words: (params.tokens || []).map((tok, i) => ({
          id: `tok_${i}`,
          en: tok.text,
          hi: tok.text,
          raw: tok.text,
          script: params.isDeva ? 'hi' : 'en',
          start: 0,
          end: 10,
        })),
      },
    ],
    eff: 1,
    template: params.template,
    latinFont: params.latinFont,
    devanagariFont: params.devanagariFont,
    primaryColor: params.primaryColor,
    accentColor: params.accentColor,
    paletteColors: params.paletteColors,
    strokeWidth: params.strokeWidth,
    shadowBlur: params.shadowBlur,
    pillBg: params.pillBg,
    letterSpacing: params.letterSpacing,
    textAlign: params.textAlign,
    boxX: (params.cx / params.W) * 100,
    boxY: (params.cy / params.H) * 100,
    wordsPerLine: params.wordsPerLine || 5,
  });
}