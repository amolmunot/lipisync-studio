"""Serverless GPU Deployment on Modal.com ($0 idle, scales automatically per Reel).

Deploy in 60 seconds:
  pip install modal
  modal setup
  modal secret create lipisync-secrets GEMINI_API_KEY=your_gemini_key
  modal deploy modal_app.py
"""

import modal

app = modal.App("lipisync-precision-engine")

model_volume = modal.Volume.from_name("lipisync-model-cache", create_if_missing=True)

image = (
    modal.Image.debian_slim(python_version="3.10")
    .apt_install("ffmpeg", "libsndfile1", "git")
    .pip_install(
        "fastapi>=0.115.0",
        "uvicorn[standard]>=0.32.0",
        "python-multipart>=0.0.12",
        "pydantic>=2.9.0",
        "python-dotenv>=1.0.1",
        "httpx>=0.27.2",
        "numpy>=1.26.4",
        "scipy>=1.13.0",
        "soundfile>=0.12.1",
        "librosa>=0.10.2",
        "torch>=2.3.0",
        "torchaudio>=2.3.0",
        "faster-whisper>=1.1.0",
        "stable-ts>=2.18.0",
        "audio-separator[gpu]>=0.28.0",
        "google-genai>=1.0.0",
    )
    .add_local_dir(
        ".",
        remote_path="/root/lipisync",
        ignore=[".env", ".env.*", ".venv/", "venv/", "models/", "models_cache/", "tmp/", "__pycache__/"],
    )
)


@app.function(
    image=image,
    gpu="L4",  # Fast & economical GPU (~10-15s per 60s Reel)
    timeout=600,
    scaledown_window=120,
    volumes={"/cache/models": model_volume},
    secrets=[modal.Secret.from_name("lipisync-secrets")],
)
@modal.asgi_app()
def fastapi_app():
    import os
    import sys

    os.environ["LIPISYNC_MODEL_CACHE"] = "/cache/models"
    os.environ["LIPISYNC_DEVICE"] = "cuda"
    os.environ["LIPISYNC_COMPUTE_TYPE"] = "float16"
    sys.path.insert(0, "/root/lipisync")

    from server import app as lipisync_api
    return lipisync_api
