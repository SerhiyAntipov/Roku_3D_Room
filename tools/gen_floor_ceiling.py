"""Генерує градієнтні текстури підлоги й стелі (сіра шкала; колір задає blendColor у сцені).

Запуск:
    python -I -X utf8 tools/gen_floor_ceiling.py <папка_textures_на_CDN> [--rows 360] [--k 4.0] [--min 0.22]

Результат: <папка>/env/floor_grad_4x<rows>.webp (рядок 0 = горизонт, далі до низу екрана світліше)
           <папка>/env/ceiling_grad_4x<rows>.webp (дзеркально: найсвітліше вгорі, до горизонту темніше)
Яскравість рядка слідує відстані до плоскої підлоги: відстань ~ 1 / (y - горизонт), тому b(t) = min + (1 - min) * (1 - exp(-k t)),
де t = відстань від горизонту в частках половини екрана (0..1). Після зміни файлів на CDN збільшити ASSET_VERSION.
"""
import argparse
import math
import os

import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("textures_dir")
ap.add_argument("--rows", type=int, default=360)
ap.add_argument("--k", type=float, default=4.0)
ap.add_argument("--min", type=float, default=0.22, dest="bmin")
a = ap.parse_args()

R = a.rows
out_dir = os.path.join(a.textures_dir, "env")
os.makedirs(out_dir, exist_ok=True)


def brightness(t: float) -> float:
    return a.bmin + (1.0 - a.bmin) * (1.0 - math.exp(-a.k * t))


floor = np.zeros((R, 4, 4), dtype=np.uint8)
ceil = np.zeros((R, 4, 4), dtype=np.uint8)
for r in range(R):
    t = (r + 0.5) / R  # 0 біля горизонту, 1 біля краю екрана
    v = int(round(255 * brightness(t)))
    floor[r, :, :3] = v
    floor[r, :, 3] = 255
    # стеля: рядок 0 угорі (далеко від горизонту), тож t для стелі = 1 - t_row
    vc = int(round(255 * brightness(1.0 - t)))
    ceil[r, :, :3] = vc
    ceil[r, :, 3] = 255
Image.fromarray(floor, "RGBA").save(os.path.join(out_dir, f"floor_grad_4x{R}.webp"), lossless=True)
Image.fromarray(ceil, "RGBA").save(os.path.join(out_dir, f"ceiling_grad_4x{R}.webp"), lossless=True)
print(f"записано в {out_dir}: floor_grad_4x{R}.webp (горизонт {brightness(0.0):.2f} .. низ {brightness(1.0):.2f}), ceiling_grad_4x{R}.webp (дзеркально)")
