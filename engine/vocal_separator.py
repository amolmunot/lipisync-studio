"""Stage 1: FFmpeg Audio Extraction + ONNX / BS-RoFormer / Demucs v4 Vocal Separation.

Separates uploaded songs or videos into a clean vocal stem (for ultra-accurate
lyric alignment and alaap sustain tracking) while leaving the original mix untouched.
"""

import gc
import inspect
import logging
import os
import subprocess
import threading
from typing import Dict, Optional

from config import CONFIG

logger = logging.getLogger("lipisync.separator")


def extract_audio_wav(input_path: str, output_wav: str, sample_rate: int = 44100) -> str:
    """Extract stereo WAV from any video or audio container via FFmpeg."""
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        input_path,
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        str(sample_rate),
        "-ac",
        "2",
        output_wav,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg audio extraction failed: {proc.stderr[-500:]}")
    return output_wav


def downsample_mono_16k(input_wav: str, output_wav: str) -> str:
    """Convert clean vocal stem to 16kHz mono WAV optimal for Whisper & librosa."""
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        input_wav,
        "-ac",
        "1",
        "-ar",
        "16000",
        "-acodec",
        "pcm_s16le",
        output_wav,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg 16kHz resample failed: {proc.stderr[-500:]}")
    return output_wav


class VocalSeparator:
    """Low-memory wrapper around python-audio-separator (unloads after each job)."""

    _lock = threading.RLock()
    _separator = None
    _loaded_model: Optional[str] = None

    @classmethod
    def unload(cls) -> None:
        """Explicitly free ONNX/PyTorch memory before Whisper loads."""
        with cls._lock:
            cls._separator = None
            cls._loaded_model = None
        gc.collect()

    @classmethod
    def _ensure_loaded(cls, model_filename: str, output_dir: str):
        from audio_separator.separator import Separator

        os.makedirs(CONFIG.model_cache_dir, exist_ok=True)
        os.makedirs(output_dir, exist_ok=True)

        with cls._lock:
            if cls._separator is None or cls._loaded_model != model_filename:
                logger.info("Loading vocal separation model: %s", model_filename)
                sep = Separator(
                    log_level=logging.WARNING,
                    model_file_dir=CONFIG.model_cache_dir,
                    output_dir=output_dir,
                    output_format="WAV",
                    output_single_stem="Vocals",
                    normalization_threshold=0.95,
                )
                sep.load_model(model_filename=model_filename)
                cls._separator = sep
                cls._loaded_model = model_filename
            else:
                cls._separator.output_dir = output_dir
                model_inst = getattr(cls._separator, "model_instance", None)
                if model_inst is not None and hasattr(model_inst, "output_dir"):
                    model_inst.output_dir = output_dir
        return cls._separator

    @staticmethod
    def _run_separate(sep, input_wav: str):
        """Call Separator.separate() compatibly across audio-separator versions."""
        params = inspect.signature(sep.separate).parameters
        if "custom_output_names" in params:
            return sep.separate(input_wav, custom_output_names={"Vocals": "vocals_stem"})
        if "output_names" in params:
            return sep.separate(input_wav, output_names={"Vocals": "vocals_stem"})
        return sep.separate(input_wav)

    @classmethod
    def separate_vocals(
        cls,
        input_media_path: str,
        job_dir: str,
        skip_separation: bool = False,
        model_override: Optional[str] = None,
    ) -> Dict[str, str]:
        """Return paths to full_wav, vocals_wav (44.1k), and vocals_16k_wav."""
        os.makedirs(job_dir, exist_ok=True)
        full_wav = os.path.join(job_dir, "original_mix.wav")
        extract_audio_wav(input_media_path, full_wav, sample_rate=44100)

        vocals_16k = os.path.join(job_dir, "vocals_16k.wav")

        if skip_separation:
            downsample_mono_16k(full_wav, vocals_16k)
            return {
                "full_wav": full_wav,
                "vocals_wav": full_wav,
                "vocals_16k_wav": vocals_16k,
                "separator_used": "bypassed_voiceover",
            }

        target_model = model_override or CONFIG.separator_model
        fallback_model = CONFIG.fallback_separator_model
        used_model = target_model
        vocals_path: Optional[str] = None

        with cls._lock:
            sep = None
            try:
                sep = cls._ensure_loaded(target_model, job_dir)
                out_files = cls._run_separate(sep, full_wav)
                vocals_path = cls._resolve_vocal_file(out_files, job_dir)
            except Exception as primary_err:
                if fallback_model and fallback_model != target_model:
                    logger.warning(
                        "Primary separator (%s) failed: %s. Falling back to %s",
                        target_model,
                        primary_err,
                        fallback_model,
                    )
                    try:
                        used_model = fallback_model
                        sep = cls._ensure_loaded(used_model, job_dir)
                        out_files = cls._run_separate(sep, full_wav)
                        vocals_path = cls._resolve_vocal_file(out_files, job_dir)
                    except Exception as fallback_err:
                        logger.error(
                            "Fallback separator (%s) also failed: %s. Using FFmpeg vocal bandpass fallback.",
                            used_model,
                            fallback_err,
                        )
                else:
                    logger.error(
                        "Primary separator (%s) failed: %s. Using FFmpeg vocal bandpass fallback.",
                        target_model,
                        primary_err,
                    )
            finally:
                # Release separator RAM before Stage 2 loads Whisper
                sep = None
                cls.unload()

        if vocals_path is None:
            eq_fallback = os.path.join(job_dir, "vocals_eq_fallback.wav")
            # Uses only highpass/lowpass for compatibility with older FFmpeg builds (no acompressor)
            proc = subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-i",
                    full_wav,
                    "-af",
                    "highpass=f=130,lowpass=f=7500",
                    eq_fallback,
                ],
                capture_output=True,
                text=True,
            )
            if proc.returncode == 0 and os.path.exists(eq_fallback):
                used_model = "ffmpeg_vocal_bandpass_fallback"
                vocals_path = eq_fallback
            else:
                logger.warning(
                    "FFmpeg vocal bandpass fallback failed (%s). Using original mix WAV.",
                    proc.stderr[-300:],
                )
                used_model = "original_mix_fallback"
                vocals_path = full_wav

        downsample_mono_16k(vocals_path, vocals_16k)
        return {
            "full_wav": full_wav,
            "vocals_wav": vocals_path,
            "vocals_16k_wav": vocals_16k,
            "separator_used": used_model,
        }

    @staticmethod
    def _resolve_vocal_file(out_files, job_dir: str) -> str:
        items = [out_files] if isinstance(out_files, (str, os.PathLike)) else list(out_files or [])
        candidates = []
        for f in items:
            f_str = str(f)
            if os.path.isabs(f_str):
                candidates.append(f_str)
            else:
                candidates.append(os.path.join(job_dir, f_str))
                candidates.append(os.path.abspath(f_str))

        for candidate in candidates:
            if os.path.exists(candidate) and "vocal" in os.path.basename(candidate).lower():
                return candidate
        for candidate in candidates:
            if os.path.exists(candidate):
                return candidate
        raise FileNotFoundError(f"No separated vocal file found in {out_files}")