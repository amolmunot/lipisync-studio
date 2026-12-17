"""Stage 2A: Free Open-Source Song Lyrics Fetcher (LRCLIB API).

Replicates Instagram's lyrics-first strategy without paid licensing:
fetches human-verified lyrics (plain & synced LRC) from https://lrclib.net
so stable-ts can run forced alignment directly on the isolated vocal stem.
"""

import re
from typing import Any, Dict, List, Optional
import httpx

LRCLIB_BASE = "https://lrclib.net"
USER_AGENT = "LipiSync-OpenSource/6.0 (https://github.com/lipisync/lipisync)"

_LRC_LINE_RE = re.compile(r"\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\](.*)")


def parse_lrc(synced_lrc: str) -> List[Dict[str, Any]]:
    """Parse standard [mm:ss.xx] LRC format into timestamped lines."""
    lines: List[Dict[str, Any]] = []
    if not synced_lrc:
        return lines

    for raw in synced_lrc.splitlines():
        match = _LRC_LINE_RE.match(raw.strip())
        if not match:
            continue
        mins = int(match.group(1))
        secs = float(match.group(2))
        text = match.group(3).strip()
        if not text:
            continue
        lines.append({"start": round(mins * 60 + secs, 3), "text": text})

    for i, item in enumerate(lines):
        if i + 1 < len(lines):
            item["end"] = lines[i + 1]["start"]
        else:
            item["end"] = round(item["start"] + 4.0, 3)
    return lines


def clean_plain_lyrics(lyrics: str) -> str:
    """Strip bracketed metadata tags like [Chorus], [Verse 1], (x2) for clean alignment."""
    cleaned_lines = []
    for line in (lyrics or "").splitlines():
        line = re.sub(r"\[[^\]]*\]", "", line).strip()
        if line:
            cleaned_lines.append(line)
    return "\n".join(cleaned_lines)


async def search_lrclib(
    query: Optional[str] = None,
    track_name: Optional[str] = None,
    artist_name: Optional[str] = None,
    limit: int = 10,
) -> List[Dict[str, Any]]:
    """Search LRCLIB community lyrics database."""
    params: Dict[str, str] = {}
    if query:
        params["q"] = query.strip()
    elif track_name:
        params["track_name"] = track_name.strip()
        if artist_name:
            params["artist_name"] = artist_name.strip()
    else:
        return []

    async with httpx.AsyncClient(
        base_url=LRCLIB_BASE,
        headers={"User-Agent": USER_AGENT},
        timeout=12.0,
    ) as client:
        resp = await client.get("/api/search", params=params)
        resp.raise_for_status()
        records = resp.json()

    results = []
    for r in (records or [])[:limit]:
        plain = r.get("plainLyrics") or ""
        synced = r.get("syncedLyrics") or ""
        if not plain and synced:
            plain = "\n".join(item["text"] for item in parse_lrc(synced))
        results.append(
            {
                "id": r.get("id"),
                "trackName": r.get("trackName") or r.get("name"),
                "artistName": r.get("artistName"),
                "albumName": r.get("albumName"),
                "duration": r.get("duration"),
                "instrumental": bool(r.get("instrumental", False)),
                "hasSyncedLyrics": bool(synced),
                "plainLyrics": plain,
                "syncedLyrics": synced,
                "parsedLrc": parse_lrc(synced) if synced else [],
            }
        )
    return results


async def fetch_best_lyrics(
    track_name: str,
    artist_name: Optional[str] = None,
    duration: Optional[float] = None,
) -> Optional[Dict[str, Any]]:
    """Fetch the single closest LRCLIB match for automatic forced alignment."""
    async with httpx.AsyncClient(
        base_url=LRCLIB_BASE,
        headers={"User-Agent": USER_AGENT},
        timeout=12.0,
    ) as client:
        if track_name and artist_name:
            params: Dict[str, Any] = {
                "track_name": track_name.strip(),
                "artist_name": artist_name.strip(),
            }
            if duration and duration > 5:
                params["duration"] = int(round(duration))
            resp = await client.get("/api/get", params=params)
            if resp.status_code == 200:
                r = resp.json()
                plain = r.get("plainLyrics") or ""
                synced = r.get("syncedLyrics") or ""
                if not plain and synced:
                    plain = "\n".join(item["text"] for item in parse_lrc(synced))
                return {
                    "id": r.get("id"),
                    "trackName": r.get("trackName"),
                    "artistName": r.get("artistName"),
                    "duration": r.get("duration"),
                    "plainLyrics": plain,
                    "syncedLyrics": synced,
                    "parsedLrc": parse_lrc(synced) if synced else [],
                }

    # Fuzzy search fallback
    q = f"{track_name} {artist_name or ''}".strip()
    matches = await search_lrclib(query=q, limit=5)
    if not matches:
        return None
    if duration:
        matches.sort(
            key=lambda m: abs((m.get("duration") or duration) - duration)
            - (15 if m.get("hasSyncedLyrics") else 0)
        )
    return matches[0]
