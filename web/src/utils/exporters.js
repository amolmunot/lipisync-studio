import {
  paintStageOverlayOnCanvas,
  paintVenetianFlashOnCanvas,
  renderProductionCaptionFrame,
} from './canvasStylePainter';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import workerURL from '@ffmpeg/ffmpeg/worker?url';
import coreURL from '@ffmpeg/core?url';
import wasmURL from '@ffmpeg/core/wasm?url';
import coreMTURL from '@ffmpeg/core-mt?url';
import coreMTWasmURL from '@ffmpeg/core-mt/wasm?url';

const mediaAudioCapture = new WeakMap();
let ffmpegPromise = null;

function getFFmpeg() {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const useMultiThread =
        typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
      const threadCount = Math.max(
        2,
        Math.min(8, navigator.hardwareConcurrency || 4)
      );
      if (useMultiThread) {
        try {
          const ffmpeg = new FFmpeg();
          await ffmpeg.load({
            classWorkerURL: workerURL,
            coreURL: coreMTURL,
            wasmURL: coreMTWasmURL,
            threads: threadCount,
          });
          return ffmpeg;
        } catch (err) {
          console.warn('Multi-threaded FFmpeg failed to load; falling back to single-threaded core.', err);
        }
      }
      const ffmpeg = new FFmpeg();
      await ffmpeg.load({
        classWorkerURL: workerURL,
        coreURL,
        wasmURL,
      });
      return ffmpeg;
    })().catch((err) => {
      ffmpegPromise = null;
      throw err;
    });
  }
  return ffmpegPromise;
}

async function convertWebMToMp4(webmBlob, onProgress, width = 1080, height = 1920) {
  const h264Level = Math.max(width, height) > 1920 ? '5.1' : '4.1';
  const ffmpeg = await getFFmpeg();
  const inputName = 'lipisync-input.webm';
  const outputName = 'lipisync-output.mp4';
  const progressHandler = ({ progress }) => {
    onProgress?.(92 + Math.round(Math.min(1, Math.max(0, progress)) * 7));
  };

  await ffmpeg.writeFile(inputName, new Uint8Array(await webmBlob.arrayBuffer()));
  ffmpeg.on('progress', progressHandler);
  try {
    const code = await ffmpeg.exec([
      '-y',
      '-i',
      inputName,
      '-map',
      '0:v:0',
      '-map',
      '0:a?',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '16',
      '-pix_fmt',
      'yuv420p',
      '-profile:v',
      'high',
      '-level',
      h264Level,
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-color_range',
      'tv',
      '-threads',
      String(Math.max(2, Math.min(8, navigator.hardwareConcurrency || 4))),
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-movflags',
      '+faststart',
      outputName,
    ]);
    if (code !== 0) {
      throw new Error(`FFmpeg MP4 conversion failed with exit code ${code}.`);
    }
    const data = await ffmpeg.readFile(outputName);
    return new Blob([data], { type: 'video/mp4' });
  } finally {
    ffmpeg.off('progress', progressHandler);
    await Promise.all([
      ffmpeg.deleteFile(inputName).catch(() => {}),
      ffmpeg.deleteFile(outputName).catch(() => {}),
    ]);
  }
}

function createDitheredBackgroundCanvas(width, height, preset) {
  const bg = document.createElement('canvas');
  bg.width = width;
  bg.height = height;
  const bctx = bg.getContext('2d');
  const gradients = {
    midnight: ['#1e1033', '#121120', '#08080e'],
    sunset: ['#431407', '#9f1239', '#7c2d12'],
    aurora: ['#042f2e', '#0f766e', '#312e81'],
    neon: ['#09090b', '#312e81', '#0f172a'],
    paper: ['#fef3c7', '#d6d3d1', '#78716c'],
  };
  const colors = gradients[preset] || gradients.midnight;
  const gradient = bctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, colors[0]);
  gradient.addColorStop(0.58, colors[1]);
  gradient.addColorStop(1, colors[2]);
  bctx.fillStyle = gradient;
  bctx.fillRect(0, 0, width, height);

  // Deterministic noise tile eliminates 8-bit H.264 banding on dark gradients
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const tctx = tile.getContext('2d');
  const imgData = tctx.createImageData(128, 128);
  let seed = 1337;
  for (let i = 0; i < imgData.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const v = 128 + (((seed & 255) / 255) - 0.5) * 52;
    imgData.data[i] = v;
    imgData.data[i + 1] = v;
    imgData.data[i + 2] = v;
    imgData.data[i + 3] = 255;
  }
  tctx.putImageData(imgData, 0, 0);
  const pattern = bctx.createPattern(tile, 'repeat');
  if (pattern) {
    bctx.save();
    bctx.globalCompositeOperation = 'overlay';
    bctx.globalAlpha = 0.045;
    bctx.fillStyle = pattern;
    bctx.fillRect(0, 0, width, height);
    bctx.restore();
  }
  return bg;
}

