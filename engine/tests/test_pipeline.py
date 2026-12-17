"""Automated verification tests for LipiSync Precision Engine:
  1. Verifies Vocal Sustain & Alaap Tail Extender on a synthetic 'Oye Jaanuuuuu...' singing WAV.
  2. Verifies Strict Alaap-Only Lock (timestamps 100% immutable, non-alaap words untouched,
     alaap words stretched with trailing vowel + '...').
  3. Verifies LRC timestamp parsing & bracketed tag cleanup.
"""

import os
import sys
import tempfile
import unittest
import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from lrclib_client import clean_plain_lyrics, parse_lrc
from script_alaap_llm import enrich_lines_with_scripts_and_alaap
from sustain_alaap import extend_vocal_sustains_and_alaaps


class TestLipiSyncEngine(unittest.TestCase):
    def test_lrc_parser_and_cleanup(self):
        lrc = "[00:01.20] Oye Jaanu\n[00:05.50] Dheere Dheere Zara Gham Dena"
        parsed = parse_lrc(lrc)
        self.assertEqual(len(parsed), 2)
        self.assertAlmostEqual(parsed[0]["start"], 1.2, places=2)
        self.assertAlmostEqual(parsed[0]["end"], 5.5, places=2)
        self.assertEqual(clean_plain_lyrics("[Chorus]\nOye Jaanu"), "Oye Jaanu")

    def test_sustain_alaap_extends_held_note(self):
        sr = 16000
        dur = 7.0
        t = np.linspace(0, dur, int(sr * dur), endpoint=False)
        audio = np.zeros_like(t, dtype=np.float32)

        # Simulate "Oye" (0.5s -> 1.0s) + "Jaanuuuuu" sung from 1.05s all the way to 4.1s (440Hz vibrato!)
        m1 = (t >= 0.5) & (t <= 1.0)
        audio[m1] = 0.35 * np.sin(2 * np.pi * 330 * t[m1])

        m2 = (t >= 1.05) & (t <= 4.10)
        vibrato = 440 + 6 * np.sin(2 * np.pi * 5.5 * t[m2])
        audio[m2] = 0.42 * np.sin(2 * np.pi * vibrato * t[m2])

        # Simulate next line starting at 4.8s (0.7s gap -> should bridge cleanly!)
        m3 = (t >= 4.8) & (t <= 5.6)
        audio[m3] = 0.35 * np.sin(2 * np.pi * 350 * t[m3])

        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
            wav_path = tf.name
        try:
            sf.write(wav_path, audio, sr)

            # Whisper prematurely cuts "Jaanu" off at 1.75s even though singer holds it to 4.10s!
            mock_lines = [
                {
                    "id": "line_1",
                    "start": 0.50,
                    "end": 1.75,
                    "words": [
                        {"text": "Oye", "start": 0.50, "end": 1.00, "orig_end": 1.00, "is_alaap": False, "alaap_duration": 0.0},
                        {"text": "Jaanu", "start": 1.05, "end": 1.75, "orig_end": 1.75, "is_alaap": False, "alaap_duration": 0.0},
                    ],
                },
                {
                    "id": "line_2",
                    "start": 4.80,
                    "end": 5.60,
                    "words": [
                        {"text": "Dheere", "start": 4.80, "end": 5.60, "orig_end": 5.60, "is_alaap": False, "alaap_duration": 0.0},
                    ],
                },
            ]

            res = extend_vocal_sustains_and_alaaps(mock_lines, wav_path)
            jaanu = res["lines"][0]["words"][1]
            oye = res["lines"][0]["words"][0]

            # Must extend Jaanu all the way near 4.10s and flag it as an Alaap!
            self.assertGreater(jaanu["end"], 3.90)
            self.assertTrue(jaanu["is_alaap"])
            self.assertFalse(oye["is_alaap"])
            self.assertTrue(res["lines"][0]["bridged_gap"])

            # Now test Strict Alaap-Only Lock (deterministic safeguard without API key)
            enriched = enrich_lines_with_scripts_and_alaap(res["lines"], detected_language="hi", api_key="")
            e_oye = enriched[0]["words"][0]
            e_jaanu = enriched[0]["words"][1]

            # Non-alaap word untouched & no '...'
            self.assertEqual(e_oye["en"], "Oye")
            self.assertFalse(e_oye["en"].endswith("..."))
            # Alaap word stretched + '...'
            self.assertTrue(e_jaanu["en"].endswith("..."))
            self.assertIn("uuuu", e_jaanu["en"])
            # Timestamps 100% immutable!
            self.assertEqual(e_jaanu["start"], jaanu["start"])
            self.assertEqual(e_jaanu["end"], jaanu["end"])
        finally:
            if os.path.exists(wav_path):
                os.remove(wav_path)


if __name__ == "__main__":
    unittest.main()
