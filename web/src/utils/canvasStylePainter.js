// web/src/utils/canvasStylePainter.js

function drawRoundedRect(ctx, x, y, w, h, r = 10) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function paintStageOverlayOnCanvas(ctx, W, H, hudOverlay, timeSec = 0) {
  if (!hudOverlay || hudOverlay === 'none') return;

  if (hudOverlay === 'rec_viewfinder') {
    const pad = 34;
    const len = 42;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 3;
    // TL
    ctx.beginPath();
    ctx.moveTo(pad, pad + len); ctx.lineTo(pad, pad); ctx.lineTo(pad + len, pad);
    // TR
    ctx.moveTo(W - pad - len, pad); ctx.lineTo(W - pad, pad); ctx.lineTo(W - pad, pad + len);
    // BL
    ctx.moveTo(pad, H - pad - len); ctx.lineTo(pad, H - pad); ctx.lineTo(pad + len, H - pad);
    // BR
    ctx.moveTo(W - pad - len, H - pad); ctx.lineTo(W - pad, H - pad); ctx.lineTo(W - pad, H - pad - len);
    ctx.stroke();

    const pulse = Math.floor(timeSec * 2) % 2 === 0;
    ctx.fillStyle = pulse ? '#ef4444' : 'rgba(239,68,68,0.35)';
    ctx.beginPath();
    ctx.arc(pad + 34, pad + 38, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('REC', pad + 54, pad + 38);
    ctx.restore();
    return;
  }

  if (hudOverlay === 'halo_ring') {
    ctx.save();
    ctx.strokeStyle = 'rgba(253,230,138,0.8)';
    ctx.lineWidth = 5;
    ctx.shadowColor = 'rgba(251,191,36,0.55)';
    ctx.shadowBlur = 32;
    ctx.beginPath();
    ctx.arc(W / 2, H * 0.42, 185, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (hudOverlay === 'bokeh_spotlight') {
    ctx.save();
    const glow = ctx.createRadialGradient(W / 2, H * 0.43, 12, W / 2, H * 0.43, W * 0.34);
    glow.addColorStop(0, 'rgba(255,255,255,0.24)');
    glow.addColorStop(0.52, 'rgba(255,255,255,0.09)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }

  if (hudOverlay === 'halftone_vignette') {
    ctx.save();
    const radius = Math.hypot(W, H) * 0.54;
    for (let y = 8; y < H; y += 13) {
      for (let x = 8; x < W; x += 13) {
        const distance = Math.hypot(x - W / 2, y - H / 2) / radius;
        const alpha = Math.max(0, Math.min(0.28, (distance - 0.3) * 0.42));
        if (alpha < 0.015) continue;
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.beginPath();
        ctx.arc(x, y, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  if (hudOverlay === 'speed_lines') {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    const cx = W / 2;
    const cy = H / 2;
    const inner = Math.min(W, H) * 0.19;
    const outer = Math.hypot(W, H) * 0.55;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (hudOverlay === 'film_grain') {
    ctx.save();
    let seed = Math.floor(timeSec * 12) + 1;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 650; i++) {
      const x = random() * W;
      const y = random() * H;
      const alpha = 0.04 + random() * 0.12;
      ctx.fillStyle = `rgba(255,255,255,${alpha})`;
      ctx.fillRect(x, y, 1.5, 1.5);
    }
    ctx.restore();
    return;
  }

  if (hudOverlay === 'scanlines') {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let y = 0; y < H; y += 5) ctx.fillRect(0, y, W, 2);
    ctx.restore();
    return;
  }

  if (hudOverlay === 'vhs_osd') {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '700 30px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('PLAY ▶', 40, 62);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fde68a';
    const mm = String(Math.floor(timeSec / 60)).padStart(2, '0');
    const ss = String(Math.floor(timeSec % 60)).padStart(2, '0');
    ctx.fillText(`SP ${mm}:${ss}`, W - 40, 62);
    ctx.restore();
  }
}

export function paintVenetianFlashOnCanvas(ctx, W, H) {
  ctx.save();
  ctx.globalAlpha = 0.76;
  for (let x = -H; x < W + H; x += 12) {
    ctx.fillStyle = ((x / 12) % 2) ? '#f8fafc' : '#09090f';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 7, 0);
    ctx.lineTo(x + H * 0.18 + 7, H);
    ctx.lineTo(x + H * 0.18, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function paintStyledCaptionBoxOnCanvas(ctx, {
  W, H, cx, cy, tokens, template, latinFont, devanagariFont, primaryColor, accentColor, isDeva,
}) {
  const layout = template?.layoutMode || 'minimal_open';
  const box = template?.boxStyle || {};
  const fullText = tokens.map((t) => t.text).join(' ');
  const fontFam = isDeva ? `"${devanagariFont}", sans-serif` : `"${latinFont}", sans-serif`;
  const fontSize = isDeva ? 56 : 48;
  const italicPrefix = template?.italic ? 'italic ' : '';

  ctx.save();
  ctx.font = `${italicPrefix}800 ${fontSize}px ${fontFam}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const textW = Math.min(W * 0.86, ctx.measureText(fullText).width + 44);
  const boxH = fontSize * 1.65;
  const bx = cx - textW / 2;
  const by = cy - boxH / 2;

  const echoText = tokens.map((token) => token.echoText || '').filter(Boolean).join(' ');
  const drawEcho = () => {
    if (!echoText) return;
    ctx.save();
    ctx.font = `${italicPrefix}600 ${Math.round(fontSize * 0.42)}px ${fontFam}`;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 8;
    ctx.fillText(echoText, cx, cy + boxH * 0.58, W * 0.82);
    ctx.restore();
  };

  const boxGradient = (value) => {
    if (typeof value !== 'string') return value || 'rgba(18,18,28,0.72)';
    if (!value.startsWith('linear-gradient')) return value;
    const colors = value.match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]*\)/g) || [];
    if (colors.length < 2) return 'rgba(18,18,28,0.72)';
    const gradient = ctx.createLinearGradient(bx, by, bx + textW, by + boxH);
    colors.slice(0, 4).forEach((color, i, arr) => gradient.addColorStop(i / (arr.length - 1), color));
    return gradient;
  };

  // Offset comic / slab shadows
  if (layout === 'comic_box' || layout === 'dialogue_card') {
    const isRedSlab = (box.offsetShadow || '').includes('#dc2626');
    ctx.fillStyle = isRedSlab ? '#dc2626' : '#09090f';
    drawRoundedRect(ctx, bx + 12, by + 12, textW, boxH, 4);
    ctx.fill();
    if (isRedSlab) {
      ctx.strokeStyle = '#09090f';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    ctx.fillStyle = box.bg?.startsWith('#') ? box.bg : '#fef9c3';
    drawRoundedRect(ctx, bx, by, textW, boxH, 4);
    ctx.fill();
    ctx.strokeStyle = '#09090f';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = primaryColor || '#09090f';
    ctx.fillText(fullText, cx, cy, W * 0.82);
    drawEcho();
    ctx.restore();
    return;
  }

  // Stacked frosted dark-crimson alert card
  if (layout === 'alert_stack') {
    const grad = ctx.createLinearGradient(bx, by, bx + textW, by + boxH);
    grad.addColorStop(0, 'rgba(18,12,16,0.82)');
    grad.addColorStop(1, 'rgba(127,29,29,0.58)');
    ctx.fillStyle = grad;
    drawRoundedRect(ctx, bx - 16, by, textW + 32, boxH, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(254,202,202,0.42)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.fillText('⚠', bx + 14, cy);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(fullText, cx + 10, cy, W * 0.78);
    drawEcho();
    ctx.restore();
    return;
  }

  // Open hero gradient / retro / comic stroke text
  if (box.heroGradientClass === 'ls-gradient-lime') {
    const g = ctx.createLinearGradient(cx, cy - fontSize / 2, cx, cy + fontSize / 2);
    g.addColorStop(0, '#f7fee7');
    g.addColorStop(0.5, '#bef264');
    g.addColorStop(1, '#84cc16');
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(132,204,22,0.45)';
    ctx.shadowBlur = 24;
    ctx.fillText(fullText, cx, cy, W * 0.88);
    drawEcho();
    ctx.restore();
    return;
  }

  if (box.heroGradientClass === 'ls-gradient-gold') {
    const g = ctx.createLinearGradient(cx, cy - fontSize / 2, cx, cy + fontSize / 2);
    g.addColorStop(0, '#fffbeb');
    g.addColorStop(0.48, '#fde68a');
    g.addColorStop(1, '#d97706');
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(245,158,11,0.45)';
    ctx.shadowBlur = 22;
    ctx.fillText(fullText, cx, cy, W * 0.88);
    drawEcho();
    ctx.restore();
    return;
  }

  if (box.textClass?.includes('ls-stroke')) {
    const poster = box.textClass.includes('poster');
    ctx.strokeStyle = poster ? '#450a0a' : '#09090f';
    ctx.lineWidth = poster ? 7 : 9;
    ctx.lineJoin = 'round';
    ctx.strokeText(fullText, cx, cy, W * 0.88);
    ctx.fillStyle = primaryColor || (poster ? '#fde047' : '#fef9c3');
    ctx.fillText(fullText, cx, cy, W * 0.88);
    drawEcho();
    ctx.restore();
    return;
  }

  if (layout === 'ransom_collage') {
    const colors = template?.decorations?.ransomBgPalette || ['#fef08a', '#ffffff', '#f9a8d4', '#18181b'];
    const gap = 10;
    const sizes = tokens.map((token) => {
      ctx.font = `${italicPrefix}800 ${fontSize}px ${fontFam}`;
      return Math.min(W * 0.68, ctx.measureText(token.text).width + 26);
    });
    const total = sizes.reduce((sum, size) => sum + size, 0) + gap * Math.max(0, sizes.length - 1);
    let x = cx - Math.min(total, W * 0.9) / 2;
    tokens.forEach((token, i) => {
      const width = sizes[i];
      const color = colors[i % colors.length];
      ctx.fillStyle = color;
      ctx.fillRect(x, cy - boxH * 0.35, width, boxH * 0.7);
      ctx.strokeStyle = '#09090f';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, cy - boxH * 0.35, width, boxH * 0.7);
      ctx.fillStyle = color === '#18181b' || color === '#09090f' ? '#ffffff' : '#09090f';
      ctx.fillText(token.text, x + width / 2, cy, width - 12);
      x += width + gap;
    });
    drawEcho();
    ctx.restore();
    return;
  }

  const hasCard =
    ['glass_pill', 'magazine_rule', 'terminal_box', 'polaroid_tape', 'shayari_card'].includes(layout) ||
    (box.bg && box.bg !== 'transparent');
  if (hasCard) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = boxGradient(box.bg);
    const radius = Number.parseFloat(box.radius) || 12;
    drawRoundedRect(ctx, bx - 12, by - 4, textW + 24, boxH + 8, radius);
    ctx.fill();
    ctx.shadowBlur = 0;

    const borderMatch = String(box.border || '').match(/([\d.]+)px\s+solid\s+(.+)/i);
    if (borderMatch) {
      ctx.strokeStyle = borderMatch[2].trim();
      ctx.lineWidth = Number(borderMatch[1]);
      drawRoundedRect(ctx, bx - 12, by - 4, textW + 24, boxH + 8, radius);
      ctx.stroke();
    }

    if (layout === 'magazine_rule') {
      ctx.textAlign = 'center';
      ctx.font = '600 13px sans-serif';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(template?.decorations?.kickerText || 'FEATURED LYRIC', cx, by + 16, textW);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(bx - 2, by + 25, textW + 4, 1);
    }
    if (layout === 'polaroid_tape') {
      ctx.fillStyle = 'rgba(254,243,199,0.78)';
      ctx.fillRect(bx - 4, by - 7, 54, 11);
      ctx.fillRect(bx + textW - 50, by - 7, 54, 11);
    }
    ctx.restore();
  }

  // Default fallback
  ctx.shadowColor = 'rgba(0,0,0,0.9)';
  ctx.shadowBlur = 20;
  ctx.fillStyle = accentColor || primaryColor || '#ffffff';
  ctx.fillText(fullText, cx, cy, W * 0.88);
  drawEcho();
  ctx.restore();
}
