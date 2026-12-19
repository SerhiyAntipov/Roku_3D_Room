"""Прибирає кольоровий ореол по краях спрайтів (залишок від видалення фону) і нарізає смуги для двіжка.

Запуск:
    python -I -X utf8 tools/fix_item_edges.py <папка_textures_на_CDN>/items [--solid 250] [--iters 4]

Для кожного <тип>_128.webp: оригінал копіюється в themes/<тема>/sources/textures/items_original/ (якщо ще нема), далі колір усіх пікселів із альфою < solid
замінюється кольором найближчих непрозорих пікселів (edge bleed, ітеративне розширення), альфа не змінюється. Потім смуги 4x32 px
у items/strips/<тип>_128_w32/. Після зміни файлів на CDN збільшити ASSET_VERSION.
"""
import argparse
import os
import shutil

import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("items_dir")
ap.add_argument("--solid", type=int, default=250)
ap.add_argument("--iters", type=int, default=4)
a = ap.parse_args()

orig_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(a.items_dir))), "sources", "textures", "items_original")
os.makedirs(orig_dir, exist_ok=True)
STRIPS = 4
for f in sorted(os.listdir(a.items_dir)):
    if not f.endswith("_128.webp"):
        continue
    name = f[: -len("_128.webp")]
    src = os.path.join(a.items_dir, f)
    keep = os.path.join(orig_dir, f)
    # новий арт від дизайнера: файл у items/ новіший за збережений оригінал (після обробки ми вирівнюємо час, тож повторний запуск безпечний)
    if not os.path.exists(keep) or os.path.getmtime(src) > os.path.getmtime(keep) + 1:
        shutil.copy2(src, keep)
    im = Image.open(keep).convert("RGBA")  # завжди від оригіналу, тож скрипт можна запускати повторно
    px = np.asarray(im).astype(np.float64)
    rgb, al = px[:, :, :3].copy(), px[:, :, 3]
    solid = al >= a.solid
    # непрозорі пікселі в двох пікселях від краю з пурпурним відтінком (R і B помітно вищі за G) теж вважаємо забрудненими
    near = ~solid
    for _ in range(2):
        near = near | np.roll(near, 1, 0) | np.roll(near, -1, 0) | np.roll(near, 1, 1) | np.roll(near, -1, 1)
    magenta = (rgb[:, :, 0] - rgb[:, :, 1] > 14) & (rgb[:, :, 2] - rgb[:, :, 1] > 14)
    solid = solid & ~(near & magenta)
    filled = solid.copy()
    for _ in range(a.iters):
        # середній колір заповнених сусідів (8-сусідство) для ще не заповнених пікселів
        acc = np.zeros_like(rgb)
        cnt = np.zeros(al.shape)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                sh = np.roll(np.roll(filled, dy, axis=0), dx, axis=1)
                shc = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
                acc += shc * sh[:, :, None]
                cnt += sh
        grow = (~filled) & (cnt > 0)
        rgb[grow] = acc[grow] / cnt[grow][:, None]
        filled |= grow
    # непрозорі лишаємо, напівпрозорі й повністю прозорі (у зоні розширення) отримують колір із середини
    out = px.copy()
    edge = ~solid
    out[:, :, :3][edge] = rgb[edge]
    res = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")
    res.save(src, lossless=True)
    t_keep = os.path.getmtime(keep)
    os.utime(src, (t_keep, t_keep))
    sdir = os.path.join(a.items_dir, "strips", f"{name}_128_w{128 // STRIPS}")
    os.makedirs(sdir, exist_ok=True)
    for k in range(STRIPS):
        res.crop((k * (128 // STRIPS), 0, (k + 1) * (128 // STRIPS), 128)).save(os.path.join(sdir, f"{name}_128_strip{k:02d}.webp"), lossless=True)
    print(f"{name}: оброблено, непрозорих {int(solid.sum())}, змінено країв {int(edge.sum())}")
