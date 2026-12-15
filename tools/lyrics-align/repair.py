"""Repairs the lines the first alignment could not place (marked `spread`, the
yellow ⚠ in the lab). Nothing manual:

1. Each run of bad lines is re-aligned alone, inside the gap of singer audio
   between the last good line before it and the first good line after it.
   A short window with only those lines is far easier for Whisper than the
   whole song.
2. Lines still collapsed after that are placed on the singer's voice activity
   (Demucs vocals): the voiced time in the gap is shared by syllables, so each
   word lands on audible singing and silences are skipped.

Lines fixed by (1) lose the warning; lines placed by (2) are marked
`approx` so the lab can show them in a softer way.
"""

from __future__ import annotations

import re
from typing import Optional

import numpy as np

SAMPLE_RATE = 16000
FRAME = 0.02  # seconds per energy frame


def is_collapsed(words: list[dict]) -> bool:
    if len(words) < 2:
        return False
    span = words[-1]["e"] - words[0]["s"]
    zero = sum(1 for w in words if w["e"] - w["s"] < 0.05)
    return span < 0.18 * len(words) or zero >= len(words) / 2


def syllables(word: str) -> int:
    return max(1, len(re.findall(r"[aeiouáéíóúü]+", word.lower())))


def _segment_words(segment, offset: float) -> list[dict]:
    return [
        {"w": w.word.strip(), "s": round(w.start + offset, 3), "e": round(w.end + offset, 3)}
        for w in segment.words if w.word.strip()
    ]


def _line_syllables(text: str) -> int:
    return sum(syllables(w) for w in text.split()) or 1


def _trust_mask(lines: list[dict], texts: list[str], duration: float) -> list[bool]:
    """Lines that can serve as anchors: not collapsed, sane length, in order."""
    durations = [l["end"] - l["start"] for l in lines if not l.get("spread")]
    max_dur = max(12.0, 3.0 * float(np.median(durations))) if durations else 12.0
    trusted = []
    last_start = -1.0
    for line in lines:
        words = line.get("words") or []
        dur = line["end"] - line["start"]
        long_word = any(w["e"] - w["s"] > 4.0 for w in words[:-1]) or (words and words[-1]["e"] - words[-1]["s"] > 9.0)
        # manual = marked by hand; keep = kept as good by "Sincronizar lo nuevo".
        ok = bool(line.get("manual") or line.get("keep")) or (
            not line.get("spread")
            and not is_collapsed(words)
            and dur <= max_dur
            and not long_word
            and line["start"] >= last_start - 0.05
        )
        if ok:
            last_start = line["start"]
        trusted.append(ok)
    return trusted


def _seconds_per_syllable(lines: list[dict], texts: list[str], trusted: list[bool]) -> float:
    rates = [
        (l["end"] - l["start"]) / _line_syllables(t)
        for l, t, ok in zip(lines, texts, trusted) if ok
    ]
    return float(np.clip(np.median(rates), 0.15, 0.8)) if rates else 0.35


def _runs(trusted: list[bool]) -> list[tuple[int, int]]:
    runs: list[tuple[int, int]] = []
    for index, ok in enumerate(trusted):
        if ok:
            continue
        if runs and runs[-1][1] == index - 1:
            runs[-1] = (runs[-1][0], index)
        else:
            runs.append((index, index))
    return runs


def _gap(lines: list[dict], trusted: list[bool], first: int, last: int, duration: float) -> tuple[float, float]:
    lo = 0.0
    for index in range(first - 1, -1, -1):
        if trusted[index]:
            lo = lines[index]["end"]
            break
    hi = duration
    for index in range(last + 1, len(lines)):
        if trusted[index]:
            hi = lines[index]["start"]
            break
    return max(0.0, lo - 0.15), min(duration, hi + 0.15)


def _widen_until_it_fits(lines, texts, trusted, duration, rate) -> None:
    """A run of bad lines squeezed between two 'good' lines that leave it no
    room means a neighbour is wrong too: demote neighbours until the gap can
    hold the run's syllables."""
    for _ in range(4 * len(lines)):
        changed = False
        for first, last in _runs(trusted):
            lo, hi = _gap(lines, trusted, first, last, duration)
            need = 0.6 * rate * sum(_line_syllables(t) for t in texts[first:last + 1])
            if hi - lo >= need:
                continue
            nxt = next((i for i in range(last + 1, len(lines)) if trusted[i]), None)
            prv = next((i for i in range(first - 1, -1, -1) if trusted[i]), None)
            # Lines marked by hand are never demoted.
            if nxt is not None and lines[nxt].get("manual"):
                nxt = None
            if prv is not None and lines[prv].get("manual"):
                prv = None
            # Prefer the neighbour that sits on top of the run (same timestamps).
            if nxt is not None and (prv is None or lines[nxt]["start"] - lines[last]["start"] <= lines[first]["start"] - lines[prv]["end"] + 1):
                trusted[nxt] = False
            elif prv is not None:
                trusted[prv] = False
            else:
                continue
            changed = True
            break
        if not changed:
            return


