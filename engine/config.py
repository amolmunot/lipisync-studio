"""Centralized configuration for the LipiSync Audio Precision Engine."""

import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

# Load .env from engine/ first, then fallback to project root (.env)
_ENGINE_DIR = Path(__file__).resolve().parent
_ENV_CANDIDATES = [
    _ENGINE_DIR / ".env",
    _ENGINE_DIR.parent / ".env",
    _ENGINE_DIR.parent.parent / ".env",
]
for _env_path in _ENV_CANDIDATES:
    if _env_path.is_file():
        load_dotenv(dotenv_path=_env_path, override=False)


def _detect_device() -> str:
    requested = os.getenv("LIPISYNC_DEVICE", "cpu").strip().lower()
    if requested in ("cuda", "cpu"):
        return requested
    if requested == "auto":
        try:
            import torch
            return "cuda" if torch.cuda.is_available() else "cpu"
        except Exception:
            return "cpu"
    return "cpu"


@dataclass(frozen=True)
class EngineConfig:
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "").strip()
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()

    # Stage 1: Vocal Separation (fast ONNX default + local D: cache)
    separator_model: str = os.getenv(
        "LIPISYNC_SEPARATOR_MODEL",
        "UVR-MDX-NET-Inst_HQ_3.onnx",
    ).strip()
    fallback_separator_model: str = os.getenv(
        "LIPISYNC_FALLBACK_SEPARATOR_MODEL",
        os.getenv("LIPISYNC_FALLBACK_SEPARATOR", "UVR-MDX-NET-Inst_HQ_3.onnx"),
    ).strip()
    model_cache_dir: str = os.getenv(
        "LIPISYNC_MODEL_CACHE_DIR",
        os.getenv("LIPISYNC_MODEL_CACHE", r"D:\Lipisync\lipisync_cache\tmp\lipisync_models"),
    ).strip()
    work_dir: str = os.getenv(
        "LIPISYNC_WORK_DIR",
        r"D:\Lipisync\lipisync_cache\tmp\lipisync_work",
    ).strip()

    # Stage 2: stable-ts + Faster-Whisper
    whisper_model: str = os.getenv(
        "LIPISYNC_WHISPER_MODEL",
        r"D:\Lipisync\Whisper_Model",
    ).strip()
    device: str = _detect_device()
    compute_type: str = os.getenv("LIPISYNC_COMPUTE_TYPE", "int8").strip()

    # Stage 3: Vocal Sustain & Alaap Detection
    alaap_min_hold_sec: float = float(os.getenv("LIPISYNC_ALAAP_MIN_HOLD_SEC", "0.85"))
    alaap_min_extension_sec: float = float(os.getenv("LIPISYNC_ALAAP_MIN_EXT_SEC", "0.35"))
    linger_buffer_sec: float = float(os.getenv("LIPISYNC_LINGER_BUFFER_SEC", "0.32"))
    gap_bridge_max_sec: float = float(os.getenv("LIPISYNC_GAP_BRIDGE_MAX_SEC", "1.20"))
    max_sustain_scan_sec: float = float(os.getenv("LIPISYNC_MAX_SUSTAIN_SCAN_SEC", "6.0"))

    # Server
    cors_origins: str = os.getenv("CORS_ORIGINS", "*").strip()

    @property
    def resolved_compute_type(self) -> str:
        if self.compute_type and self.compute_type.lower() != "auto":
            return self.compute_type
        return "float16" if self.device == "cuda" else "int8"


CONFIG = EngineConfig()