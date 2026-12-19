"""Генерує оригінальну музичну петлю в дусі Wolfenstein 3D (темний мінор, рубаний бас, FM-«металофон», барабани) без семплів.

Запуск:
    python -I -X utf8 tools/gen_music.py [--out C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/audio/theme_bunker.wav] [--seed 7]

Моно 44100 Гц; MP3 128 кбіт/с (Roku Audio стабільно стримить MP3; WAV 22 кГц по http лишався в стані startup) або WAV PCM. Темп 138, 32 такти ~ 56 с, кінець підхоплює початок (loop).
Мелодії й акорди написані тут нотами (не копія жодного відомого твору).
"""
import argparse
import wave
from pathlib import Path

import numpy as np

SR = 44100
BPM = 138
BEAT = 60.0 / BPM
STEP = BEAT / 2  # вісімка
BARS = 32

ap = argparse.ArgumentParser()
ap.add_argument("--out", default="C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/audio/theme_bunker.mp3", help=".mp3 (потрібен pip install lameenc) або .wav")
ap.add_argument("--seed", type=int, default=7)
a = ap.parse_args()
rng = np.random.default_rng(a.seed)

NOTE = {"C": 0, "C#": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "Bb": 10, "B": 11}


def hz(name: str) -> float:
    n, o = name[:-1], int(name[-1])
    return 440.0 * 2 ** ((NOTE[n] + 12 * (o - 4) - 9) / 12)


total = int(SR * STEP * 8 * BARS) + SR  # хвіст на загасання
buf = np.zeros(total, dtype=np.float64)


def put(t0: float, sig: np.ndarray, gain: float) -> None:
    i = int(t0 * SR)
    j = min(total, i + len(sig))
    if j > i:
        buf[i:j] += sig[: j - i] * gain


def env(n: int, atk: float, dec: float, sus: float = 0.0) -> np.ndarray:
    t = np.arange(n) / SR
    e = np.exp(-t / dec) * (1 - sus) + sus
    e *= np.minimum(1.0, t / max(atk, 1e-4))
    return e


def pulse(f: float, dur: float, duty: float, atk=0.004, dec=0.12, sus=0.25) -> np.ndarray:
    n = int(dur * SR)
    ph = (np.arange(n) / SR * f) % 1.0
    return np.where(ph < duty, 1.0, -1.0) * env(n, atk, dec, sus)


def fm(f: float, dur: float, ratio=2.0, index=3.0, dec=0.35, idec=0.18) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    mod = np.sin(2 * np.pi * f * ratio * t) * index * np.exp(-t / idec)
    return np.sin(2 * np.pi * f * t + mod) * env(n, 0.003, dec, 0.0)


def tri(f: float, dur: float, dec=0.2, sus=0.35) -> np.ndarray:
    n = int(dur * SR)
    ph = (np.arange(n) / SR * f) % 1.0
    return (4 * np.abs(ph - 0.5) - 1) * env(n, 0.004, dec, sus)


def kick() -> np.ndarray:
    n = int(0.16 * SR)
    t = np.arange(n) / SR
    f = 45 + 110 * np.exp(-t / 0.03)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.07)


def snare() -> np.ndarray:
    n = int(0.14 * SR)
    t = np.arange(n) / SR
    return (rng.uniform(-1, 1, n) * 0.8 + np.sin(2 * np.pi * 190 * t) * 0.4) * np.exp(-t / 0.04)


def hat(open_: bool = False) -> np.ndarray:
    n = int((0.09 if open_ else 0.035) * SR)
    t = np.arange(n) / SR
    x = rng.uniform(-1, 1, n)
    x = x - np.concatenate([[0], x[:-1]])  # просте підсилення верхів
    return x * np.exp(-t / (0.05 if open_ else 0.015))


# --- музична основа: акорди по тактах (корінь басу, терція/квінта для арпеджіо) ---
# 8 тактів кожної частини; A: Am Am F E | Am Dm Bb E ; потім варіації
PROG_A = ["A", "A", "F", "E", "A", "D", "Bb", "E"]
PROG_B = ["A", "G", "F", "E", "A", "F", "D", "E"]
ROOT = {"A": "A2", "G": "G2", "F": "F2", "E": "E2", "D": "D2", "Bb": "Bb1"}
# корінь, мала/велика терція, квінта (в мінорі або мажорі залежно від акорда): E й Bb, F, G мажорні
CHORD = {
    "A": ["A", "C", "E"],
    "G": ["G", "B", "D"],
    "F": ["F", "A", "C"],
    "E": ["E", "G#", "B"],
    "D": ["D", "F", "A"],
    "Bb": ["Bb", "D", "F"],
}

