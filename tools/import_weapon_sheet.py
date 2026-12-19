"""Нарізка спрайт-аркуша зброї від першої особи (5 колонок x 2 ряди = 10 кадрів) у файли textures/weapons/<імя>_<N>.webp.

Запуск:
    python -I -X utf8 tools/import_weapon_sheet.py <аркуш.png> <імя> <папка_textures_на_CDN> [--preview doc/weapon_<імя>.png]
Приклад:
    python -I -X utf8 tools/import_weapon_sheet.py C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/sources/textures/gun.png pistol C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/textures

Кадри ріжуться за рівною сіткою (межі колонок лежать у прогалинах між кадрами, це перевіряється), кожен кадр зберігає своє положення в клітинці,
тож рука не «стрибає»: основа рукава внизу кадру. Усі кадри однакового розміру (вивід у консоль). Номери по рядках: 0..4 верхній ряд, 5..9 нижній.
Після зміни файлів підняти ASSET_VERSION у v2/src/constants.ts.
"""
import argparse
import math
import os

import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("sheet")
ap.add_argument("name")
ap.add_argument("textures_dir")
ap.add_argument("--preview", default=None)
ap.add_argument("--cols", type=int, default=5)
ap.add_argument("--rows", type=int, default=2)
a = ap.parse_args()

im = Image.open(a.sheet).convert("RGBA")
W, H = im.size
alpha = np.asarray(im)[:, :, 3] > 20
cw = math.ceil(W / a.cols)
ch = H // a.rows
out_dir = os.path.join(a.textures_dir, "weapons")
os.makedirs(out_dir, exist_ok=True)

# перевірка: межі клітинок не розрізають вміст кадру
bad = 0
for r in range(a.rows):
    for c in range(1, a.cols):
        x = round(c * W / a.cols)
        if alpha[r * ch : (r + 1) * ch, max(0, x - 1) : x + 1].any():
            bad += 1
if bad:
    print(f"УВАГА: {bad} меж клітинок перетинають вміст")

frames = []
for r in range(a.rows):
    for c in range(a.cols):
        x0 = round(c * W / a.cols)
        tile = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        tile.alpha_composite(im.crop((x0, r * ch, min(W, x0 + cw), (r + 1) * ch)))
        tile.save(os.path.join(out_dir, f"{a.name}_{r * a.cols + c}.webp"), lossless=True)
        frames.append(tile)
print(f"{a.name}: {len(frames)} кадрів {cw}x{ch} px -> {out_dir}")

if a.preview:
    sheet = Image.new("RGBA", (cw * a.cols, ch * a.rows), (60, 56, 52, 255))
    for i, t in enumerate(frames):
        sheet.alpha_composite(t, ((i % a.cols) * cw, (i // a.cols) * ch))
    sheet.convert("RGB").save(a.preview)
    print("прев'ю:", a.preview)