def _voiced_mask(audio: np.ndarray, lo: float, hi: float, global_level: float) -> np.ndarray:
    step = int(FRAME * SAMPLE_RATE)
    chunk = audio[int(lo * SAMPLE_RATE):int(hi * SAMPLE_RATE)]
    frames = len(chunk) // step
    if frames == 0:
        return np.zeros(0, dtype=bool)
    energy = np.sqrt(np.mean(chunk[:frames * step].reshape(frames, step) ** 2, axis=1))
    mask = energy > 0.12 * global_level
    # Close short breaths inside a phrase, drop clicks/bleed.
    gap = int(0.3 / FRAME)
    idx = np.flatnonzero(mask)
    for a, b in zip(idx[:-1], idx[1:]):
        if 1 < b - a <= gap:
            mask[a:b] = True
    out = mask.copy()
    run_start = None
    for i, value in enumerate(np.append(mask, False)):
        if value and run_start is None:
            run_start = i
        elif not value and run_start is not None:
            if i - run_start < int(0.15 / FRAME):
                out[run_start:i] = False
            run_start = None
    return out


def _place_on_voice(lines: list[dict], texts: list[str], audio: np.ndarray, lo: float, hi: float, global_level: float) -> bool:
    mask = _voiced_mask(audio, lo, hi, global_level)
    voiced = np.flatnonzero(mask)
    words = [(li, w) for li, text in enumerate(texts) for w in text.split()]
    if not words or len(voiced) * FRAME < 0.25 * len(words):
        return False
    weights = np.array([syllables(w) for _, w in words], dtype=float)
    bounds = np.concatenate([[0], np.cumsum(weights)]) / weights.sum() * len(voiced)

    def at(position: float) -> float:
        frame = voiced[min(len(voiced) - 1, int(position))]
        return lo + frame * FRAME

    placed: list[list[dict]] = [[] for _ in texts]
    for k, (li, word) in enumerate(words):
        start = at(bounds[k])
        end = at(max(bounds[k], bounds[k + 1] - 1)) + FRAME
        placed[li].append({"w": word, "s": round(start, 3), "e": round(max(end, start + 0.08), 3)})
    for line, line_words in zip(lines, placed):
        line["words"] = line_words
        line["start"] = line_words[0]["s"]
        line["end"] = line_words[-1]["e"]
        line.pop("spread", None)
        line["approx"] = True
    return True


def repair_lines(lines: list[dict], texts: dict[str, str], audio: np.ndarray, model, language: str = "es", passes: int = 2) -> dict:
    """Mutates `lines` (lab format, lyric order). Never leaves a line that was
    fine before marked as bad. Returns counts."""
    import copy
    original = copy.deepcopy(lines)
    total = {"realigned": 0, "voice": 0}
    for _ in range(passes):
        if not any(l.get("spread") for l in lines):
            break
        stats = _repair_pass(lines, texts, audio, model, language)
        total["realigned"] += stats["realigned"]
        total["voice"] += stats["voice"]
        for index, before in enumerate(original):
            if lines[index].get("spread") and not before.get("spread"):
                lines[index] = copy.deepcopy(before)
    total["before"] = sum(1 for l in original if l.get("spread"))
    total["left"] = sum(1 for l in lines if l.get("spread"))
    return total


