"""Генерує тінь для підлоги 128x64 RGBA: щільне ядро (контактне затемнення під ногами/основою) плюс м'яка півтінь.

Запуск:
    python -I -X utf8 tools/gen_shadow.py <папка_textures_на_CDN>/items [--core 0.55] [--soft 0.45] [--core-r 0.5]

Альфа = soft * (1 - r)^1.3 + core * max(0, 1 - r / core_r)^1.6, обмежена 0.95; r = відстань від центру в частках півосі.
Після зміни файлу збільшити ASSET_VERSION.
"""
import argparse
import math
import os

from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("items_dir")
ap.add_argument("--core", type=float, default=0.55)
ap.add_argument("--soft", type=float, default=0.45)
ap.add_argument("--core-r", type=float, default=0.5, dest="core_r")
a = ap.parse_args()
w, h = 128, 64
im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
px = im.load()
for y in range(h):
    for x in range(w):
        u = (x + 0.5 - w / 2) / (w / 2)
        v = (y + 0.5 - h / 2) / (h / 2)
        r = math.hypot(u, v)
        soft = a.soft * max(0.0, 1.0 - r) ** 1.3
        core = a.core * max(0.0, 1.0 - r / a.core_r) ** 1.6
        px[x, y] = (0, 0, 0, int(255 * min(0.95, soft + core)))
os.makedirs(a.items_dir, exist_ok=True)
im.save(os.path.join(a.items_dir, "shadow_128x64.webp"), lossless=True)
print("записано", os.path.join(a.items_dir, "shadow_128x64.webp"))
