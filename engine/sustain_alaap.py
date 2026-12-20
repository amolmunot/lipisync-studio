"""Stage 3: Acoustic Vocal Sustain & Alaap Tail Extender + Instagram Phrase Continuity.

Solves the exact 'Oke Jaanuuuuu...' problem:
  1. Loads the isolated 16kHz vocal stem (zero beat interference).
  2. Computes high-resolution 20ms RMS loudness envelope + pYIN vocal pitch voicing.
  3. After every line's final word (and any mid-line held word with a gap after it),
     scans forward on the vocal stem while the singer is STILL holding the vowel/pitch.
  4. Extends word.end and line.end right up to the singer's true vocal release.
  5. Flags words with sustained vocal tails / long held notes as `is_alaap = True`
     with exact `alaap_duration` so Stage 4 (LLM) and the Web Studio trigger:
       - Strict alaap-only trailing vowel stretch + '...' (e.g., 'Jaanu' -> 'Jaanuuuu...')
       - Synchronized Alaap Visual Bloom / Letter-Stretch / Shimmer effects.
  6. Applies Instagram-style Soft Linger Buffer + Short-Gap Bridging so captions
     never blink harshly blank between short breaths.
"""

import logging
from typing import Any, Dict, List, Tuple

import librosa
import numpy as np

from config import CONFIG

logger = logging.getLogger("lipisync.sustain")


def _compute_vocal_tracks(
    vocals_16k_wav: str,
    sr: int = 16000,
    hop_length: int = 320,  # 20ms per frame at 16kHz
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, float]:
    """Extract RMS energy envelope and voiced-pitch mask from the isolated vocal stem."""
    y, sr = librosa.load(vocals_16k_wav, sr=sr, mono=True)
    duration = float(len(y)) / float(sr) if len(y) > 0 else 0.0

    if len(y) < hop_length * 2:
        zeros = np.zeros(1, dtype=np.float32)
        return zeros, zeros.astype(bool), np.array([0.0]), duration

    rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=hop_length)[0]
    times = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop_length)

    # Pitch/voicing detection helps distinguish true held high notes & humming
    # from quiet reverb decay or breath noise.
    try:
        _, voiced_flag, voiced_probs = librosa.pyin(
            y,
            fmin=librosa.note_to_hz("C2"),
            fmax=librosa.note_to_hz("C6"),
            sr=sr,
            frame_length=1024,
            hop_length=hop_length,
        )
        min_len = min(len(rms), len(voiced_flag))
        rms = rms[:min_len]
        times = times[:min_len]
        voiced_mask = np.asarray(voiced_flag[:min_len], dtype=bool) | (
            np.nan_to_num(voiced_probs[:min_len], nan=0.0) >= 0.35
        )
    except Exception as pyin_err:
        logger.warning("pYIN voicing skipped (%s); falling back to RMS-only sustain.", pyin_err)
        voiced_mask = rms > np.percentile(rms, 45)

    return rms, voiced_mask, times, duration