def _repair_pass(lines: list[dict], texts: dict[str, str], audio: np.ndarray, model, language: str) -> dict:
    duration = len(audio) / SAMPLE_RATE
    level = float(np.percentile(np.abs(audio[:: SAMPLE_RATE // 100]), 99)) or 1e-4
    all_texts = [texts.get(l["key"]) or " ".join(w["w"] for w in l.get("words", [])) for l in lines]
    trusted = _trust_mask(lines, all_texts, duration)
    rate = _seconds_per_syllable(lines, all_texts, trusted)
    _widen_until_it_fits(lines, all_texts, trusted, duration, rate)
    stats = {"runs": 0, "realigned": 0, "voice": 0, "left": 0, "reworked": sum(1 for ok in trusted if not ok)}
    for first, last in _runs(trusted):
        stats["runs"] += 1
        block = lines[first:last + 1]
        block_texts = all_texts[first:last + 1]
        lo, hi = _gap(lines, trusted, first, last, duration)
        if hi - lo < 0.5:
            stats["left"] += len(block)
            continue
        still_bad: list[int] = []
        try:
            aligned = model.align(
                audio[int(lo * SAMPLE_RATE):int(hi * SAMPLE_RATE)],
                "\n".join(block_texts),
                language=language,
                original_split=True,
                verbose=None,
            )
            segments = list(aligned.segments)
        except Exception:
            segments = []
        for offset, line in enumerate(block):
            words = _segment_words(segments[offset], lo) if offset < len(segments) else []
            long_word = any(w["e"] - w["s"] > 4.0 for w in words[:-1])
            if words and not is_collapsed(words) and not long_word:
                line["words"] = words
                line["start"], line["end"] = words[0]["s"], words[-1]["e"]
                line.pop("spread", None)
                line.pop("approx", None)
                stats["realigned"] += 1
            else:
                still_bad.append(offset)
        groups: list[list[int]] = []
        for offset in still_bad:
            if groups and groups[-1][-1] == offset - 1:
                groups[-1].append(offset)
            else:
                groups.append([offset])
        for group in groups:
            sub_lo = block[group[0] - 1]["end"] if group[0] > 0 else lo
            sub_hi = block[group[-1] + 1]["start"] if group[-1] + 1 < len(block) else hi
            sub_lines = [block[o] for o in group]
            if sub_hi - sub_lo > 0.3 and _place_on_voice(sub_lines, [block_texts[o] for o in group], audio, sub_lo, sub_hi, level):
                stats["voice"] += len(group)
            else:
                for line in sub_lines:
                    line["spread"] = True
                stats["left"] += len(group)
    return stats


def vocals_cache_key(song_id: Optional[str], mp3_url: str) -> str:
    import hashlib
    return hashlib.sha1(f"{song_id or ''}|{mp3_url}".encode()).hexdigest()[:16]


def _min_durations(words: list[dict]) -> None:
    """No zero-length or overlapping words: each one is visible in the karaoke."""
    for i, w in enumerate(words):
        if i:
            w["s"] = round(max(w["s"], words[i - 1]["s"] + 0.08), 3)
            if words[i - 1]["e"] > w["s"]:
                words[i - 1]["e"] = round(w["s"], 3)
        w["e"] = round(max(w["e"], w["s"] + 0.08), 3)


def _squeeze(words: list[dict], a: float, b: float) -> None:
    """Rescales the words linearly so they fit in [a, b]."""
    first, last = words[0]["s"], words[-1]["e"]
    span = last - first
    if span <= 0 or b <= a:
        return
    scale = (b - a) / span
    for w in words:
        w["s"] = round(a + (w["s"] - first) * scale, 3)
        w["e"] = round(a + (w["e"] - first) * scale, 3)


def fit_line(text: str, audio: np.ndarray, start: float, end: float, model, language: str = "es",
             end_marked: bool = False) -> list[dict]:
    """Words of one line placed between a start the user marked and `end`.

    With `end_marked` the user also tapped where the next line begins, so the
    window [start, end] is trusted on both sides: the aligner gets a little
    slack around the taps (human reaction) to place each word precisely, and
    nothing may leave the window.
    """
    duration = len(audio) / SAMPLE_RATE
    level = float(np.percentile(np.abs(audio[:: SAMPLE_RATE // 100]), 99)) or 1e-4
    lo = max(0.0, start - (0.25 if end_marked else 0.05))
    hi = min(duration, end + (0.1 if end_marked else 0.0))
    count = max(1, len(text.split()))
    words: list[dict] = []
    if hi - lo > 0.4:
        try:
            aligned = model.align(audio[int(lo * SAMPLE_RATE):int(hi * SAMPLE_RATE)], text, language=language, verbose=None)
            words = [w for seg in aligned.segments for w in _segment_words(seg, lo)]
        except Exception:
            words = []
    too_fast = bool(words) and words[-1]["e"] - words[0]["s"] < min(0.25 * count, 0.5 * (hi - lo))
    if not words or is_collapsed(words) or too_fast:
        a, b = max(0.0, start - 0.05), min(duration, end)
        line = {"words": [], "start": start, "end": end}
        if not _place_on_voice([line], [text], audio, a, b, level):
            step = (b - a) / count
            line["words"] = [{"w": w, "s": round(a + i * step, 3), "e": round(a + (i + 1) * step, 3)} for i, w in enumerate(text.split())]
        words = line["words"]
    # The user's tap is the truth for where the line starts, give or take a
    # human reaction: the aligner may move it a little, never far.
    tolerance = 0.35 if end_marked else 0.25
    shift = start - words[0]["s"]
    if abs(shift) > tolerance:
        words = [{**w, "s": round(w["s"] + shift, 3), "e": round(w["e"] + shift, 3)} for w in words]
    if end_marked:
        words[0]["s"] = round(min(max(words[0]["s"], start - 0.25), start + 0.25), 3)
    else:
        words[0]["s"] = round(start, 3)
    _min_durations(words)
    if end_marked and words[-1]["e"] > end + 0.02:
        _squeeze(words, words[0]["s"], end)
        _min_durations(words)
    return words
