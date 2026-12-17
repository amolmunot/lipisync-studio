function fmtSrtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const ms = Math.round((s - Math.floor(s)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function fmtVttTime(sec) {
  return fmtSrtTime(sec).replace(',', '.');
}

function deterministicPickHi(word, wordIndex = 0, lineIndex = 0) {
  const seedStr = `${lineIndex}-${wordIndex}-${word?.en || ''}-${word?.hi || ''}`;
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = ((hash << 5) - hash + seedStr.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 2 === 0;
}

export function getWordDisplayText(word, scriptMode = 'mix', wordIndex = 0, lineIndex = 0) {
  if (!word) return '';
  if (scriptMode === 'hinglish') return word.en ?? word.hi ?? '';
  if (scriptMode === 'devanagari') return word.hi ?? word.en ?? '';
  if (scriptMode === 'random_mix') {
    if (!word.en) return word.hi ?? '';
    if (!word.hi) return word.en;
    return deterministicPickHi(word, wordIndex, lineIndex) ? word.hi : word.en;
  }
  if (scriptMode === 'alternate_words') {
    return wordIndex % 2 === 1 ? (word.hi ?? word.en ?? '') : (word.en ?? word.hi ?? '');
  }
  if (scriptMode === 'alternate_lines') {
    return lineIndex % 2 === 1 ? (word.hi ?? word.en ?? '') : (word.en ?? word.hi ?? '');
  }
  if (scriptMode === 'alaap_devanagari') {
    return word.is_alaap ? (word.hi ?? word.en ?? '') : (word.en ?? word.hi ?? '');
  }
  // Default 'mix'
  return word.script === 'hi' ? (word.hi ?? word.en ?? '') : (word.en ?? word.hi ?? '');
}

export function exportSRT(lines, scriptMode = 'mix') {
  return lines
    .map((line, lIdx) => {
      const text = line.words.map((w, wIdx) => getWordDisplayText(w, scriptMode, wIdx, lIdx)).join(' ');
      return `${lIdx + 1}\n${fmtSrtTime(line.start)} --> ${fmtSrtTime(line.display_end || line.end)}\n${text}\n`;
    })
    .join('\n');
}

export function exportVTT(lines, scriptMode = 'mix') {
  const body = lines
    .map((line, lIdx) => {
      const text = line.words.map((w, wIdx) => getWordDisplayText(w, scriptMode, wIdx, lIdx)).join(' ');
      return `${fmtVttTime(line.start)} --> ${fmtVttTime(line.display_end || line.end)}\n${text}\n`;
    })
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

export function exportProjectJSON(projectState) {
  return JSON.stringify(
    {
      format: 'lipisync-project-v7',
      exportedAt: new Date().toISOString(),
      ...projectState,
    },
    null,
    2
  );
}

export function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportWebMVideo({
  mediaEl,
  mediaIsVideo = false,
  duration = 10,
  lines = [],
  scriptMode = 'mix',
  revealMode = 'buildup_highlight',
  alaapVisualEffect = 'ethereal_bloom',
  latinFont = 'Playfair Display',
  devanagariFont = 'Rozha One',
  primaryColor = '#ffffff',
  accentColor = '#fbbf24',
  boxY = 56,
  syncOffset = 0,
  onProgress = () => {},
}) {
  const width = 720;
  const height = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const stream = canvas.captureStream(30);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_500_000 });
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

  const totalDur = Math.max(1, Number(duration) || 10);
  const fps = 30;
  const totalFrames = Math.ceil(totalDur * fps);

  recorder.start();

  for (let frame = 0; frame <= totalFrames; frame++) {
    const t = Math.min(totalDur, frame / fps);
    const effT = t + syncOffset;

    if (mediaEl && mediaIsVideo && mediaEl.readyState >= 2) {
      mediaEl.currentTime = t;
      await new Promise((r) => setTimeout(r, 12));
      ctx.drawImage(mediaEl, 0, 0, width, height);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#1a102b');
      grad.addColorStop(0.5, '#121324');
      grad.addColorStop(1, '#090910');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    const activeLineIndex = lines.findIndex((l) => effT >= l.start && effT <= (l.display_end || l.end));
    const activeLine = activeLineIndex >= 0 ? lines[activeLineIndex] : null;
    if (activeLine) {
      const indexedVisibleWords = activeLine.words
        .map((w, wIdx) => ({ w, wIdx }))
        .filter(({ w }) => {
          if (revealMode === 'word_pop') return effT >= w.start && effT <= w.end;
          if (revealMode === 'karaoke_line') return true;
          return effT >= w.start;
        });

      const baseY = (boxY / 100) * height + 40;
      const rendered = indexedVisibleWords.map(({ w, wIdx }) => {
        const txt = getWordDisplayText(w, scriptMode, wIdx, activeLineIndex);
        const isDeva = /[\u0900-\u097F]/.test(txt);
        const isActive = effT >= w.start && effT <= w.end;
        const size = Math.round(48 * (w.scale || 1) * (isDeva ? 1.12 : 1));
        const font = `bold ${size}px "${isDeva ? devanagariFont : latinFont}", sans-serif`;
        ctx.font = font;
        const wPx = ctx.measureText(txt).width;
        return { w, txt, isActive, size, font, wPx };
      });

      const gap = 18;
      const totalW = rendered.reduce((acc, item) => acc + item.wPx, 0) + Math.max(0, rendered.length - 1) * gap;
      let cursorX = (width - totalW) / 2;

      for (const item of rendered) {
        ctx.font = item.font;
        ctx.textBaseline = 'middle';
        ctx.shadowColor = item.isActive && item.w.is_alaap && alaapVisualEffect !== 'off'
          ? 'rgba(251, 191, 36, 0.95)'
          : 'rgba(0, 0, 0, 0.88)';
        ctx.shadowBlur = item.isActive && item.w.is_alaap ? 28 : 16;
        ctx.fillStyle = item.isActive && (revealMode === 'buildup_highlight' || revealMode === 'karaoke_line')
          ? accentColor
          : primaryColor;
        ctx.fillText(item.txt, cursorX, baseY);
        cursorX += item.wPx + gap;
      }
      ctx.shadowBlur = 0;
    }

    if (frame % 5 === 0) {
      onProgress(Math.min(99, Math.round((frame / totalFrames) * 100)));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await new Promise((resolve) => {
    recorder.onstop = resolve;
    recorder.stop();
  });

  onProgress(100);
  const blob = new Blob(chunks, { type: 'video/webm' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'lipisync-reel.webm';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}