"""Stage 4: Timestamp-Locked Dual-Script Transliteration + STRICT Alaap-Only Stylizer.

Core guarantees enforced BOTH in the LLM prompt AND programmatically in Python:
  1. TIMESTAMPS ARE 100% IMMUTABLE — the LLM never receives or returns timestamps;
     original word start/end/orig_end/alaap_duration values are strictly preserved.
  2. NON-ALAAP LYRICS ARE NEVER DISTURBED — only words acoustically flagged with
     `is_alaap=True` are allowed to receive trailing vowel stretch + '...'
     (e.g., 'Jaanu' -> 'Jaanuuuu...', 'जानू' -> 'जानू...').
  3. DUAL-SCRIPT + AESTHETIC MIX — produces natural Roman Hinglish (`en`), authentic
     Devanagari (`hi`, including phonetic Devanagari for English songs), and Aesthetic
     Mix script tags + emphasis scale for every word.
"""

import json
import logging
import math
import re
from typing import Any, Dict, List, Optional

from config import CONFIG

logger = logging.getLogger("lipisync.llm")


def _deterministic_alaap_stretch(word_text: str, is_devanagari: bool = False) -> str:
    """Fallback / safeguard: cleanly stretch trailing vowel + '...' for an alaap word."""
    clean = (word_text or "").strip()
    if not clean:
        return clean
    if clean.endswith("..."):
        return clean
    clean = clean.rstrip(".,!?")

    if is_devanagari:
        # In Devanagari, stretching the final vowel sign/character + '...' looks natural & poetic
        return f"{clean}..."

    # Latin / Hinglish: extend the trailing vowel (or last letter if vowel-like) + '...'
    m = re.search(r"([aeiouAEIOU])([hHyY]?)$", clean)
    if m:
        vowel = m.group(1)
        trailing = m.group(2)
        stem = clean[: m.start()]
        return f"{stem}{vowel * 4}{trailing}..."
    return f"{clean}{clean[-1] * 2}..."


def _extract_json_payload(raw_text: str) -> Any:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    return json.loads(text)


def _call_gemini_json(
    prompt: str,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
) -> Any:
    # None means use the server configuration; an explicit empty string means
    # the caller wants deterministic, offline behavior (for example in tests).
    key = CONFIG.gemini_api_key if api_key is None else api_key
    if not key:
        raise ValueError("GEMINI_API_KEY is not configured.")

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=key)
    response = client.models.generate_content(
        model=(model or CONFIG.gemini_model).strip(),
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.2,
        ),
    )
    return _extract_json_payload(response.text)