function canvasToJpegBytes(canvas, quality = 0.93) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode frame for export.'));
          return;
        }
        resolve(new Uint8Array(await blob.arrayBuffer()));
      },
      'image/jpeg',
      quality
    );
  });
}

function canvasToPngBytes(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode transparent overlay frame.'));
          return;
        }
        resolve(new Uint8Array(await blob.arrayBuffer()));
      },
      'image/png'
    );
  });
}

async function getMediaAudioStream(mediaEl) {
  if (!mediaEl) return null;

  let capture = mediaAudioCapture.get(mediaEl);
  if (!capture) {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (AudioContextCtor) {
      try {
        const context = new AudioContextCtor();
        const source = context.createMediaElementSource(mediaEl);
        const destination = context.createMediaStreamDestination();
        source.connect(destination);
        source.connect(context.destination);
        capture = { context, source, destination };
        mediaAudioCapture.set(mediaEl, capture);
      } catch {
        capture = null;
      }
    }
  } else {
    try {
      capture.source.connect(capture.destination);
    } catch {}
  }

  if (capture) {
    try {
      await capture.context.resume();
      if (capture.destination.stream.getAudioTracks().length) {
        return capture.destination.stream;
      }
    } catch {}
  }

  const nativeCapture =
    mediaEl.captureStream || mediaEl.mozCaptureStream || mediaEl.webkitCaptureStream;
  if (nativeCapture) {
    try {
      const stream = nativeCapture.call(mediaEl);
      if (stream?.getAudioTracks().length) return stream;
    } catch {}
  }
  return null;
}

function loadImageForCanvas(src) {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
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
  return JSON.stringify({ version: '6.3.0', ...payload }, null, 2);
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

function resolveRecorderMime(requestedFormat, includeBackground) {
  const mp4List = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
  ];
  const webmList = includeBackground
    ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

  const order = requestedFormat === 'mp4' ? [...mp4List, ...webmList] : webmList;
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mimeType: '', actualFormat: requestedFormat };
  }
  for (const mimeType of order) {
    if (MediaRecorder.isTypeSupported(mimeType)) {
      return {
        mimeType,
        actualFormat: mimeType.includes('mp4') ? 'mp4' : 'webm',
      };
    }
  }
  return { mimeType: '', actualFormat: requestedFormat };
}

function replaceExtension(filename, ext) {
  const base = String(filename || 'lipisync-export').replace(/\.(mp4|webm)$/i, '');
  return `${base}.${ext}`;
}

function seekVideoTo(videoEl, targetTime, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const safeTime = Math.max(0, Math.min(targetTime, Number.isFinite(videoEl.duration) ? Math.max(0, videoEl.duration - 0.001) : targetTime));
    if (Math.abs((videoEl.currentTime || 0) - safeTime) < 0.004 && videoEl.readyState >= 2) {
      resolve();
      return;
    }
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      videoEl.removeEventListener('seeked', done);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    videoEl.addEventListener('seeked', done, { once: true });
    try {
      videoEl.currentTime = safeTime;
    } catch {
      done();
    }
  });
}

function drawFittedVideo(ctx, mediaEl, safeWidth, safeHeight, fit = 'cover') {
  const sw = mediaEl.videoWidth || safeWidth;
  const sh = mediaEl.videoHeight || safeHeight;
  const sr = sw / sh;
  const cr = safeWidth / safeHeight;
  let dw = safeWidth;
  let dh = safeHeight;
  let dx = 0;
  let dy = 0;

  if (fit === 'contain') {
    if (sr > cr) {
      dh = safeWidth / sr;
      dy = (safeHeight - dh) / 2;
    } else {
      dw = safeHeight * sr;
      dx = (safeWidth - dw) / 2;
    }
  } else if (sr > cr) {
    dw = safeHeight * sr;
    dx = (safeWidth - dw) / 2;
  } else {
    dh = safeWidth / sr;
    dy = (safeHeight - dh) / 2;
  }
  ctx.drawImage(mediaEl, dx, dy, dw, dh);
}

