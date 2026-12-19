"""Арт екрана завантаження й меню у ПАКЕТ застосунку (v2/pkg/arts/loading/, шлях pkg:/arts/loading/...): він вантажиться синхронно (loadSync),
тож екран з'являється цілим. Приклад організації: crazino-typescript/src/models/gameLoading.

Запуск:
    python -I -X utf8 tools/import_ui_art.py <папка_textures_на_CDN> [--out v2/pkg/arts/loading]

Вхід (у themes/<тема>/sources/textures/, поряд із папкою textures):
  image_6a283aac.png: верхні 1280x720 це повноекранна рамка-тло (frame_bg.webp)
  loading.png: три шматки на прозорому фоні: темна панель для назви (y 0..40), металева рамка смуги з прозорим вікном (y 70..129),
               синя смугаста заливка смуги прогресу (y 164..197)
Вихід: frame_bg.webp, title_panel.webp, bar_frame.webp, bar_fill.webp (ЦІЛА заливка: смуга прогресу це ця картинка в групі з clippingRect,
       без нарізання на шматки) і ui.json з розмірами та положенням вікна рамки.
"""
import argparse
import json
import os

import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("textures_dir")
ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "v2", "pkg", "arts", "loading"))
a = ap.parse_args()

out = os.path.abspath(a.out)
os.makedirs(out, exist_ok=True)

sheet = Image.open(os.path.join(a.textures_dir, "..", "sources", "textures", "image_6a283aac.png")).convert("RGBA")
bg = sheet.crop((0, 0, 1280, 720))
bg.save(os.path.join(out, "frame_bg.webp"), quality=90, method=6)

ld = Image.open(os.path.join(a.textures_dir, "..", "sources", "textures", "loading.png")).convert("RGBA")
arr = np.asarray(ld)[:, :, 3] > 20
rows = arr.any(axis=1)
segs, s = [], None
for y in range(ld.height):
    if rows[y] and s is None:
        s = y
    if not rows[y] and s is not None:
        segs.append((s, y - 1))
        s = None
if s is not None:
    segs.append((s, ld.height - 1))
assert len(segs) == 3, segs


def bbox(seg):
    y0, y1 = seg
    cols = np.where(arr[y0 : y1 + 1].any(axis=0))[0]
    return cols.min(), y0, cols.max() + 1, y1 + 1


title = ld.crop(bbox(segs[0]))
frame = ld.crop(bbox(segs[1]))
fill = ld.crop(bbox(segs[2]))
title.save(os.path.join(out, "title_panel.webp"), lossless=True)
frame.save(os.path.join(out, "bar_frame.webp"), lossless=True)

# вікно рамки: прозорий прямокутник у центрі
fa = np.asarray(frame)[:, :, 3]
mid = frame.height // 2
xs = np.where(fa[mid] < 20)[0]
cx = frame.width // 2
ys = np.where(fa[:, cx] < 20)[0]
win = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)

fill.save(os.path.join(out, "bar_fill.webp"), lossless=True)

info = {"frame_bg": [1280, 720], "title_panel": list(title.size), "bar_frame": list(frame.size), "bar_window": list(win), "bar_fill": list(fill.size)}
with open(os.path.join(out, "ui.json"), "w", encoding="utf8") as f:
    json.dump(info, f, indent=2)
print(info)
