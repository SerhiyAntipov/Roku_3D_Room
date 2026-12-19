"""Конвертує короткі звуки MP3 з CDN у WAV PCM (Roku SoundEffect грає лише WAV): моно, 22050 Гц, 16 біт, пік нормалізується.

Запуск (потрібен `pip install miniaudio`):
    python -I -X utf8 tools/mp3_to_wav.py [--src C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/sources/sound] [--out C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/sound/wav] [--rate 22050] [--peak 0.9]

Результат: <src>/wav/<імя>.wav. Тиша на початку (нижче -50 дБ) обрізається, щоб звук стартував без затримки.
"""
import argparse
import wave
from pathlib import Path

import miniaudio
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("--src", default="C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/sources/sound")
ap.add_argument("--out", default=None, help="папка WAV (за замовчуванням ../../sound/wav відносно --src)")
ap.add_argument("--rate", type=int, default=22050)
ap.add_argument("--peak", type=float, default=0.9)
a = ap.parse_args()

src = Path(a.src)
out_dir = Path(a.out) if a.out else src.parent.parent / "sound" / "wav"
out_dir.mkdir(parents=True, exist_ok=True)
total = 0
for f in sorted(src.glob("*.mp3")):
    d = miniaudio.decode_file(str(f), output_format=miniaudio.SampleFormat.SIGNED16, nchannels=1, sample_rate=a.rate)
    x = np.frombuffer(d.samples, dtype=np.int16).astype(np.float64) / 32768.0
    loud = np.nonzero(np.abs(x) > 10 ** (-50 / 20))[0]
    if len(loud) > 0:
        x = x[loud[0]:]
    pk = np.max(np.abs(x)) if len(x) else 1.0
    x = x / pk * a.peak
    pcm = (x * 32767).astype(np.int16)
    out = out_dir / (f.stem + ".wav")
    with wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(a.rate)
        w.writeframes(pcm.tobytes())
    total += out.stat().st_size
    print(f"{f.stem:20s} {len(pcm) / a.rate:4.2f} с  {out.stat().st_size / 1024:5.0f} КБ")
print(f"разом {total / 1e6:.2f} МБ")