/**
 * Tier-1 Production Pipeline for uploaded video MP4 exports:
 * Renders ONLY the transparent PNG caption/overlay layer on Canvas 2D (no video seeking,
 * no canvas tainting, lossless alpha edges) and composites it directly onto the untouched
 * original video + original audio in a single FFmpeg pass.
 */
async function exportOverlayCompositeViaFFmpeg({
  safeWidth,
  safeHeight,
  previewWidth,
  frameRate,
  totalSec,
  fit = 'cover',
  depthMaskImage,
  captionOpts,
  hudOverlay,
  template,
  revealMode,
  videoSrc,
  finalFilename,
  download,
  onProgress,
}) {
  const resp = await fetch(videoSrc);
  if (!resp.ok) {
    throw new Error(`Could not read uploaded video source (${resp.status}).`);
  }
  const videoBytes = new Uint8Array(await resp.arrayBuffer());
  if (!videoBytes.length) {
    throw new Error('Uploaded video source is empty.');
  }

  const ffmpeg = await getFFmpeg();
  const is4K = Math.max(safeWidth, safeHeight) > 2560;
  const exportFps = is4K ? Math.min(30, frameRate) : Math.min(60, Math.max(24, frameRate));
  const h264Level = Math.max(safeWidth, safeHeight) > 1920 ? '5.1' : '4.1';
  const totalFrames = Math.max(1, Math.ceil(totalSec * exportFps));

  const overlayCanvas = document.createElement('canvas');
  overlayCanvas.width = safeWidth;
  overlayCanvas.height = safeHeight;
  const ctx = overlayCanvas.getContext('2d', { alpha: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const videoInputName = 'ls_video_in';
  const outputName = 'lipisync-output.mp4';
  await ffmpeg.writeFile(videoInputName, videoBytes);

  const createdFiles = [];
  let lastLineIdx = -1;
  let flashStartSec = -10;

  for (let i = 0; i < totalFrames; i++) {
    const t = i / exportFps;
    const eff = t + (captionOpts.syncOffset || 0);

    ctx.clearRect(0, 0, safeWidth, safeHeight);
    paintStageOverlayOnCanvas(ctx, safeWidth, safeHeight, hudOverlay || template?.hudOverlay, t);

    const lineIdx = renderProductionCaptionFrame(ctx, {
      ...captionOpts,
      W: safeWidth,
      H: safeHeight,
      previewWidth,
      eff,
    });

    if (
      lineIdx >= 0 &&
      lineIdx !== lastLineIdx &&
      (template?.cutTransition === 'venetian' || revealMode === 'venetian_flash')
    ) {
      flashStartSec = t;
    }
    lastLineIdx = lineIdx;

    if (depthMaskImage) {
      ctx.drawImage(depthMaskImage, 0, 0, safeWidth, safeHeight);
    }

    const flashAge = t - flashStartSec;
    if (flashAge >= 0 && flashAge < 0.22) {
      paintVenetianFlashOnCanvas(ctx, safeWidth, safeHeight, flashAge / 0.22);
    }

    const fname = `ov_${String(i).padStart(5, '0')}.png`;
    const bytes = await canvasToPngBytes(overlayCanvas);
    await ffmpeg.writeFile(fname, bytes);
    createdFiles.push(fname);

    if (i % 6 === 0) {
      onProgress?.(Math.min(68, Math.round(((i + 1) / totalFrames) * 68)));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  onProgress?.(70);
  const progressHandler = ({ progress }) => {
    onProgress?.(70 + Math.round(Math.min(1, Math.max(0, progress)) * 29));
  };
  ffmpeg.on('progress', progressHandler);

  const bgFilter =
    fit === 'contain'
      ? `scale=${safeWidth}:${safeHeight}:force_original_aspect_ratio=decrease,pad=${safeWidth}:${safeHeight}:(ow-iw)/2:(oh-ih)/2,setsar=1`
      : `scale=${safeWidth}:${safeHeight}:force_original_aspect_ratio=increase,crop=${safeWidth}:${safeHeight},setsar=1`;

  const filterComplex = `[0:v]${bgFilter},fps=${exportFps}[bg];[bg][1:v]overlay=0:0:format=auto:shortest=1[out]`;

  try {
    const code = await ffmpeg.exec([
      '-y',
      '-i', videoInputName,
      '-framerate', String(exportFps),
      '-i', 'ov_%05d.png',
      '-filter_complex', filterComplex,
      '-map', '[out]',
      '-map', '0:a:0?',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '16',
      '-pix_fmt', 'yuv420p',
      '-profile:v', 'high',
      '-level', h264Level,
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-color_range', 'tv',
      '-g', String(exportFps * 2),
      '-threads', String(Math.max(2, Math.min(8, navigator.hardwareConcurrency || 4))),
      '-c:a', 'aac',
      '-b:a', '256k',
      '-movflags', '+faststart',
      '-t', totalSec.toFixed(3),
      outputName,
    ]);
    if (code !== 0) {
      throw new Error(`FFmpeg overlay composite failed with exit code ${code}.`);
    }
    const data = await ffmpeg.readFile(outputName);
    const blob = new Blob([data], { type: 'video/mp4' });
    onProgress?.(100);
    if (download) downloadBlob(finalFilename, blob);
    return { blob, format: 'mp4', filename: finalFilename };
  } finally {
    ffmpeg.off('progress', progressHandler);
    await Promise.all([
      ...createdFiles.map((n) => ffmpeg.deleteFile(n).catch(() => {})),
      ffmpeg.deleteFile(videoInputName).catch(() => {}),
      ffmpeg.deleteFile(outputName).catch(() => {}),
    ]);
  }
}

/**
 * Deterministic frame-by-frame FFmpeg MP4 exporter for uploaded videos AND gradient/audio/demo reels.
 * Every single frame is rendered natively on Canvas 2D at exact timestamp `t = frameIdx / fps`
 * with zero dropped frames, full 30/60fps animations, real glows/blurs/gradients, and zero banding.
 */
async function exportFrameExactViaFFmpeg({
  safeWidth,
  safeHeight,
  previewWidth,
  frameRate,
  totalSec,
  bgCanvas,
  videoEl = null,
  fit = 'cover',
  depthMaskImage,
  captionOpts,
  hudOverlay,
  template,
  revealMode,
  audioSrc,
  finalFilename,
  download,
  onProgress,
}) {
  const ffmpeg = await getFFmpeg();
  const is4K = Math.max(safeWidth, safeHeight) > 2560;
  const exportFps = is4K ? Math.min(30, frameRate) : Math.min(60, Math.max(24, frameRate));
  const h264Level = Math.max(safeWidth, safeHeight) > 1920 ? '5.1' : '4.1';
  const totalFrames = Math.max(1, Math.ceil(totalSec * exportFps));
  const jpegQuality = is4K ? 0.93 : 0.96;

  const canvas = document.createElement('canvas');
  canvas.width = safeWidth;
  canvas.height = safeHeight;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const outputName = 'lipisync-output.mp4';
  const audioName = 'ls_audio_in';
  let hasAudio = false;
  let lastLineIdx = -1;
  let flashStartSec = -10;

  if (audioSrc) {
    try {
      const resp = await fetch(audioSrc);
      if (resp.ok) {
        const buf = new Uint8Array(await resp.arrayBuffer());
        if (buf.length > 0) {
          await ffmpeg.writeFile(audioName, buf);
          hasAudio = true;
        }
      }
    } catch {}
  }

  if (videoEl) {
    try {
      videoEl.pause();
    } catch {}
  }

  // Render every frame deterministically into FFmpeg virtual filesystem
  const createdFiles = [];
  for (let i = 0; i < totalFrames; i++) {
    const t = i / exportFps;
    const eff = t + (captionOpts.syncOffset || 0);

    ctx.clearRect(0, 0, safeWidth, safeHeight);
    if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0);
    if (videoEl) {
      await seekVideoTo(videoEl, t);
      if (videoEl.readyState >= 2) {
        drawFittedVideo(ctx, videoEl, safeWidth, safeHeight, fit);
      }
    }

    paintStageOverlayOnCanvas(ctx, safeWidth, safeHeight, hudOverlay || template?.hudOverlay, t);

    const lineIdx = renderProductionCaptionFrame(ctx, {
      ...captionOpts,
      W: safeWidth,
      H: safeHeight,
      previewWidth,
      eff,
    });

    if (
      lineIdx >= 0 &&
      lineIdx !== lastLineIdx &&
      (template?.cutTransition === 'venetian' || revealMode === 'venetian_flash')
    ) {
      flashStartSec = t;
    }
    lastLineIdx = lineIdx;

    if (depthMaskImage) {
      ctx.drawImage(depthMaskImage, 0, 0, safeWidth, safeHeight);
    }

    const flashAge = t - flashStartSec;
    if (flashAge >= 0 && flashAge < 0.22) {
      paintVenetianFlashOnCanvas(ctx, safeWidth, safeHeight, flashAge / 0.22);
    }

    const fname = `f_${String(i).padStart(5, '0')}.jpg`;
    const bytes = await canvasToJpegBytes(canvas, jpegQuality);
    await ffmpeg.writeFile(fname, bytes);
    createdFiles.push(fname);

    // Yield periodically to keep UI responsive
    if (i % 6 === 0) {
      onProgress?.(Math.min(70, Math.round(((i + 1) / totalFrames) * 70)));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  onProgress?.(72);
  const progressHandler = ({ progress }) => {
    onProgress?.(72 + Math.round(Math.min(1, Math.max(0, progress)) * 27));
  };
  ffmpeg.on('progress', progressHandler);

  try {
    const args = ['-y', '-framerate', String(exportFps), '-i', 'f_%05d.jpg'];
    if (hasAudio) args.push('-i', audioName);
    args.push(
      '-map', '0:v:0',
      ...(hasAudio ? ['-map', '1:a:0?'] : []),
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '16',
      '-profile:v', 'high',
      '-level', h264Level,
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-color_range', 'tv',
      '-g', String(exportFps * 2),
      '-threads', String(Math.max(2, Math.min(8, navigator.hardwareConcurrency || 4))),
      ...(hasAudio ? ['-c:a', 'aac', '-b:a', '256k', '-shortest'] : []),
      '-movflags', '+faststart',
      '-t', totalSec.toFixed(3),
      outputName
    );
    const code = await ffmpeg.exec(args);
    if (code !== 0) {
      throw new Error(`FFmpeg export failed with exit code ${code}.`);
    }
    const data = await ffmpeg.readFile(outputName);
    const blob = new Blob([data], { type: 'video/mp4' });
    onProgress?.(100);
    if (download) downloadBlob(finalFilename, blob);
    return { blob, format: 'mp4', filename: finalFilename };
  } finally {
    ffmpeg.off('progress', progressHandler);
    await Promise.all([
      ...createdFiles.map((n) => ffmpeg.deleteFile(n).catch(() => {})),
      hasAudio ? ffmpeg.deleteFile(audioName).catch(() => {}) : Promise.resolve(),
      ffmpeg.deleteFile(outputName).catch(() => {}),
    ]);
  }
}

export async function exportWebMVideo({
  mediaEl,
  fallbackAudioEl = null,
  mediaIsVideo,
  duration,
  lines,
  scriptMode = 'mix',
  bilingualStackMode = 'inline',
  revealMode = 'buildup_highlight',
  wordTransition = 'smooth_rise',
  transitionSpeed = 260,
  motionEffect = 'none',
  sizingStyle = 'uniform',
  alaapVisualEffect = 'ethereal_bloom',
  latinFont,
  devanagariFont,
  primaryColor = '#ffffff',
  accentColor = '#fbbf24',
  paletteColors = null,
  hudOverlay = 'none',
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
  syncOffset = 0,
  textCase = 'normal',
  template,
  depthMaskUrl,
  width = 720,
  height = 1280,
  fit = 'cover',
  filename = 'lipisync-reel.webm',
  format = 'webm',
  download = true,
  frameRate = 30,
  videoBitsPerSecond = 12_000_000,
  includeBackground = true,
  previewBackground = 'midnight',
  previewStageEl = null,
  wordsPerLine = 5,
  onProgress,
  onFormatResolved,
}) {
  const safeWidth = Math.max(2, Math.round(width / 2) * 2);
  const safeHeight = Math.max(2, Math.round(height / 2) * 2);
  const previewWidth = previewStageEl?.getBoundingClientRect?.()?.width || 300;

  const requestedFormat = format;
  const outputFormat =
    requestedFormat === 'mp4' && !includeBackground ? 'webm' : requestedFormat;
  const shouldConvertToMp4 =
    requestedFormat === 'mp4' && includeBackground;
  const finalFilename = replaceExtension(filename, outputFormat);
  onFormatResolved?.({
    requestedFormat,
    actualFormat: outputFormat,
    filename: finalFilename,
  });

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch((err) => {
      console.warn('Font loading failed; using available fonts for export.', err);
    });
  }

  const depthMaskImage =
    includeBackground && template?.depthBehind ? await loadImageForCanvas(depthMaskUrl) : null;

  const bgCanvas = includeBackground
    ? createDitheredBackgroundCanvas(safeWidth, safeHeight, previewBackground)
    : null;

  const mediaDuration =
    mediaEl && Number.isFinite(mediaEl.duration) && mediaEl.duration > 0 ? mediaEl.duration : 0;
  const maxLineEnd = lines.reduce(
    (max, l) => Math.max(max, Number(l.display_end || l.end || 0)),
    0
  );
  const totalSec = mediaDuration || duration || maxLineEnd || 10;

  const captionOpts = {
    lines,
    syncOffset,
    template,
    scriptMode,
    bilingualStackMode,
    revealMode,
    wordTransition,
    transitionSpeed,
    motionEffect,
    sizingStyle,
    alaapVisualEffect,
    latinFont,
    devanagariFont,
    primaryColor,
    accentColor,
    paletteColors,
    strokeWidth,
    shadowBlur,
    pillBg,
    letterSpacing,
    textAlign,
    rotation,
    boxX,
    boxY,
    boxWidth,
    boxHeight,
    wordsPerLine,
    textCase,
  };

  // Production 3-tier deterministic-first pipeline for MP4 exports with background:
  //   Tier 1 (Uploaded video): Lossless transparent PNG caption overlay composited directly onto
  //                            the untouched original video + audio in a single FFmpeg pass.
  //                            (Zero video seeking, zero canvas taint, zero double JPEG loss.)
  //   Tier 2 (Demo / audio-only / Tier-1 fallback): Frame-exact Canvas 2D -> FFmpeg sequence.
  //   Tier 3 (Last resort): Native Canvas 2D real-time MediaRecorder (same caption renderer).
  if (shouldConvertToMp4 && includeBackground) {
    const mediaSrc =
      mediaEl?.currentSrc ||
      mediaEl?.src ||
      fallbackAudioEl?.currentSrc ||
      fallbackAudioEl?.src ||
      null;
    const isVideoInput = Boolean(mediaEl && mediaIsVideo);

    if (isVideoInput && mediaSrc) {
      try {
        return await exportOverlayCompositeViaFFmpeg({
          safeWidth,
          safeHeight,
          previewWidth,
          frameRate,
          totalSec,
          fit,
          depthMaskImage,
          captionOpts,
          hudOverlay,
          template,
          revealMode,
          videoSrc: mediaSrc,
          finalFilename,
          download,
          onProgress,
        });
      } catch (err) {
        console.warn('FFmpeg overlay composite failed; trying frame-exact seek export.', err);
      }
    }

    try {
      return await exportFrameExactViaFFmpeg({
        safeWidth,
        safeHeight,
        previewWidth,
        frameRate,
        totalSec,
        bgCanvas,
        videoEl: isVideoInput ? mediaEl : null,
        fit,
        depthMaskImage,
        captionOpts,
        hudOverlay,
        template,
        revealMode,
        audioSrc: mediaSrc,
        finalFilename,
        download,
        onProgress,
      });
    } catch (err) {
      if (!isVideoInput) throw err;
      console.warn('Frame-exact seek export failed; falling back to native Canvas 2D real-time capture.', err);
    }
  }

  // Production path 2: Real-time native Canvas 2D + MediaRecorder for live video backgrounds / transparent WebM
  const recordFormat = requestedFormat === 'mp4' ? 'webm' : requestedFormat;
  const { mimeType, actualFormat: recorderFormat } = resolveRecorderMime(
    recordFormat,
    includeBackground
  );
  if (!mimeType) {
    throw new Error('No supported MediaRecorder video format was found in this browser.');
  }
  if (shouldConvertToMp4 && recorderFormat !== 'webm') {
    throw new Error('This browser cannot record the WebM source needed for MP4 export.');
  }

  let mediaAudioStream = null;
  const audioElForStream = mediaEl || fallbackAudioEl;
  if (audioElForStream) {
    mediaAudioStream = await getMediaAudioStream(audioElForStream);
    try {
      mediaEl?.pause();
      if (mediaEl) mediaEl.currentTime = 0;
    } catch {}
  }

  const canvas = document.createElement('canvas');
  canvas.width = safeWidth;
  canvas.height = safeHeight;
  const ctx = canvas.getContext('2d', { alpha: !includeBackground });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const stream = canvas.captureStream(frameRate);
  if (mediaAudioStream) {
    mediaAudioStream.getAudioTracks().forEach((track) => {
      if (track.readyState === 'live') stream.addTrack(track);
    });
  }

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond,
    audioBitsPerSecond: 256_000,
  });

  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  const done = new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  let lastLineIdx = -1;
  let flashStartSec = -10;
  let rafId = null;
  let recordingStarted = false;
  let endedFlag = false;

  const onEnded = () => {
    endedFlag = true;
  };
  mediaEl?.addEventListener('ended', onEnded, { once: true });

  try {
    if (mediaEl) {
      try {
        mediaEl.pause();
        mediaEl.currentTime = 0;
      } catch {}
    }

    recorder.start(250);
    recordingStarted = true;

    if (mediaEl) {
      await mediaEl.play();
    }

    const startWall = performance.now();

    await new Promise((resolve, reject) => {
      const tick = () => {
        try {
          const wallElapsed = (performance.now() - startWall) / 1000;
          const hasMediaClock = Boolean(mediaEl && !mediaEl.paused && !endedFlag);
          const t = hasMediaClock ? mediaEl.currentTime || 0 : wallElapsed;
          const eff = t + (syncOffset || 0);

          ctx.clearRect(0, 0, safeWidth, safeHeight);

          if (includeBackground) {
            if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0);

            if (mediaEl && mediaIsVideo && mediaEl.readyState >= 2) {
              drawFittedVideo(ctx, mediaEl, safeWidth, safeHeight, fit);
            }

            paintStageOverlayOnCanvas(
              ctx,
              safeWidth,
              safeHeight,
              hudOverlay || template?.hudOverlay,
              t
            );
          }

          const lineIdx = renderProductionCaptionFrame(ctx, {
            ...captionOpts,
            W: safeWidth,
            H: safeHeight,
            previewWidth,
            eff,
          });

          if (
            lineIdx >= 0 &&
            lineIdx !== lastLineIdx &&
            (template?.cutTransition === 'venetian' || revealMode === 'venetian_flash')
          ) {
            flashStartSec = t;
          }
          lastLineIdx = lineIdx;

          if (includeBackground && depthMaskImage) {
            ctx.drawImage(depthMaskImage, 0, 0, safeWidth, safeHeight);
          }
          const flashAge = t - flashStartSec;
          if (includeBackground && flashAge >= 0 && flashAge < 0.22) {
            paintVenetianFlashOnCanvas(ctx, safeWidth, safeHeight, flashAge / 0.22);
          }

          const pct = Math.min(91, Math.round((t / Math.max(0.1, totalSec)) * 91));
          onProgress?.(pct);

          const finishedByMedia = mediaEl
            ? endedFlag || (mediaDuration > 0 && t >= mediaDuration - 0.05)
            : false;
          const finishedByClock = !mediaEl && t >= totalSec;
          const safetyTimeout = wallElapsed > totalSec + 25;

          if (finishedByMedia || finishedByClock || safetyTimeout) {
            resolve();
          } else {
            rafId = requestAnimationFrame(tick);
          }
        } catch (err) {
          reject(err);
        }
      };
      rafId = requestAnimationFrame(tick);
    });

    if (recorder.state !== 'inactive') recorder.stop();
    let blob = await done;
    if (shouldConvertToMp4) {
      onProgress?.(92);
      blob = await convertWebMToMp4(blob, onProgress, safeWidth, safeHeight);
    }
    onProgress?.(100);
    if (download) downloadBlob(finalFilename, blob);
    return { blob, format: outputFormat, filename: finalFilename };
  } finally {
    mediaEl?.removeEventListener('ended', onEnded);
    if (rafId !== null) cancelAnimationFrame(rafId);
    if (recordingStarted && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {}
    }
    const audioCapture = audioElForStream ? mediaAudioCapture.get(audioElForStream) : null;
    if (audioCapture) {
      try {
        audioCapture.source.disconnect(audioCapture.destination);
      } catch {}
    }
    stream.getTracks().forEach((track) => track.stop());
    mediaEl?.pause();
  }
}