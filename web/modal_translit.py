import os
import re

import modal

APP_NAME = "lipisync-translit"
MODEL_DIR = "/models/indicxlit"
DEVA_RX = re.compile(r"[\u0900-\u097F]")
EDGE_PUNCT_RX = re.compile(r"^([^\w\u0900-\u097F]*)(.*?)([^\w\u0900-\u097F]*)$")


def download_models():
    from huggingface_hub import snapshot_download

    snapshot_download(
        repo_id="Singla0009/all-indic-transliteration",
        local_dir=MODEL_DIR,
        allow_patterns=[
            "indicxlit_ct2_fp32/*",
            "indicxlit_indic_en_ct2_fp32/*",
        ],
    )


image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install("fastapi[standard]", "ctranslate2", "huggingface_hub")
    .run_function(download_models)
)

app = modal.App(APP_NAME)
_translators = {}


def get_translator(direction: str):
    import ctranslate2

    if direction not in _translators:
        sub = (
            "indicxlit_ct2_fp32"
            if direction == "en_to_hi"
            else "indicxlit_indic_en_ct2_fp32"
        )
        _translators[direction] = ctranslate2.Translator(
            os.path.join(MODEL_DIR, sub),
            device="cpu",
            compute_type="int8",
        )
    return _translators[direction]


def run_batch(direction: str, words: list[str], lang: str = "hi") -> dict[str, str]:
    if not words:
        return {}

    unique = list(dict.fromkeys([w for w in words if isinstance(w, str) and w.strip()]))
    parts = []
    batch_tokens = []
    idx_map = []

    for w in unique:
        match = EDGE_PUNCT_RX.match(w)
        prefix, core, suffix = match.groups() if match else ("", w, "")
        parts.append((w, prefix, core, suffix))
        if not core:
            continue
        norm_core = core.lower() if direction == "en_to_hi" else core
        batch_tokens.append([f"__{lang}__"] + list(norm_core))
        idx_map.append(len(parts) - 1)

    out = {w: w for w in unique}
    if not batch_tokens:
        return out

    translator = get_translator(direction)
    chunk_size = 128
    for start in range(0, len(batch_tokens), chunk_size):
        chunk = batch_tokens[start : start + chunk_size]
        results = translator.translate_batch(chunk, beam_size=8)
        for offset, result in enumerate(results):
            orig, prefix, _core, suffix = parts[idx_map[start + offset]]
            converted = (
                "".join(result.hypotheses[0]).strip()
                if result.hypotheses
                else _core
            )
            out[orig] = f"{prefix}{converted}{suffix}"

    return out


@app.function(image=image, cpu=1, memory=1024)
@modal.fastapi_endpoint(method="POST")
def transliterate(body: dict):
    raw_words = body.get("words") or []
    lang = str(body.get("lang") or "hi").strip().lower() or "hi"

    unique = list(
        dict.fromkeys([str(w).strip() for w in raw_words if str(w).strip()])
    )
    latin_words = [w for w in unique if not DEVA_RX.search(w)]
    deva_words = [w for w in unique if DEVA_RX.search(w)]

    en_to_hi = run_batch("en_to_hi", latin_words, lang=lang)
    hi_to_en = run_batch("hi_to_en", deva_words, lang=lang)

    results = {}
    for word in unique:
        if DEVA_RX.search(word):
            results[word] = {"en": hi_to_en.get(word, word), "hi": word}
        else:
            results[word] = {"en": word, "hi": en_to_hi.get(word, word)}

    return {"results": results, "count": len(results), "lang": lang}
