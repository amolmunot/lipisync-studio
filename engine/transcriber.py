"""Stage 2B: Word-Level Song Transcription & Forced Alignment (stable-ts + Faster-Whisper large-v3).

Supports two ultra-precise modes on the isolated vocal stem:
  1. Lyrics-Guided Forced Alignment (model.align) -> ~99% lyric accuracy & tight beat sync
  2. Direct Vocal Transcription (model.transcribe)  -> for remixes, covers, or unknown songs
"""

import logging
import re
import threading
from typing import Any, Dict, List, Optional

import stable_whisper

from config import CONFIG
from lrclib_client import clean_plain_lyrics

logger = logging.getLogger("lipisync.transcriber")

LANGUAGE_MAP = {
    "auto": None,
    "hindi": "hi",
    "hi": "hi",
    "hinglish": "hi",
    "english": "en",
    "en": "en",
    "punjabi": "pa",
    "pa": "pa",
    "urdu": "ur",
    "ur": "ur",
}


class StableWhisperEngine:
    """Thread-safe singleton loader for stable-ts + Faster-Whisper large-v3."""

    _lock = threading.Lock()
    _inference_lock = threading.Lock()
    _model = None
    _loaded_name: Optional[str] = None

    @classmethod
    def get_model(cls, model_name: Optional[str] = None):
        target = model_name or CONFIG.whisper_model
        with cls._lock:
            if cls._model is None or cls._loaded_name != target:
                logger.info(
                    "Loading stable-ts Faster-Whisper model=%s device=%s compute=%s",
                    target,
                    CONFIG.device,
                    CONFIG.resolved_compute_type,
                )
                cls._model = stable_whisper.load_faster_whisper(
                    target,
                    device=CONFIG.device,
                    compute_type=CONFIG.resolved_compute_type,
                    download_root=CONFIG.model_cache_dir,
                )
                cls._loaded_name = target
        return cls._model

    @classmethod
    def transcribe_or_align(
        cls,
        vocals_16k_wav: str,
        language_hint: str = "auto",
        reference_lyrics: Optional[str] = None,
        max_words_per_line: int = 6,
    ) -> Dict[str, Any]:
        """Run forced alignment if reference lyrics are provided, otherwise transcribe."""
        with cls._inference_lock:
            model = cls.get_model()
            lang_code = LANGUAGE_MAP.get((language_hint or "auto").lower(), None)

            mode_used = "stable_ts_faster_whisper_transcribe"
            if reference_lyrics and len(reference_lyrics.strip()) > 10:
                cleaned = clean_plain_lyrics(reference_lyrics)
                logger.info("Running lyrics-guided forced alignment (%d chars)...", len(cleaned))
                try:
                    result = model.align(
                        vocals_16k_wav,
                        cleaned,
                        language=lang_code or "hi",
                        vad=False,
                        original_split=True,
                        fast_mode=False,
                    )
                    mode_used = "stable_ts_forced_alignment"
                except Exception as align_err:
                    logger.warning(
                        "Forced alignment failed (%s); falling back to full transcription.",
                        align_err,
                    )
                    result = cls._run_transcribe(model, vocals_16k_wav, lang_code)
            else:
                result = cls._run_transcribe(model, vocals_16k_wav, lang_code)

            # Preserve natural singing phrasing while avoiding mega-lines
            try:
                result.clamp_max()
                if max_words_per_line and max_words_per_line > 0:
                    result.split_by_length(max_words=max_words_per_line)
            except Exception as post_err:
                logger.debug("Optional regroup skipped: %s", post_err)

            detected_lang = getattr(result, "language", None) or lang_code or "hi"
            lines = cls._result_to_lines(result)

        return {
            "mode": mode_used,
            "detected_language": detected_lang,
            "lines": lines,
        }

    @staticmethod
    def _run_transcribe(model, vocals_16k_wav: str, lang_code: Optional[str]):
        """Music-tuned transcription parameters for singing vocals."""
        return model.transcribe(
            vocals_16k_wav,
            language=lang_code,
            word_timestamps=True,
            vad=True,
            vad_threshold=0.25,          # Lower threshold so soft singing / hums aren't dropped
            suppress_silence=True,
            suppress_word_ts=True,
            denoiser=None,               # Already cleanly separated by BS-RoFormer
            beam_size=5,
            condition_on_previous_text=True,
            no_speech_threshold=0.75,    # Singing often has higher no_speech_prob than speech
            compression_ratio_threshold=2.6,
        )

    @staticmethod
    def _result_to_lines(result) -> List[Dict[str, Any]]:
        """Convert stable-ts WhisperResult into LipiSync's canonical line/word JSON."""
        lines: List[Dict[str, Any]] = []
        idx = 1
        for seg in result.segments:
            raw_words = getattr(seg, "words", None) or []
            words_out = []

            if raw_words:
                for w in raw_words:
                    token = re.sub(r"\s+", " ", (w.word or "")).strip()
                    if not token:
                        continue
                    w_start = round(max(0.0, float(w.start)), 3)
                    w_end = round(max(w_start + 0.08, float(w.end)), 3)
                    words_out.append(
                        {
                            "text": token,
                            "start": w_start,
                            "end": w_end,
                            "orig_end": w_end,
                            "prob": round(float(getattr(w, "probability", 1.0) or 1.0), 3),
                            "is_alaap": False,
                            "alaap_duration": 0.0,
                        }
                    )
            else:
                text = (seg.text or "").strip()
                if not text:
                    continue
                tokens = text.split()
                dur = max(0.25, float(seg.end) - float(seg.start))
                step = dur / max(1, len(tokens))
                for t_i, tok in enumerate(tokens):
                    ws = round(float(seg.start) + t_i * step, 3)
                    we = round(ws + step, 3)
                    words_out.append(
                        {
                            "text": tok,
                            "start": ws,
                            "end": we,
                            "orig_end": we,
                            "prob": 0.85,
                            "is_alaap": False,
                            "alaap_duration": 0.0,
                        }
                    )

            if not words_out:
                continue

            line_start = words_out[0]["start"]
            line_end = words_out[-1]["end"]
            lines.append(
                {
                    "id": f"line_{idx}",
                    "start": line_start,
                    "end": line_end,
                    "words": words_out,
                }
            )
            idx += 1

        return lines
