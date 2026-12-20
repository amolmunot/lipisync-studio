const DEVA_RX = /[\u0900-\u097F]/;

export function getWordDisplayText(word, scriptMode = 'mix', wIdx = 0, lIdx = 0) {
  const en = word.en || word.raw || word.hi || '';
  const hi = word.hi || word.raw || word.en || '';
  switch (scriptMode) {
    case 'english': return en;
    case 'devanagari': return hi;
    case 'alternate_line': return lIdx % 2 === 0 ? en : hi;
    case 'alternate_word': return wIdx % 2 === 0 ? en : hi;
    case 'alaap_focus': return word.is_alaap ? hi : en;
    case 'random_mix': return (wIdx + lIdx) % 2 === 0 ? hi : en;
    case 'mix':
    default: return word.script === 'hi' ? hi : en;
  }
}

function fmtSrtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = Math.floor(s % 60);
  const ms = Math.round((s - Math.floor(s)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function exportSRT(lines, scriptMode = 'mix') {
  return lines
    .map((line, i) => {
      const text = line.words.map((w, wi) => getWordDisplayText(w, scriptMode, wi, i)).join(' ');
      return `${i + 1}\n${fmtSrtTime(line.start)} --> ${fmtSrtTime(line.display_end || line.end)}\n${text}`;
    })
    .join('\n\n');
}

export function exportVTT(lines, scriptMode = 'mix') {
  const body = lines
    .map((line, i) => {
      const text = line.words.map((w, wi) => getWordDisplayText(w, scriptMode, wi, i)).join(' ');
      return `${fmtSrtTime(line.start).replace(',', '.')} --> ${fmtSrtTime(line.display_end || line.end).replace(',', '.')}\n${text}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${body}`;
}

export function exportProjectJSON(payload) {
  return JSON.stringify({ version: '6.2.0', ...payload }, null, 2);
}

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  if (content instanceof Blob) {
    downloadBlob(filename, content);
    return;
  }
  downloadBlob(filename, new Blob([content], { type: mime }));
}

export async function exportWebMVideo({
  mediaEl, mediaIsVideo, duration, lines, scriptMode, revealMode,
  alaapVisualEffect, latinFont, devanagariFont, primaryColor, accentColor,
  boxY, syncOffset, onProgress,
}) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d');

  const stream = canvas.captureStream(30);
  if (mediaEl && typeof mediaEl.captureStream === 'function') {
    try {
      const mediaStream = mediaEl.captureStream();
      mediaStream.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch {}
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  recorder.start();
  const totalSec = Math.min(duration || 10, 60);
  const startWall = performance.now();

  if (mediaEl) {
    mediaEl.currentTime = 0;
    mediaEl.play().catch(() => {});
  }

  await new Promise((resolve) => {
    const tick = () => {
      const elapsed = (performance.now() - startWall) / 1000;
      const t = mediaEl ? mediaEl.currentTime : elapsed;
      const eff = t + (syncOffset || 0);

      const grad = ctx.createLinearGradient(0, 0, 0, 1280);
      grad.addColorStop(0, '#1e1033');
      grad.addColorStop(0.5, '#121120');
      grad.addColorStop(1, '#08080e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 720, 1280);

      if (mediaEl && mediaIsVideo && mediaEl.readyState >= 2) {
        ctx.drawImage(mediaEl, 0, 0, 720, 1280);
      }

      const lineIdx = lines.findIndex((l) => eff >= l.start && eff <= (l.display_end || l.end));
      const line = lineIdx >= 0 ? lines[lineIdx] : null;
      if (line) {
        const yPos = (boxY / 100) * 1280;
        const text = line.words
          .filter((w) => revealMode === 'word_pop' ? (eff >= w.start && eff <= w.end) : true)
          .map((w, wi) => getWordDisplayText(w, scriptMode, wi, lineIdx))
          .join(' ');
        const isDeva = DEVA_RX.test(text);
        ctx.font = `700 44px "${isDeva ? devanagariFont : latinFont}", sans-serif`;
        ctx.textAlign = 'center';
        ctx.shadowColor = line.has_alaap && alaapVisualEffect !== 'off' ? accentColor : 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = line.has_alaap ? 28 : 16;
        ctx.fillStyle = line.has_alaap ? accentColor : primaryColor;
        ctx.fillText(text, 360, yPos);
        ctx.shadowBlur = 0;
      }

      onProgress?.(Math.min(99, Math.round((t / totalSec) * 100)));
      if (t >= totalSec || (mediaEl && mediaEl.ended)) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  recorder.stop();
  if (mediaEl) mediaEl.pause();
  const blob = await done;
  onProgress?.(100);
  downloadBlob('lipisync-reel.webm', blob);
}