def extend_vocal_sustains_and_alaaps(
    lines: List[Dict[str, Any]],
    vocals_16k_wav: str,
    alaap_min_hold_sec: float = None,
    linger_buffer_sec: float = None,
    gap_bridge_max_sec: float = None,
) -> Dict[str, Any]:
    """Extend word/line endings through sustained singing notes & flag alaaps."""
    if not lines:
        return {"lines": [], "duration": 0.0, "alaap_count": 0, "waveform": []}

    min_hold = alaap_min_hold_sec if alaap_min_hold_sec is not None else CONFIG.alaap_min_hold_sec
    linger = linger_buffer_sec if linger_buffer_sec is not None else CONFIG.linger_buffer_sec
    bridge_max = gap_bridge_max_sec if gap_bridge_max_sec is not None else CONFIG.gap_bridge_max_sec

    rms, voiced_mask, times, audio_duration = _compute_vocal_tracks(vocals_16k_wav)
    if len(rms) == 0:
        return {"lines": lines, "duration": audio_duration, "alaap_count": 0, "waveform": []}

    # Adaptive noise floor & active vocal threshold based on this song's vocal stem
    nonzero_rms = rms[rms > 1e-5]
    if len(nonzero_rms) > 10:
        # Include silent frames when estimating the floor. Using only nonzero
        # frames treats every sung frame as background noise in clean stems,
        # which can make the sustain threshold higher than the voice itself.
        noise_floor = float(np.percentile(rms, 15))
        median_vocal = float(np.percentile(nonzero_rms, 65))
    else:
        noise_floor = 0.002
        median_vocal = 0.05

    sustain_rms_thresh = max(noise_floor * 2.2, median_vocal * 0.14)
    strong_rms_thresh = max(noise_floor * 3.0, median_vocal * 0.22)
    frame_dt = float(times[1] - times[0]) if len(times) > 1 else 0.02

    alaap_count = 0

    for line_idx, line in enumerate(lines):
        words = line.get("words") or []
        if not words:
            continue

        next_line_start = (
            lines[line_idx + 1]["start"]
            if line_idx + 1 < len(lines)
            else audio_duration
        )

        # Check every word in the line that has trailing room (especially the final word!)
        for w_idx, word in enumerate(words):
            is_last_word = w_idx == len(words) - 1
            hard_cap = (
                max(word["end"], next_line_start - 0.06)
                if is_last_word
                else max(word["end"], words[w_idx + 1]["start"] - 0.03)
            )
            max_scan_end = min(hard_cap, word["end"] + CONFIG.max_sustain_scan_sec, audio_duration)

            orig_end = float(word["end"])
            word["orig_end"] = round(orig_end, 3)

            if max_scan_end > orig_end + frame_dt * 2:
                # Reference energy during the sung word itself
                ws_i = int(np.searchsorted(times, word["start"]))
                we_i = int(np.searchsorted(times, orig_end))
                cap_i = int(np.searchsorted(times, max_scan_end))

                word_slice = rms[max(0, ws_i) : max(ws_i + 1, min(len(rms), we_i + 1))]
                word_peak = float(np.max(word_slice)) if len(word_slice) > 0 else median_vocal
                local_thresh = max(sustain_rms_thresh, word_peak * 0.14)

                # Scan forward until vocal energy AND pitch voicing genuinely drop out
                consecutive_drop = 0
                max_grace_frames = 5  # Tolerate brief vibrato dips (~100ms)
                last_active_frame = we_i

                for fi in range(we_i, min(len(rms), cap_i)):
                    energy_ok = rms[fi] >= local_thresh
                    voiced_ok = bool(voiced_mask[fi]) and rms[fi] >= (local_thresh * 0.72)
                    strong_hum = rms[fi] >= strong_rms_thresh

                    if energy_ok or voiced_ok or strong_hum:
                        last_active_frame = fi
                        consecutive_drop = 0
                    else:
                        consecutive_drop += 1
                        if consecutive_drop >= max_grace_frames:
                            break

                extended_end = float(times[min(last_active_frame, len(times) - 1)]) + frame_dt
                extended_end = min(extended_end, max_scan_end)
                if extended_end > orig_end + 0.05:
                    word["end"] = round(extended_end, 3)

            # Determine if this word is an Alaap / Sustained Note
            total_dur = round(word["end"] - word["start"], 3)
            tail_ext = round(word["end"] - orig_end, 3)

            is_alaap = (
                (is_last_word and (tail_ext >= CONFIG.alaap_min_extension_sec or total_dur >= min_hold))
                or (not is_last_word and total_dur >= (min_hold + 0.35))
            )

            word["is_alaap"] = bool(is_alaap)
            word["alaap_duration"] = total_dur if is_alaap else 0.0
            word["sustain_tail_sec"] = tail_ext
            if is_alaap:
                alaap_count += 1

        # Update line end to cover the full extended final note
        line["start"] = words[0]["start"]
        line["end"] = round(max(line["end"], words[-1]["end"]), 3)
        line["has_alaap"] = any(w.get("is_alaap") for w in words)

    # Instagram-Style Phrase Continuity:
    # 1) Soft linger buffer after every line ends (prevents abrupt disappearance)
    # 2) Bridge short breath gaps (< gap_bridge_max_sec) so screen never flashes blank
    for i, line in enumerate(lines):
        if i + 1 < len(lines):
            next_start = lines[i + 1]["start"]
            gap = next_start - line["end"]
            if 0 < gap <= bridge_max:
                # Keep current line softly visible right up until next line arrives
                line["display_end"] = round(next_start - 0.04, 3)
                line["bridged_gap"] = True
            elif gap > bridge_max:
                line["display_end"] = round(min(line["end"] + linger, next_start - 0.05), 3)
                line["bridged_gap"] = False
            else:
                line["display_end"] = line["end"]
                line["bridged_gap"] = False
        else:
            line["display_end"] = round(min(audio_duration, line["end"] + linger), 3)
            line["bridged_gap"] = False

    # Downsample RMS into 160 waveform bars for the Frontend Edit Captions scrubber
    waveform = []
    if len(rms) > 0:
        peak = float(np.max(rms)) or 1.0
        norm = rms / peak
        bins = np.array_split(norm, min(160, len(norm)))
        waveform = [round(float(np.max(b)), 3) for b in bins]

    logger.info(
        "Sustain & Alaap analysis complete: %d lines, %d alaap/sustained words detected.",
        len(lines),
        alaap_count,
    )
    return {
        "lines": lines,
        "duration": round(audio_duration, 3),
        "alaap_count": alaap_count,
        "waveform": waveform,
    }