# мелодія 1: 8 тактів, 8 вісімок у такті; None = пауза; (нота, довжина у вісімках)
M1 = [
    [("E5", 2), ("E5", 1), ("D5", 1), ("C5", 2), ("A4", 2)],
    [("C5", 1), ("D5", 1), ("E5", 2), ("A4", 4)],
    [("F5", 2), ("E5", 1), ("D5", 1), ("C5", 2), ("A4", 2)],
    [("G#4", 2), ("B4", 2), ("E5", 4)],
    [("E5", 2), ("E5", 1), ("D5", 1), ("C5", 2), ("A4", 2)],
    [("D5", 2), ("F5", 2), ("A5", 2), ("F5", 2)],
    [("F5", 2), ("D5", 2), ("Bb4", 2), ("D5", 2)],
    [("E5", 1), ("D5", 1), ("C5", 1), ("B4", 1), ("G#4", 4)],
]
# мелодія 2 (вища, з синкопами) для частини C
M2 = [
    [("A5", 1), (None, 1), ("A5", 1), ("G5", 1), ("E5", 2), ("C5", 2)],
    [("D5", 1), ("E5", 1), ("G5", 2), ("E5", 4)],
    [("A5", 1), (None, 1), ("A5", 1), ("C6", 1), ("A5", 2), ("F5", 2)],
    [("E5", 2), ("G#5", 2), ("B5", 2), ("G#5", 2)],
    [("A5", 1), (None, 1), ("A5", 1), ("G5", 1), ("E5", 2), ("C5", 2)],
    [("F5", 2), ("A5", 2), ("D6", 2), ("C6", 2)],
    [("D6", 2), ("C6", 1), ("Bb5", 1), ("A5", 2), ("F5", 2)],
    [("E5", 1), ("F5", 1), ("E5", 1), ("D5", 1), ("B4", 2), ("G#4", 2)],
]


def render_bass(bar: int, chord: str, variation: int) -> None:
    r = hz(ROOT[chord])
    t0 = bar * 8 * STEP
    for s in range(8):
        # рубаний бас: корінь, корінь, октава, корінь ... з акцентом
        f = r * (2 if s in (3, 7) and variation >= 1 else 1)
        if variation == 2 and s == 5:
            f = r * 1.5  # квінта
        put(t0 + s * STEP, pulse(f, STEP * 0.9, 0.5, dec=0.09, sus=0.45), 0.30 if s % 2 == 0 else 0.22)


def render_drums(bar: int, level: int) -> None:
    t0 = bar * 8 * STEP
    for s in range(8):
        t = t0 + s * STEP
        if s in (0, 4) or (level >= 2 and s == 5):
            put(t, kick(), 0.65)
        if s in (2, 6):
            put(t, snare(), 0.38)
        if level >= 1:
            put(t, hat(s == 7), 0.12 if s % 2 else 0.09)


def render_arp(bar: int, chord: str, octave: int) -> None:
    t0 = bar * 8 * STEP
    notes = [n + str(octave) for n in CHORD[chord]]
    seq = [0, 1, 2, 1, 0, 1, 2, 1]
    for s in range(8):
        put(t0 + s * STEP, tri(hz(notes[seq[s]]), STEP * 0.8, dec=0.1, sus=0.2), 0.11)


def render_melody(bar0: int, mel, gain=0.20, fmode=True) -> None:
    for i, bar in enumerate(mel):
        t = (bar0 + i) * 8 * STEP
        pos = 0
        for note, ln in bar:
            if note is not None:
                dur = ln * STEP * 0.95
                sig = fm(hz(note), dur, ratio=2.0, index=2.6, dec=0.3, idec=0.15) if fmode else pulse(hz(note), dur, 0.25)
                put(t + pos * STEP, sig, gain)
            pos += ln


def render_pad(bar: int, chord: str) -> None:
    t0 = bar * 8 * STEP
    for n in CHORD[chord]:
        put(t0, tri(hz(n + "3"), 8 * STEP * 0.98, dec=2.0, sus=0.7), 0.045)


for b in range(BARS):
    part = b // 8
    chord = (PROG_A if part in (0, 1, 3) else PROG_B)[b % 8]
    render_bass(b, chord, [0, 1, 2, 1][part])
    render_drums(b, [0, 1, 2, 1][part])
    if part >= 1:
        render_arp(b, chord, 4 if part != 2 else 5)
    if part in (2,):
        render_pad(b, chord)

render_melody(8, M1)
render_melody(16, M2, gain=0.19)
render_melody(24, M1, gain=0.17, fmode=False)

# нормалізація: пік -2 дБ, легке м'яке обмеження
peak = np.max(np.abs(buf))
buf = np.tanh(buf / peak * 1.25) / np.tanh(1.25) * 0.8
# петля: хвіст після останнього такту накладаємо на початок, щоб перехід був безшовним
loop_n = int(SR * STEP * 8 * BARS)
tail = buf[loop_n:]
buf = buf[:loop_n].copy()
buf[: len(tail)] += tail[: len(buf)]
pcm = (np.clip(buf, -1, 1) * 32767).astype(np.int16)

out = Path(a.out)
out.parent.mkdir(parents=True, exist_ok=True)
if out.suffix.lower() == ".mp3":
    import lameenc

    enc = lameenc.Encoder()
    enc.set_bit_rate(128)
    enc.set_in_sample_rate(SR)
    enc.set_channels(1)
    enc.set_quality(2)
    out.write_bytes(bytes(enc.encode(pcm.tobytes()) + enc.flush()))
else:
    with wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
print(f"{out}: {len(pcm) / SR:.1f} с, {out.stat().st_size / 1e6:.2f} МБ, пік {np.max(np.abs(pcm)) / 32767:.2f}")
