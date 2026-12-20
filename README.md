# LipiSync Studio — Open-Source Music Lyric & Mixed-Script Reels Caption Platform

**LipiSync** is an open-source, creator-grade lyric captioning studio built specifically for **songs, Instagram Reels, YouTube Shorts, and bilingual music edits** (Hindi, Hinglish, Devanagari, Punjabi, English, and mixed-script typography).

Unlike standard talking-head caption tools that garble lyrics over loud beats, force a single writing script, and flash blank screens during held high notes (*alaaps*), LipiSync uses a **4-Stage Music Precision Engine**:

1. **Stage 1 — Surgical Vocal Separation (`BS-RoFormer` / `Demucs v4`):** Splits the uploaded song/video into a clean vocal stem and an untouched instrumental track so drums and bass never corrupt timing.
2. **Stage 2 — Instagram-Grade Sync (`LRCLIB` + `stable-ts` + `Faster-Whisper large-v3`):**
   - **Path A (Lyrics-First Forced Alignment):** Fetches verified lyrics from the free, open-source **LRCLIB** database and runs word-level forced alignment directly against the isolated vocal stem.
   - **Path B (Full Vocal ASR):** For covers, remixes, or voiceovers, runs `stable-ts` wrapped `Faster-Whisper large-v3` on the clean vocal stem for rock-solid word timestamps.
3. **Stage 3 — Acoustic Vocal Sustain & Alaap Tail Extender (`librosa` RMS + `pYIN` Pitch):** Tracks the isolated vocal stem after each word ends so sustained high notes and *alaaps* (e.g., *"Oye Jaanuuuuu..."*) stay visible right up to the final breath—plus Instagram-style gap bridging and soft linger fade-outs.
4. **Stage 4 — Timestamp-Locked Dual-Script & Strict Alaap Stylizer (Gemini):**
   - Converts every word into **Hinglish**, **Devanagari** (including phonetic Devanagari for English tracks), and **Aesthetic Mix** (*"Dheere Dheere ज़रा गम देना"*).
   - **Strict Alaap Lock:** The LLM is strictly constrained to *never* alter timestamps and *never* modify non-alaap lyrics—on acoustically detected *alaap* words only, it stretches the trailing vowel and appends `...` (e.g., `Jaanu` → `Jaanuuuu...` / `जानू...`).
   - Triggers automatic **Alaap Visual Polish** (*Ethereal Bloom*, *Letter-Stretch*, *Golden Pitch Shimmer*, *Aura Pulse*) in sync with the singer's sustained note.

---

## Quick Start (Local Development)

### 1. Clone & Configure
```bash
cp .env.example .env
# Add your GEMINI_API_KEY inside .env
```

### 2. Run the Python Audio Precision Engine (`/engine`)
> Requires Python 3.10+ and **FFmpeg** installed on your system (`brew install ffmpeg` or `sudo apt install ffmpeg`).

```bash
cd engine
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8000 --reload
```

### 3. Run the Creator Web Studio (`/web`)
```bash
cd web
npm install
npm run dev
```
Open `http://localhost:5173`, upload any song or video, and start creating!

---

## Public Hosting

### Frontend (`/web`) → Vercel (Free)
1. Push this repo to GitHub.
2. Import the repo in **Vercel**, set **Root Directory** to `web`.
3. Add environment variables in Vercel Dashboard:
   - `GEMINI_API_KEY` (used by `/api/gemini.js` and never embedded in the built frontend)
   - `GROQ_API_KEY` (used by `/api/transcribe.js` for the Whisper proxy)
   - `VITE_ENGINE_URL` (the public URL of your deployed `/engine` below)
4. Click **Deploy** — you immediately get a shareable public URL (`https://your-lipisync.vercel.app`).

### Backend Audio Engine (`/engine`) — Pick One:
1. **Modal.com Serverless GPU:**
   ```bash
   pip install modal
   modal setup
   modal secret create lipisync-secrets GEMINI_API_KEY=your_key_here
   cd engine && modal deploy modal_app.py
   ```
   Copy the printed Modal endpoint URL into `VITE_ENGINE_URL` on Vercel.
2. **Hugging Face Spaces:**
   Upload the contents of `engine/` to a Docker Space. The included `Dockerfile` and `huggingface_space/README.md` provide the app entrypoint.
3. **1-Click Free Google Colab GPU:**
   Open `engine/notebooks/LipiSync_Colab_Server.ipynb` in Google Colab (T4 GPU), run all cells, and paste the generated public Cloudflare Tunnel URL directly into LipiSync Studio's **Engine Settings**.

---

## Architecture Overview

```text
[Uploaded Video/Song]
        │
        ├─(Keep untouched original audio/video for 9:16 export)
        │
        ▼
[Stage 1: FFmpeg + BS-RoFormer / Demucs v4]  ──► Clean Isolated Vocal Stem (.wav)
        │
        ▼
[Stage 2: LRCLIB Lookup + stable-ts (Faster-Whisper large-v3)]
        │  • Path A: Forced alignment against official song lyrics
        │  • Path B: Direct vocal-stem transcription
        ▼
[Stage 3: Librosa RMS + pYIN Sustain & Alaap Tail Extender]
        │  • Extends held notes ("Oye Jaanuuuuu...") until vocal dies out
        │  • Flags words with is_alaap=true + alaap_duration
        │  • Instagram-style Soft Linger & Gap Bridging (no blank flashes)
        ▼
[Stage 4: Timestamp-Locked Gemini Dual-Script + Strict Alaap Stylizer]
        │  • Generates Hinglish + Devanagari + Aesthetic Mix
        │  • ONLY stretches trailing vowel + "..." on flagged alaap words
        │  • Hard-locks all other lyrics & exact timestamps in Python
        ▼
[LipiSync Web Studio (/web)]
        │  • 48 categorized creator, comic, luxe, cyber, retro, desi, Instagram, IG Edits, Filmora, CapCut, Premiere, Aesthetic, and Signature templates
        │  • Template-accurate animated previews and a zero-jump resizable drag box
        │  • Automatic Alaap Visual Bloom / Letter-Stretch / Shimmer
        │  • Export: 9:16 .WebM Video, .SRT, .VTT, .JSON
```

## License
MIT — free to use, modify, self-host, and contribute!
