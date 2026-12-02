import json
import re
import unicodedata
from collections import defaultdict
from difflib import SequenceMatcher
from itertools import groupby
from pathlib import Path

import numpy as np

CATALOG = json.loads(Path(__file__).with_name("catalog.json").read_text(encoding="utf-8"))
RATE = 16000


def normalize(text):
    folded = unicodedata.normalize("NFKD", text.casefold())
    return " ".join(re.findall(r"[a-z0-9]+", folded.encode("ascii", "ignore").decode()))


def similarity(query, phrase):
    words = normalize(phrase).split()
    count = len(query.split())
    # Compare adjacent words so that a remembered fragment can match a longer phrase.
    return max((SequenceMatcher(None, query, " ".join(words[i:i + count])).ratio()
                for i in range(len(words))), default=0)


def pitches(pcm):
    signal = np.frombuffer(pcm, dtype="<i2").astype(float)
    frames = []
    for start in range(0, len(signal) - 1023, 320):
        frame = signal[start:start + 1024]
        frame = frame - frame.mean()
        note = None
        if np.sqrt(np.mean(frame ** 2)) > 100:
            spectrum = np.fft.rfft(frame * np.hanning(len(frame)), 2048)
            corr = np.fft.irfft(np.abs(spectrum) ** 2)
            peaks = [i for i in range(12, 201) if corr[i-1] < corr[i] >= corr[i+1]]
            if peaks:
                threshold = max(0.52 * corr[0], 0.9 * max(corr[i] for i in peaks))
                lag = next((i for i in peaks if corr[i] >= threshold), None)
                if lag:
                    note = round(69 + 12 * np.log2(RATE / lag / 440))
        frames.append(note)
    stable = [note for note, group in groupby(frames)
              if note is not None and len(list(group)) >= 3]
    return [note for note, _ in groupby(stable)]


def melody_distance(query, reference):
    # Work in semitone intervals; allow a fragment to begin anywhere in the theme.
    delta = np.diff(query)
    theme = np.diff([note for note, _ in groupby(reference)])
    if len(delta) < 4 or len(delta) > 2 * len(theme):
        return float("inf")
    previous = np.zeros(len(theme) + 1)
    for interval in delta:
        row = np.full(len(theme) + 1, np.inf)
        for j, target in enumerate(theme, 1):
            row[j] = min(previous[j-1] + abs(interval - target),
                         previous[j] + 2.5, row[j-1] + 2.5)
        previous = row
    return min(previous[1:]) / len(delta)


def local_rank(text="", context="", pcm=b""):
    results = {}
    rankings = defaultdict(list)
    notes = pitches(pcm) if pcm else []
    for song in CATALOG:
        title = song["title"]
        results[title] = {"title": title, "artist": song["artist"], "signals": []}
        for label, clue, options in (
            ("Palavras", text, [title, *song["phrases"]]),
            ("Contexto", context, song["tags"]),
        ):
            query = normalize(clue)
            if len(query) >= 3:
                score = max(similarity(query, option) for option in options)
                if score >= 0.71:
                    rankings[label].append((score, title))
        distance = melody_distance(notes, song["notes"])
        if distance <= 0.85:
            rankings["Melodia"].append((-distance, title))
    scores = defaultdict(float)
    for label, entries in rankings.items():
        for position, (_, title) in enumerate(sorted(entries, reverse=True), 1):
            scores[title] += 1 / (60 + position)
            results[title]["signals"].append(label)
    return [results[title] for title in sorted(scores, key=scores.get, reverse=True)]
