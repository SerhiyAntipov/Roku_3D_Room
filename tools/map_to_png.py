"""Малює карту нашого формату (JSON) у PNG: стіни, двері, підлога, старт, сходи, сітка й підписи координат.

Запуск:
    python -I -X utf8 tools/map_to_png.py <карта.json> <вихід.png> [--cell 24]
Кожен поверх окремою картинкою: <вихід>_<імя поверху>.png.
Умовні: стіна кольором текстури (цегла червонувата, камінь сірий, дерево коричневе, орієнтири фіолетові), світло-синій проєм дверей з номером і червона лінія площини на межі edge, світла підлога, зелений старт зі стрілкою напрямку, сині сходи.
"""
import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument("map")
ap.add_argument("out")
ap.add_argument("--cell", type=int, default=24)
a = ap.parse_args()

m = json.loads(Path(a.map).read_text(encoding="utf8"))
cs = a.cell
legend = m["legend"]
try:
    font = ImageFont.truetype("arial.ttf", max(9, cs // 2))
    big = ImageFont.truetype("arial.ttf", 16)
except OSError:
    font = big = ImageFont.load_default()

COL = {
    "bg": (24, 24, 28),
    "wall": (92, 92, 100),
    "wall_alt": (120, 100, 150),
    "floor": (222, 222, 210),
    "grid": (200, 200, 190),
    "door": (230, 140, 40),
    "start": (60, 190, 90),
    "stairs": (70, 120, 220),
}
WALL_TINT = {"brick": (150, 78, 58), "stone": (120, 124, 132), "wood": (150, 100, 48), "testBL": COL["wall_alt"], "testTR": COL["wall_alt"]}
out = Path(a.out)
margin = 32

for lv in m["levels"]:
    rows = lv["rows"]
    h, w = len(rows), len(rows[0])
    img = Image.new("RGB", (w * cs + margin * 2, h * cs + margin * 2 + 22), COL["bg"])
    d = ImageDraw.Draw(img)
    d.text((margin, 4), f"{m['name']} / {lv['name']}  {w}x{h}, висота кімнати {m['heightCells']}", fill=(255, 255, 255), font=big)
    top = margin + 6
    door_n = 0
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            x0, y0 = margin + c * cs, top + r * cs
            ent = legend.get(ch, {})
            box = (x0, y0, x0 + cs, y0 + cs)
            if "wall" in ent:
                tint = WALL_TINT.get(ent["wall"], COL["wall"])
                d.rectangle(box, fill=tint)
            elif "door" in ent:
                # клітинка дверей прохідна (проєм); площина дверей червона лінія на межі edge (N/S/E/W)
                door_n += 1
                d.rectangle(box, fill=(170, 200, 235), outline=COL["grid"])
                e = ent.get("edge", "N")
                if e in ("N", "S"):
                    yy = y0 if e == "N" else y0 + cs
                    d.line((x0 + 1, yy, x0 + cs - 1, yy), fill=(230, 30, 30), width=5)
                else:
                    xx = x0 + cs if e == "E" else x0
                    d.line((xx, y0 + 1, xx, y0 + cs - 1), fill=(230, 30, 30), width=5)
                d.text((x0 + cs // 4, y0 + cs // 4), str(door_n), fill=(20, 40, 90), font=font)
            elif "stairs" in ent:
                d.rectangle(box, fill=COL["stairs"], outline=COL["grid"])
                d.text((x0 + cs // 4, y0 + cs // 5), ch, fill=(255, 255, 255), font=font)
            else:
                d.rectangle(box, fill=COL["floor"], outline=COL["grid"])
                if "start" in ent:
                    d.ellipse((x0 + 3, y0 + 3, x0 + cs - 3, y0 + cs - 3), fill=COL["start"])
                    yaw = math.radians(ent.get("yawDeg", 0))
                    cx, cy = x0 + cs / 2, y0 + cs / 2
                    d.line((cx, cy, cx + math.sin(yaw) * cs * 0.9, cy - math.cos(yaw) * cs * 0.9), fill=(0, 80, 0), width=3)
    # підписи осей: колонки зверху (кожна 5-та), рядки ліворуч (кожен 5-й; row 0 = max z, північ)
    for c in range(0, w, 5):
        d.text((margin + c * cs + 2, top - 14), str(c), fill=(255, 255, 255), font=font)
    for r in range(0, h, 5):
        d.text((4, top + r * cs + 2), str(r), fill=(255, 255, 255), font=font)
    p = out.with_name(f"{out.stem}_{lv['name']}{out.suffix}")
    img.save(p)
    print(f"{p}: {w}x{h} клітинок, дверей {door_n}")
