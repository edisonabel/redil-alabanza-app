"""Local lyrics/sections aligner for Redil Alabanza (runs on the musician's Mac).

Uses stable-ts (Whisper) locally, no OpenAI API:
  - transcribes the Reaper Guide/Cues stem (spoken "Verso", "Coro"...) with word timestamps
  - force-aligns the song's lyrics (from ChordPro) against the reference mp3
  - finds where the Click stem starts, to build the bar grid

The admin page (AdminRepertorio) calls POST /align and fuses the result in the browser.

Start:  npm run align:server   (needs the venv in ~/.local/share/redil-lyrics-align)
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import warnings
from typing import Optional

warnings.filterwarnings("ignore")

import numpy as np  # noqa: E402
import stable_whisper  # noqa: E402
import uvicorn  # noqa: E402
from fastapi import FastAPI, HTTPException, Request  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402
from whisper.audio import SAMPLE_RATE, load_audio  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from repair import fit_line, repair_lines, vocals_cache_key  # noqa: E402

PORT = int(os.environ.get("REDIL_ALIGN_PORT", "8765"))
MODEL_NAME = os.environ.get("REDIL_ALIGN_MODEL", "small")
ALLOWED_AUDIO_HOSTS = {
    host.strip().lower()
    for host in os.environ.get(
        "REDIL_ALIGN_AUDIO_HOSTS",
        "stems.alabanzaredilestadio.com,alabanzaredilestadio.com,www.alabanzaredilestadio.com",
    ).split(",")
    if host.strip()
}
MAX_DOWNLOAD_BYTES = 120 * 1024 * 1024
# Local lab results live only on this Mac (never in Supabase).
DATA_DIR = os.environ.get(
    "REDIL_ALIGN_DATA_DIR",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "data"),
)
SONG_ID_RE = re.compile(r"^[0-9a-fA-F-]{8,64}$")

app = FastAPI(title="Redil lyrics aligner", version="1")
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$",
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.middleware("http")
async def allow_private_network(request: Request, call_next):
    origin = request.headers.get('origin')
    if origin and not re.fullmatch(r"https?://(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?", origin):
        from fastapi.responses import Response
        return Response(status_code=403)
    # Chrome's Private Network Access: the admin page (https) may call this
    # service on http://127.0.0.1 only if the preflight allows it.
    response = await call_next(request)
    if request.headers.get("access-control-request-private-network") == "true":
        response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response


_model = None
_model_lock = threading.Lock()


def get_model():
    global _model
    with _model_lock:
        if _model is None:
            _model = stable_whisper.load_model(MODEL_NAME, device="cpu")
        return _model


def download(url: str, folder: str, name: str) -> str:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or (parsed.hostname or "").lower() not in ALLOWED_AUDIO_HOSTS:
        raise HTTPException(400, f"Fuente de audio no permitida: {parsed.hostname}")
    path = os.path.join(folder, name)
    request = urllib.request.Request(url, headers={"User-Agent": "redil-lyrics-align/1"})
    with urllib.request.urlopen(request, timeout=120) as response, open(path, "wb") as output:
        total = 0
        while True:
            chunk = response.read(1 << 16)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_DOWNLOAD_BYTES:
                raise HTTPException(400, "Archivo de audio demasiado grande.")
            output.write(chunk)
    return path


def click_info(path: str) -> dict:
    """First click onset and median spacing between clicks (seconds)."""
    audio = load_audio(path, sr=SAMPLE_RATE)
    level = np.abs(audio)
    threshold = max(0.05, float(level.max()) * 0.3)
    hop = 32
    onsets = []
    last = -1.0
    for start in range(0, len(level) - hop, hop):
        if level[start:start + hop].max() >= threshold:
            t = start / SAMPLE_RATE
            if last < 0 or t - last > 0.12:
                onsets.append(t)
                last = t
    spacing = float(np.median(np.diff(onsets))) if len(onsets) > 2 else None
    return {
        "clickStart": round(onsets[0], 3) if onsets else None,
        "clickSpacing": round(spacing, 4) if spacing else None,
        "clickCount": len(onsets),
    }


class AlignLine(BaseModel):
    key: str
    text: str


class AlignWindow(BaseModel):
    keys: list[str]
    start: float
    end: float


class AlignRequest(BaseModel):
    mp3Url: str
    guideUrl: Optional[str] = None
    clickUrl: Optional[str] = None
    language: str = "es"
    lines: list[AlignLine] = Field(default_factory=list)
    songId: Optional[str] = None
    # Align against the singer only (Demucs). Cached per song+mp3 after the first run.
    separateVocals: bool = False
    # Optional section windows (mp3 seconds): each line can only land inside its
    # section, so one bad line cannot drag the rest of the song.
    windows: list[AlignWindow] = Field(default_factory=list)


def vocals_audio(mp3_path: str, mp3_url: str, song_id: Optional[str]) -> np.ndarray:
    """16 kHz mono vocals separated with Demucs (htdemucs), cached on disk."""
    cache_dir = os.path.join(DATA_DIR, "cache")
    os.makedirs(cache_dir, exist_ok=True)
    key = hashlib.sha1(f"{song_id or ''}|{mp3_url}".encode()).hexdigest()[:16]
    cache_path = os.path.join(cache_dir, f"{key}-vocals.npy")
    if os.path.exists(cache_path):
        return np.load(cache_path)
    with tempfile.TemporaryDirectory(prefix="redil-demucs-") as out_dir:
        subprocess.run(
            [sys.executable, "-m", "demucs", "--two-stems=vocals", "-n", "htdemucs", "-d", "cpu", "-o", out_dir, mp3_path],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        stem = os.path.splitext(os.path.basename(mp3_path))[0]
        vocals = load_audio(os.path.join(out_dir, "htdemucs", stem, "vocals.wav"), sr=SAMPLE_RATE)
    np.save(cache_path, vocals)
    return vocals


def segment_to_line(key: str, segment, offset: float = 0.0) -> dict:
    words = [w for w in segment.words if w.word.strip()]
    return {
        "key": key,
        "start": round((words[0].start if words else segment.start) + offset, 3),
        "end": round((words[-1].end if words else segment.end) + offset, 3),
        "words": [
            {"w": w.word.strip(), "s": round(w.start + offset, 3), "e": round(w.end + offset, 3)}
            for w in words
        ],
    }


@app.get("/health")
def health():
    return {"ok": True, "model": MODEL_NAME, "version": 1}


# The Whisper model is not thread-safe: one alignment at a time (UI or batch).
_align_lock = threading.Lock()


def spread_collapsed_words(lines: list[dict]) -> None:
    """Lines whose words were squeezed into an instant (repeated tags, ad-libs)
    get their words spread over the time the line really has, so the karaoke
    still walks word by word. Marked `spread` for review."""
    for index, line in enumerate(lines):
        words = line.get("words") or []
        if len(words) < 2:
            continue
        span = words[-1]["e"] - words[0]["s"]
        zero = sum(1 for w in words if w["e"] - w["s"] < 0.05)
        if span >= 0.18 * len(words) and zero < len(words) / 2:
            continue
        next_start = lines[index + 1]["start"] if index + 1 < len(lines) else None
        limit = line["start"] + 0.6 * len(words)
        end = min(limit, next_start - 0.1) if next_start is not None else limit
        if end - line["start"] < 0.2 * len(words):
            end = line["start"] + 0.2 * len(words)
        step = (end - line["start"]) / len(words)
        for position, word in enumerate(words):
            word["s"] = round(line["start"] + position * step, 3)
            word["e"] = round(line["start"] + (position + 1) * step, 3)
        line["end"] = round(end, 3)
        line["spread"] = True


def run_alignment(payload: AlignRequest) -> dict:
    lines = [line for line in payload.lines if line.text.strip()]
    started = time.time()
    model = get_model()
    result: dict = {"model": MODEL_NAME, "guideWords": [], "lines": []}

    with _align_lock, tempfile.TemporaryDirectory(prefix="redil-align-") as folder:
        if payload.guideUrl:
            guide_path = download(payload.guideUrl, folder, "guide")
            guide = model.transcribe(
                guide_path,
                language=payload.language,
                word_timestamps=True,
                vad=True,
                regroup=False,
                verbose=None,
            )
            result["guideWords"] = [
                {"word": word.word.strip(), "start": round(word.start, 3), "end": round(word.end, 3)}
                for segment in guide.segments
                for word in segment.words
            ]

        if payload.clickUrl:
            result.update(click_info(download(payload.clickUrl, folder, "click")))

        if lines:
            mp3_path = download(payload.mp3Url, folder, "song")
            if payload.separateVocals:
                vocal_started = time.time()
                audio = vocals_audio(mp3_path, payload.mp3Url, payload.songId)
                result["vocalsSec"] = round(time.time() - vocal_started, 1)
            else:
                audio = load_audio(mp3_path, sr=SAMPLE_RATE)
            result["audio"] = "voz separada" if payload.separateVocals else "mezcla"
            by_key = {line.key: line for line in lines}
            aligned_by_key: dict[str, dict] = {}

            def align_block(block_lines: list, start: float = 0.0, end: Optional[float] = None):
                lo = max(0, int(start * SAMPLE_RATE))
                hi = len(audio) if end is None else min(len(audio), int(end * SAMPLE_RATE))
                if hi - lo < SAMPLE_RATE or not block_lines:
                    return
                aligned = model.align(
                    audio[lo:hi],
                    "\n".join(line.text.strip() for line in block_lines),
                    language=payload.language,
                    original_split=True,
                    verbose=None,
                )
                for line, segment in zip(block_lines, aligned.segments):
                    aligned_by_key[line.key] = segment_to_line(line.key, segment, lo / SAMPLE_RATE)

            for window in payload.windows:
                block = [by_key[key] for key in window.keys if key in by_key and key not in aligned_by_key]
                align_block(block, window.start, window.end)
            leftovers = [line for line in lines if line.key not in aligned_by_key]
            if leftovers:
                align_block(leftovers)
            ordered = [aligned_by_key[line.key] for line in lines if line.key in aligned_by_key]
            spread_collapsed_words(ordered)
            if any(line.get("spread") for line in ordered):
                result["repair"] = repair_lines(
                    ordered, {line.key: line.text for line in lines}, audio, model, payload.language,
                )
            result["lines"] = ordered
            result["windowed"] = len(payload.windows)

    result["elapsedSec"] = round(time.time() - started, 1)
    return result


@app.post("/align")
def align(payload: AlignRequest):
    if not payload.mp3Url:
        raise HTTPException(400, "Falta mp3Url.")
    return run_alignment(payload)


# ---- Batch: align many songs in the background, results saved on this Mac ----

class BatchJob(AlignRequest):
    title: str = ""


class BatchRequest(BaseModel):
    jobs: list[BatchJob]
    skipExisting: bool = True


BATCH: dict = {"running": False, "cancel": False, "total": 0, "done": 0, "current": None, "results": [], "startedAt": None}
_batch_lock = threading.Lock()


def save_lab(song_id: str, payload: dict) -> str:
    os.makedirs(DATA_DIR, exist_ok=True)
    payload["savedAt"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    path = lab_path(song_id)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=1)
    return path


def run_batch(jobs: list[BatchJob], skip_existing: bool) -> None:
    for job in jobs:
        if BATCH["cancel"]:
            break
        BATCH["current"] = job.title or job.songId
        entry = {"songId": job.songId, "title": job.title}
        try:
            if skip_existing and job.songId and os.path.exists(lab_path(job.songId)):
                entry["status"] = "ya estaba"
            else:
                result = run_alignment(job)
                text_by_key = {line.key: line.text for line in job.lines}
                lines = [{**line, "text": text_by_key.get(line["key"], "")} for line in result["lines"]]
                save_lab(job.songId, {
                    "songId": job.songId,
                    "title": job.title,
                    "mp3": job.mp3Url,
                    "auto": True,
                    "audio": result.get("audio"),
                    "windowed": result.get("windowed"),
                    "elapsedSec": result.get("elapsedSec"),
                    "repair": result.get("repair"),
                    "lines": lines,
                })
                entry.update({
                    "status": "ok",
                    "lines": len(lines),
                    "spread": sum(1 for line in lines if line.get("spread")),
                    "elapsedSec": result.get("elapsedSec"),
                })
        except Exception as error:  # keep going with the next song
            entry.update({"status": "error", "error": str(error)[:300]})
        BATCH["results"].append(entry)
        BATCH["done"] += 1
    BATCH["running"] = False
    BATCH["current"] = None


@app.post("/batch")
def batch_start(payload: BatchRequest):
    with _batch_lock:
        if BATCH["running"]:
            raise HTTPException(409, "Ya hay un lote corriendo.")
        BATCH.update({
            "running": True, "cancel": False, "total": len(payload.jobs), "done": 0,
            "current": None, "results": [], "startedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
        })
    threading.Thread(target=run_batch, args=(payload.jobs, payload.skipExisting), daemon=True).start()
    return {"ok": True, "total": len(payload.jobs)}


@app.get("/batch")
def batch_status():
    return BATCH


@app.post("/batch/cancel")
def batch_cancel():
    BATCH["cancel"] = True
    return {"ok": True}


# ---- Repair: re-place the yellow (spread) lines of songs already synced ----

REPAIR: dict = {"running": False, "cancel": False, "total": 0, "done": 0, "current": None, "fixed": 0, "left": 0}


def repair_saved(song_id: str) -> dict:
    path = lab_path(song_id)
    if not os.path.exists(path):
        raise HTTPException(404, "Sin sincronizacion guardada en este Mac.")
    with open(path, "r", encoding="utf-8") as handle:
        data = json.load(handle)
    lines = data.get("lines") or []
    before = sum(1 for line in lines if line.get("spread"))
    if not before:
        return {"before": 0, "left": 0, "changed": False}
    model = get_model()
    with _align_lock, tempfile.TemporaryDirectory(prefix="redil-repair-") as folder:
        cache = os.path.join(DATA_DIR, "cache", f"{vocals_cache_key(data.get('songId'), data['mp3'])}-vocals.npy")
        if os.path.exists(cache):
            audio = np.load(cache)
        else:
            audio = vocals_audio(download(data["mp3"], folder, "song"), data["mp3"], data.get("songId"))
        stats = repair_lines(lines, {line["key"]: line.get("text", "") for line in lines}, audio, model)
    changed = stats["left"] < before or stats["realigned"] or stats["voice"]
    if changed:
        data["lines"] = lines
        data["repair"] = stats
        if data.get("review"):
            data["reviewed"] = False
            data["reviewBeforeRepair"] = data["review"]
            data["review"] = None  # it changed: back to "Por revisar"
        save_lab(song_id, data)
    return {**stats, "changed": bool(changed)}


class FitLineRequest(BaseModel):
    text: str
    start: float
    end: float
    language: str = "es"
    endMarked: bool = False  # the user also tapped where the next line starts


@app.post("/fit-line/{song_id}")
def fit_line_endpoint(song_id: str, payload: FitLineRequest):
    """The user marked where a line starts: place its words from there."""
    path = lab_path(song_id)
    if not os.path.exists(path):
        raise HTTPException(404, "Sin sincronizacion guardada en este Mac.")
    with open(path, "r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not payload.text.strip() or payload.end <= payload.start:
        raise HTTPException(400, "Linea o tiempos invalidos.")
    model = get_model()
    with _align_lock, tempfile.TemporaryDirectory(prefix="redil-fit-") as folder:
        cache = os.path.join(DATA_DIR, "cache", f"{vocals_cache_key(data.get('songId'), data['mp3'])}-vocals.npy")
        audio = np.load(cache) if os.path.exists(cache) else vocals_audio(download(data["mp3"], folder, "song"), data["mp3"], data.get("songId"))
        words = fit_line(payload.text.strip(), audio, payload.start, payload.end, model, payload.language, end_marked=payload.endMarked)
    return {"words": words, "start": words[0]["s"], "end": words[-1]["e"]}


@app.post("/repair/{song_id}")
def repair_one(song_id: str):
    return repair_saved(song_id)


def run_repair_all(song_ids: list[str]) -> None:
    for song_id in song_ids:
        if REPAIR["cancel"]:
            break
        REPAIR["current"] = song_id
        try:
            stats = repair_saved(song_id)
            REPAIR["fixed"] += stats.get("before", 0) - stats.get("left", 0)
            REPAIR["left"] += stats.get("left", 0)
        except Exception:
            pass
        REPAIR["done"] += 1
    REPAIR["running"] = False
    REPAIR["current"] = None


@app.post("/repair-all")
def repair_all_start():
    if REPAIR["running"]:
        raise HTTPException(409, "Ya se estan reparando.")
    song_ids = []
    for name in sorted(os.listdir(DATA_DIR)) if os.path.isdir(DATA_DIR) else []:
        if not name.endswith(".json"):
            continue
        try:
            with open(os.path.join(DATA_DIR, name), "r", encoding="utf-8") as handle:
                data = json.load(handle)
        except Exception:
            continue
        if any(line.get("spread") for line in data.get("lines") or []) and data.get("review") != "approved":
            song_ids.append(name[:-5])
    REPAIR.update({"running": True, "cancel": False, "total": len(song_ids), "done": 0, "current": None, "fixed": 0, "left": 0})
    threading.Thread(target=run_repair_all, args=(song_ids,), daemon=True).start()
    return {"ok": True, "total": len(song_ids)}


@app.get("/repair-all")
def repair_all_status():
    return REPAIR


@app.get("/lab-index")
def lab_index():
    """Songs already synced on this Mac (for the review list)."""
    items = []
    if os.path.isdir(DATA_DIR):
        for name in os.listdir(DATA_DIR):
            if not name.endswith(".json"):
                continue
            try:
                with open(os.path.join(DATA_DIR, name), "r", encoding="utf-8") as handle:
                    data = json.load(handle)
                lines = data.get("lines") or []
                items.append({
                    "songId": data.get("songId") or name[:-5],
                    "savedAt": data.get("savedAt"),
                    "lines": len(lines),
                    "spread": sum(1 for line in lines if line.get("spread")),
                    "review": data.get("review") or ("approved" if data.get("reviewed") else None),
                })
            except Exception:
                continue
    return {"items": items}


def lab_path(song_id: str) -> str:
    if not SONG_ID_RE.match(song_id or ""):
        raise HTTPException(400, "songId invalido.")
    return os.path.join(DATA_DIR, f"{song_id}.json")


@app.get("/lab/{song_id}")
def lab_load(song_id: str):
    path = lab_path(song_id)
    if not os.path.exists(path):
        raise HTTPException(404, "Sin sincronizacion guardada en este Mac.")
    with open(path, "r", encoding="utf-8") as handle:
        return json.load(handle)


@app.post("/lab/{song_id}")
async def lab_save(song_id: str, request: Request):
    payload = await request.json()
    if not isinstance(payload, dict) or not isinstance(payload.get("lines"), list):
        raise HTTPException(400, "Formato invalido: se esperaba { lines: [...] }.")
    path = save_lab(song_id, payload)
    return {"ok": True, "path": path, "savedAt": payload["savedAt"]}


if __name__ == "__main__":
    print(f"Alineador local en http://127.0.0.1:{PORT} (modelo {MODEL_NAME})", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
