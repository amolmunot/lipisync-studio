"""LipiSync Open-Source FastAPI Server.

Endpoints:
  GET  /api/health           -> Engine hardware & loaded models status
  GET  /api/lrclib/search    -> Free official song lyrics lookup (LRCLIB)
  POST /api/transcribe       -> Full 4-stage pipeline:
                                1) BS-RoFormer / Demucs vocal separation
                                2) LRCLIB + stable-ts Faster-Whisper large-v3
                                3) Librosa RMS+pYIN Vocal Sustain & Alaap Extender
                                4) Timestamp-Locked Dual-Script & Strict Alaap Stylizer
  POST /api/vibe-style       -> AI Vibe, Paired Font & Alaap Visual Director
"""

import logging
import os
import shutil
import tempfile
import time
import uuid
from base64 import b64encode
from typing import Optional

from fastapi import FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool
import soundfile as sf

from config import CONFIG
from lrclib_client import fetch_best_lyrics, search_lrclib
from script_alaap_llm import enrich_lines_with_scripts_and_alaap, generate_vibe_blueprint
from sustain_alaap import extend_vocal_sustains_and_alaaps
from transcriber import StableWhisperEngine
from vocal_separator import VocalSeparator

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("lipisync.api")

app = FastAPI(
    title="LipiSync Open-Source Audio Precision Engine",
    version="6.0.0",
    description="Vocal Separation + LRCLIB Forced Alignment + stable-ts Faster-Whisper large-v3 + Alaap Sustain Sync + Bilingual Typography",
)

origins = [o.strip() for o in CONFIG.cors_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins if origins else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class VibeRequest(BaseModel):
    vibe: str
    sample_lyrics: str = ""


@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "version": "6.0.0",
        "device": CONFIG.device,
        "compute_type": CONFIG.resolved_compute_type,
        "separator_model": CONFIG.separator_model,
        "whisper_model": CONFIG.whisper_model,
        "gemini_configured": bool(CONFIG.gemini_api_key),
    }


@app.get("/api/lrclib/search")
async def api_lrclib_search(
    q: Optional[str] = Query(default=None),
    track_name: Optional[str] = Query(default=None),
    artist_name: Optional[str] = Query(default=None),
):
    try:
        items = await search_lrclib(query=q, track_name=track_name, artist_name=artist_name)
        return {"results": items}
    except Exception as e:
        logger.error("LRCLIB search error: %s", e)
        raise HTTPException(status_code=502, detail=f"LRCLIB lookup failed: {e}")


@app.post("/api/transcribe")
async def api_transcribe(
    file: UploadFile = File(...),
    language: str = Form("auto"),
    content_type: str = Form("song"),          # "song" | "voiceover"
    song_title: str = Form(""),
    artist_name: str = Form(""),
    reference_lyrics: str = Form(""),
    skip_enrichment: bool = Form(False),
    auto_fetch_lrclib: bool = Form(True),
    enable_alaap_extend: bool = Form(True),
    max_words_per_line: int = Form(6, ge=1, le=20),
    x_gemini_key: Optional[str] = Header(default=None),
    x_gemini_model: Optional[str] = Header(default=None),
):
    t0 = time.perf_counter()
    job_id = uuid.uuid4().hex[:10]
    os.makedirs(CONFIG.work_dir, exist_ok=True)
    job_dir = tempfile.mkdtemp(prefix=f"lipisync_{job_id}_", dir=CONFIG.work_dir)

    try:
        # Save uploaded audio/video file
        ext = os.path.splitext(file.filename or "upload.mp4")[1] or ".mp4"
        input_path = os.path.join(job_dir, f"input{ext}")
        with open(input_path, "wb") as out_f:
            while chunk := await file.read(1024 * 1024):
                out_f.write(chunk)

        # STAGE 1: Vocal Separation (bypass if user explicitly chooses voiceover)
        skip_sep = content_type.lower() == "voiceover"
        sep_info = await run_in_threadpool(
            VocalSeparator.separate_vocals,
            input_path,
            job_dir,
            skip_separation=skip_sep,
        )

        # STAGE 2A: Optional Automatic LRCLIB Official Lyrics Lookup
        used_lyrics = reference_lyrics.strip()
        lrclib_match = None
        if not used_lyrics and auto_fetch_lrclib and song_title.strip():
            lrclib_match = await fetch_best_lyrics(
                track_name=song_title.strip(),
                artist_name=artist_name.strip() or None,
            )
            if lrclib_match and lrclib_match.get("plainLyrics"):
                used_lyrics = lrclib_match["plainLyrics"]

        # STAGE 2B: stable-ts + Faster-Whisper large-v3 (Forced Alignment or Transcription)
        asr_out = await run_in_threadpool(
            StableWhisperEngine.transcribe_or_align,
            sep_info["vocals_16k_wav"],
            language,
            used_lyrics or None,
            max_words_per_line,
        )

        # STAGE 3: Vocal Sustain & Alaap Tail Extender + Instagram Phrase Continuity
        if enable_alaap_extend and content_type.lower() == "song":
            sustain_out = await run_in_threadpool(
                extend_vocal_sustains_and_alaaps,
                asr_out["lines"],
                sep_info["vocals_16k_wav"],
            )
        else:
            sustain_out = {
                "lines": asr_out["lines"],
                "duration": float(sf.info(sep_info["full_wav"]).duration),
                "alaap_count": 0,
                "waveform": [],
            }

        # STAGE 4: Optional server-side dual-script enrichment.
        # The browser can choose a separate LLM or IndicXlit architecture.
        if skip_enrichment:
            enriched_lines = sustain_out["lines"]
        else:
            enriched_lines = await run_in_threadpool(
                enrich_lines_with_scripts_and_alaap,
                sustain_out["lines"],
                asr_out["detected_language"],
                x_gemini_key or CONFIG.gemini_api_key,
                (x_gemini_model or CONFIG.gemini_model).strip(),
            )

        audio_base64 = None
        if sustain_out["duration"] <= 120:
            with open(sep_info["full_wav"], "rb") as audio_file:
                audio_base64 = b64encode(audio_file.read()).decode("ascii")

        elapsed = round(time.perf_counter() - t0, 2)
        return {
            "job_id": job_id,
            "elapsed_sec": elapsed,
            "pipeline": {
                "separator": sep_info["separator_used"],
                "alignment_mode": asr_out["mode"],
                "detected_language": asr_out["detected_language"],
                "lrclib_matched": bool(lrclib_match),
                "alaap_words_detected": sustain_out["alaap_count"],
                "total_words": sum(len(line.get("words", [])) for line in enriched_lines),
                "asr_provider": "python_engine:stable_ts_faster_whisper",
                "enrichment_mode": "browser" if skip_enrichment else "server",
            },
            "duration": sustain_out["duration"],
            "waveform": sustain_out["waveform"],
            "lines": enriched_lines,
            "audio_base64": audio_base64,
        }
    except Exception as exc:
        logger.exception("Pipeline failed for job %s", job_id)
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)


@app.post("/api/vibe-style")
async def api_vibe_style(
    req: VibeRequest,
    x_gemini_key: Optional[str] = Header(default=None),
    x_gemini_model: Optional[str] = Header(default=None),
):
    try:
        style = await run_in_threadpool(
            generate_vibe_blueprint,
            req.vibe,
            req.sample_lyrics,
            x_gemini_key or CONFIG.gemini_api_key,
            (x_gemini_model or CONFIG.gemini_model).strip(),
        )
        return {"style": style}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Vibe generation failed: {e}")