def enrich_lines_with_scripts_and_alaap(
    lines: List[Dict[str, Any]],
    detected_language: str = "hi",
    api_key: Optional[str] = None,
    gemini_model: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Add `en` (Hinglish/Latin), `hi` (Devanagari), `mixScript`, `scale`, and
    STRICT alaap-only vowel stretch + '...' while hard-locking timestamps & word count."""
    if not lines:
        return []

    # Prepare compact, index-locked payload (NO timestamps sent to LLM!)
    compact_input = []
    for l_idx, line in enumerate(lines):
        compact_input.append(
            {
                "l": l_idx,
                "w": [
                    {
                        "i": w_idx,
                        "t": w["text"],
                        "alaap": bool(w.get("is_alaap", False)),
                        "hold": round(float(w.get("alaap_duration", 0.0)), 2),
                    }
                    for w_idx, w in enumerate(line["words"])
                ],
            }
        )

    prompt = f"""You are the LipiSync Bilingual Music Lyric & Alaap Typography Engine.
Input detected language: {detected_language}.

You will receive a JSON array of lyric lines, each with indexed words `w: [{{i, t, alaap, hold}}]`.
For EVERY SINGLE WORD (keeping the EXACT same line count and EXACT same word count/indices):
1. `en`: Natural Romanized Hinglish (if Hindi/Punjabi/Urdu) or exact original English word.
   - Example: "धीरे" -> "Dheere", "ज़रा" -> "Zara", "ओके" -> "Oke", "जानू" -> "Jaanu".
2. `hi`: Authentic Devanagari script (if Hindi/Urdu/Punjabi) OR natural phonetic Devanagari (if English).
   - Example: "Baby" -> "बेबी", "Midnight" -> "मिडनाइट", "Dheere" -> "धीरे".
3. `mix`: Either "en" or "hi" for Aesthetic Mixed-Script styling (make emotional hero words "hi" and setup words "en", and contrast repeated phrases like "Pehli Baar" in "en" then "पहली बार" in "hi").
4. `scale`: Visual size multiplier between 0.85 and 1.55 (hero words and alaap words get 1.25–1.55).

CRITICAL STRICT ALAAP RULE (MUST OBEY 100%):
- If `alaap` is `false`: DO NOT invent, add, remove, or alter the lyric word at all! Never add "..." or stretched letters to non-alaap words.
- ONLY if `alaap` is `true`: Stretch the trailing vowel sound of THAT specific word naturally and append "..." (e.g., if `t` is "Jaanu" or "जानू" with `alaap: true`, output `en`: "Jaanuuuu..." and `hi`: "जानू..."). Longer `hold` (e.g. > 2.0s) can use 4–5 repeated vowels before "...".
- NEVER disturb any other word in the line!

Return strict JSON array matching exact indices:
[
  {{
    "l": 0,
    "w": [
      {{"i": 0, "en": "...", "hi": "...", "mix": "en", "scale": 1.0}}
    ]
  }}
]

INPUT:
{json.dumps(compact_input, ensure_ascii=False)}
"""

    llm_map: Dict[int, Dict[int, Dict[str, Any]]] = {}
    try:
        parsed = _call_gemini_json(prompt, api_key=api_key, model=gemini_model)
        if isinstance(parsed, list):
            for item in parsed:
                l_idx = int(item.get("l", -1))
                w_map = {}
                for wi in item.get("w", []):
                    w_map[int(wi.get("i", -1))] = wi
                llm_map[l_idx] = w_map
    except Exception as err:
        logger.warning("Gemini dual-script enrichment fell back to deterministic mode: %s", err)

    # Programmatic Lock & Merge: Timestamps and non-alaap words are strictly guarded
    enriched_lines: List[Dict[str, Any]] = []
    for l_idx, line in enumerate(lines):
        w_map = llm_map.get(l_idx, {})
        out_words = []
        for w_idx, orig_w in enumerate(line["words"]):
            ai_w = w_map.get(w_idx, {})
            orig_text = orig_w["text"]
            is_alaap = bool(orig_w.get("is_alaap", False))

            en_text = str(ai_w.get("en") or orig_text).strip()
            hi_text = str(ai_w.get("hi") or orig_text).strip()
            mix_script = "hi" if ai_w.get("mix") == "hi" else "en"
            try:
                scale = float(ai_w.get("scale") or (1.32 if is_alaap else 1.0))
            except (TypeError, ValueError):
                scale = 1.32 if is_alaap else 1.0
            if not math.isfinite(scale):
                scale = 1.32 if is_alaap else 1.0
            scale = round(max(0.75, min(1.75, scale)), 2)

            if is_alaap:
                # Guarantee trailing vowel stretch + '...' on alaap words
                if not en_text.endswith("..."):
                    en_text = _deterministic_alaap_stretch(en_text, is_devanagari=False)
                if not hi_text.endswith("..."):
                    hi_text = _deterministic_alaap_stretch(hi_text, is_devanagari=True)
            else:
                # Hard safeguard: NEVER let LLM inject '...' onto non-alaap words
                if en_text.endswith("...") and not orig_text.endswith("..."):
                    en_text = en_text.rstrip(".")
                if hi_text.endswith("...") and not orig_text.endswith("..."):
                    hi_text = hi_text.rstrip(".")

            out_words.append(
                {
                    "id": f"w_{l_idx}_{w_idx}",
                    "en": en_text,
                    "hi": hi_text,
                    "raw": orig_text,
                    "script": mix_script,
                    "scale": scale,
                    "color": None,
                    # HARD-LOCKED TIMESTAMPS (untouched by LLM)
                    "start": orig_w["start"],
                    "end": orig_w["end"],
                    "orig_end": orig_w.get("orig_end", orig_w["end"]),
                    "is_alaap": is_alaap,
                    "alaap_duration": orig_w.get("alaap_duration", 0.0),
                    "sustain_tail_sec": orig_w.get("sustain_tail_sec", 0.0),
                }
            )

        enriched_lines.append(
            {
                "id": line["id"],
                "start": line["start"],
                "end": line["end"],
                "display_end": line.get("display_end", line["end"]),
                "bridged_gap": bool(line.get("bridged_gap", False)),
                "has_alaap": bool(line.get("has_alaap", False)),
                "words": out_words,
            }
        )

    return enriched_lines


def generate_vibe_blueprint(
    vibe_description: str,
    sample_lyrics: str,
    api_key: Optional[str] = None,
    gemini_model: Optional[str] = None,
) -> Dict[str, Any]:
    """AI Vibe & Font Director: suggests paired Latin + Devanagari fonts, colors,
    reveal mode, motion effect, and alaap visual effect for the reel's mood."""
    options = {
        "fontPairId": [
            "editorial_romance", "modern_reel", "royal_cinema", "street_hype",
            "soft_lofi", "handwritten_diary",
        ],
        "revealMode": [
            "buildup_highlight", "word_buildup", "word_pop", "karaoke_line",
            "kinetic_slam", "blur_focus", "split_curtain", "typewriter_cursor",
            "stagger_cards", "venetian_flash", "dual_script_echo",
        ],
        "wordTransition": [
            "smooth_rise", "snap_pop", "whip_tilt", "magnetic_kerning",
            "elastic_pop", "blur_focus", "ink_dissolve", "glitch_snap",
            "split_curtain", "glow_rise",
        ],
        "motionEffect": ["none", "float_drift", "pulse_glow", "neon_flicker", "beat_breathe"],
        "sizingStyle": [
            "uniform", "en_small_hi_big", "en_big_hi_small", "top_big_bottom_small",
            "last_word_bigger", "crescendo", "hero_emphasizer", "random_editorial",
        ],
        "alaapVisualEffect": [
            "ethereal_bloom", "gold_shimmer", "chroma_kick", "halo_expand",
            "silk_fade", "neon_pulse", "off",
        ],
    }
    prompt = f"""You are an Instagram Reels & Bollywood Lyric Typography Director.
Video Vibe / Description: {vibe_description}
Sample Lyrics: {sample_lyrics}

Pick the best matching aesthetic. Use only these exact IDs:
{json.dumps(options)}
- primaryColor: hex color (high contrast on dark video)
- accentColor: hex color (for active word & Devanagari hero accents)
- moodTag: short 2-3 word label

Return one JSON object only.
"""
    result = _call_gemini_json(prompt, api_key=api_key, model=gemini_model)
    if not isinstance(result, dict):
        return {}

    safe_result: Dict[str, Any] = {}
    for field, allowed in options.items():
        value = result.get(field)
        if value in allowed:
            safe_result[field] = value

    for field in ("primaryColor", "accentColor"):
        value = result.get(field)
        if isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", value):
            safe_result[field] = value

    mood_tag = result.get("moodTag")
    if isinstance(mood_tag, str):
        safe_result["moodTag"] = mood_tag.strip()[:48]
    return safe_result
