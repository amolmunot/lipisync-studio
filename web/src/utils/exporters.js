import {
  paintStageOverlayOnCanvas,
  paintStyledCaptionBoxOnCanvas,
  paintVenetianFlashOnCanvas,
} from './canvasStylePainter';

const DEVA_RX = /[\u0900-\u097F]/;

function loadImageForCanvas(src) {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

export function getWordDisplayText(word, scriptMode = 'mix', wIdx = 0, lIdx = 0) {
  const en = word.en || word.raw || word.hi || '';
  const hi = word.hi || word.raw || word.en || '';
  switch (scriptMode) {
    case 'english': return en;
    case 'hinglish': return en;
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
  const totalMs = Math.round(Math.max(0, Number(sec) || 0) * 1000);
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor((totalMs % 3_600_000) / 60_000);
  const r = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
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
  boxY, syncOffset, textCase = 'normal', template, depthMaskUrl,
  width = 720, height = 1280, fit = 'cover',
  filename = 'lipisync-reel.webm', format = 'webm',
  download = true, frameRate = 30, videoBitsPerSecond = 8_000_000,
  onProgress,
}) {
  // Start playback while the export button's user activation is still active.
  // Loading a depth mask below may yield to another task and cause browsers to
  // reject a later play() call for audio/video elements.
  let playbackError = null;
  let playbackReady = Promise.resolve();
  if (mediaEl) {
    try {
      mediaEl.currentTime = 0;
    } catch {}
    playbackReady = Promise.resolve(mediaEl.play()).catch((err) => {
      playbackError = err;
    });
  }

  const depthMaskImage = template?.depthBehind ? await loadImageForCanvas(depthMaskUrl) : null;
  await playbackReady;
  if (playbackError) throw new Error(`Media playback could not start for export: ${playbackError.message}`);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const stream = canvas.captureStream(frameRate);
  if (mediaEl && typeof mediaEl.captureStream === 'function') {
    try {
      const mediaStream = mediaEl.captureStream();
      mediaStream.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch {}
  }

  const mimeCandidates = format === 'mp4'
    ? ['video/mp4;codecs=avc1.42E01E', 'video/mp4']
    : ['video/webm;codecs=vp9', 'video/webm'];
  const mimeType = mimeCandidates.find((candidate) =>
    typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(candidate)
  );
  if (!mimeType) {
    stream.getTracks().forEach((track) => track.stop());
    mediaEl?.pause();
    throw new Error(
      format === 'mp4'
        ? 'MP4 recording is not supported by this browser. Use a current mobile Safari/iOS browser.'
        : 'No supported video recording format was found.'
    );
  }
  let recorder;
  try {
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond,
      audioBitsPerSecond: 192_000,
    });
  } catch (err) {
    stream.getTracks().forEach((track) => track.stop());
    mediaEl?.pause();
    throw err;
  }
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  const totalSec = Math.min(duration || 10, 60);
  const startWall = performance.now();
  let lastLineIdx = -1;
  let flashUntil = 0;
  let rafId = null;
  let recordingStarted = false;

  try {
    recorder.start();
    recordingStarted = true;
    if (mediaEl) mediaEl.currentTime = 0;

    await new Promise((resolve, reject) => {
      const tick = () => {
        try {
          const elapsed = (performance.now() - startWall) / 1000;
          const mediaTime = mediaEl?.currentTime || 0;
          const t = mediaEl && !mediaEl.paused ? mediaTime : elapsed;
          const eff = t + (syncOffset || 0);

          const grad = ctx.createLinearGradient(0, 0, 0, height);
          grad.addColorStop(0, '#1e1033');
          grad.addColorStop(0.5, '#121120');
          grad.addColorStop(1, '#08080e');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height);

          if (mediaEl && mediaIsVideo && mediaEl.readyState >= 2) {
            const sourceWidth = mediaEl.videoWidth || width;
            const sourceHeight = mediaEl.videoHeight || height;
            const sourceRatio = sourceWidth / sourceHeight;
            const canvasRatio = width / height;
            let drawWidth = width;
            let drawHeight = height;
            let drawX = 0;
            let drawY = 0;
            if (fit === 'contain') {
              if (sourceRatio > canvasRatio) {
                drawHeight = width / sourceRatio;
                drawY = (height - drawHeight) / 2;
              } else {
                drawWidth = height * sourceRatio;
                drawX = (width - drawWidth) / 2;
              }
            } else if (sourceRatio > canvasRatio) {
              drawWidth = height * sourceRatio;
              drawX = (width - drawWidth) / 2;
            } else {
              drawHeight = width / sourceRatio;
              drawY = (height - drawHeight) / 2;
            }
            ctx.drawImage(mediaEl, drawX, drawY, drawWidth, drawHeight);
          }

          paintStageOverlayOnCanvas(ctx, width, height, template?.hudOverlay, t);

          const lineIdx = lines.findIndex((l) => eff >= l.start && eff <= (l.display_end || l.end));
          if (
            lineIdx >= 0 &&
            lineIdx !== lastLineIdx &&
            (template?.cutTransition === 'venetian' || revealMode === 'venetian_flash')
          ) {
            flashUntil = performance.now() + 220;
          }
          lastLineIdx = lineIdx;
          const line = lineIdx >= 0 ? lines[lineIdx] : null;
          if (line) {
            const yPos = (boxY / 100) * height;
            const tokens = line.words
              .map((word, index) => ({ word, index }))
              .filter(({ word: w }) => {
                if (revealMode === 'word_pop' || revealMode === 'kinetic_slam') {
                  return eff >= w.start && eff <= w.end;
                }
                if (['word_buildup', 'buildup_highlight', 'typewriter_cursor', 'venetian_flash', 'blur_focus', 'split_curtain'].includes(revealMode)) {
                  return eff >= w.start;
                }
                return true;
              })
              .map(({ word: w, index: wi }) => {
                let text = getWordDisplayText(w, scriptMode, wi, lineIdx);
                if (textCase === 'upper') text = text.toUpperCase();
                if (textCase === 'lower') text = text.toLowerCase();
                const echoText = revealMode === 'dual_script_echo'
                  ? (DEVA_RX.test(text) ? (w.en || w.raw || '') : (w.hi || w.raw || ''))
                  : '';
                return { text, echoText };
              });
            const text = tokens.map((token) => token.text).join(' ');
            const isDeva = DEVA_RX.test(text);
            paintStyledCaptionBoxOnCanvas(ctx, {
              W: width,
              H: height,
              cx: width / 2,
              cy: yPos,
              tokens,
              template,
              latinFont,
              devanagariFont,
              primaryColor,
              accentColor: line.has_alaap && alaapVisualEffect !== 'off' ? accentColor : primaryColor || accentColor,
              isDeva,
            });
          }

          if (depthMaskImage) ctx.drawImage(depthMaskImage, 0, 0, width, height);
          if (performance.now() < flashUntil) paintVenetianFlashOnCanvas(ctx, width, height);

          onProgress?.(Math.min(99, Math.round((t / totalSec) * 100)));
          if (t >= totalSec || (mediaEl && mediaEl.ended) || elapsed >= totalSec + 3) resolve();
          else rafId = requestAnimationFrame(tick);
        } catch (err) {
          reject(err);
        }
      };
      rafId = requestAnimationFrame(tick);
    });

    recorder.stop();
    const blob = await done;
    onProgress?.(100);
    if (download) downloadBlob(filename, blob);
    return blob;
  } finally {
    if (rafId !== null) cancelAnimationFrame(rafId);
    if (recordingStarted && recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
    mediaEl?.pause();
  }
}
