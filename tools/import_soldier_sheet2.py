"""Імпорт фінального спрайт-листа солдата (7x4, 28 кадрів, вид спереду) у кадри двіжка.

Запуск:
    python -I -X utf8 tools/import_soldier_sheet2.py <лист.png, зазвичай textures/sources/enemies/...> <папка_textures_на_CDN> [--preview doc/soldier_final_import.png]

Мапінг кадрів листа (нумерація з 1, зліва направо, ряд за рядом) у кадри двіжка (рішення 2026-12-19):
    10 -> idle (базова стійка: початок і кінець серії стрільби);  2,3,7,8 -> walk0..walk3 (праворуч, ліворуч, праворуч, ліворуч);
    11,12,15,16 -> shoot1..shoot4 (одиночний постріл: прицілюється, ближче, спалах = shoot3, віддача з димом);
    20 -> pain;  21..25 -> death1..death5;  27 -> corpse (декаль 256x96).
    Не імпортуються: 1, 4, 5, 6, 9 (дублі стійки/ходьби), 13, 14, 17, 18, 19 (другий постріл і дублі), 26 і 28 (дублі лежачого).

Що робить:
 1. Знаходить постаті по сітці 7x4 (зв'язні групи, центроїд у клітинці), прибирає сміття навколо (майже прозорі пікселі далі 2 px від постаті; спалах зберігає).
 2. Вирівнює колір кадру 15 (спалах) під сусідні (16, 12, 11): тканина й чоботи окремо, спалах не чіпає.
 3. Масштаб 1:1 (стоячі постаті ~230 px). Підошви на рядку 248 полотна: для рядів 1-3 спільна лінія ряду (медіана), щоб підскок у бігу лишився; для падіння окремо по кадру.
    По горизонталі: за сіткою листа (вісь колонки на полотні в x = 55; для падіння 256x256 те саме відносно центра), лежачі кадри 22-25 за центром габаритів.
 4. Нарізає кожен кадр на 4 смуги (32 px для полотна 128, 64 px для 256) у enemies/soldier/strips/ (ENEMY_STRIPS у config/enemies.ts).
"""
import argparse
import os
import shutil
from collections import deque

import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("sheet")
ap.add_argument("textures_dir")
ap.add_argument("--preview", default=None)
a = ap.parse_args()

MAP = {10: "idle", 2: "walk0", 3: "walk1", 7: "walk2", 8: "walk3",
       11: "shoot1", 12: "shoot2", 15: "shoot3", 16: "shoot4",
       20: "pain", 21: "death1", 22: "death2", 23: "death3", 24: "death4", 25: "death5", 27: "corpse"}
GRID0, GRID_PITCH, AXIS = 149.5, 249.45, 55  # вісь колонки 0, крок колонок (px листа), x осі на полотні 128
COLOR_MATCH = {15: [16, 12, 11]}

sheet = Image.open(a.sheet).convert("RGBA")
arr = np.asarray(sheet).copy()
H, W = arr.shape[:2]
solid = arr[:, :, 3] > 200

# зв'язні групи й розкладка по клітинках сітки 7x4
lab = np.zeros((H, W), np.int32)
comps = []
n = 0
for y in range(H):
    for x in range(W):
        if solid[y, x] and lab[y, x] == 0:
            n += 1
            q = deque([(y, x)])
            lab[y, x] = n
            xs, ys = [], []
            while q:
                cy, cx = q.popleft()
                xs.append(cx)
                ys.append(cy)
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        yy, xx = cy + dy, cx + dx
                        if 0 <= yy < H and 0 <= xx < W and solid[yy, xx] and lab[yy, xx] == 0:
                            lab[yy, xx] = n
                            q.append((yy, xx))
            if len(xs) >= 150:
                comps.append((n, min(xs), min(ys), max(xs), max(ys)))
cw, ch = W / 7, H / 4
cells: dict[int, list] = {}
for c in comps:
    cx, cy = (c[1] + c[3]) / 2, (c[2] + c[4]) / 2
    cells.setdefault(int(cy // ch) * 7 + int(cx // cw) + 1, []).append(c)
missing = [f for f in MAP if f not in cells]
assert not missing, f"у листі немає потрібних кадрів: {missing}"
box = {f: (min(c[1] for c in cs), min(c[2] for c in cs), max(c[3] for c in cs), max(c[4] for c in cs)) for f, cs in cells.items()}


def flash_mask(px):
    r, g = px[..., 0].astype(float), px[..., 1].astype(float)
    return (r > g * 1.25) & (r > 140)


def zones(sub):
    h = sub.shape[0]
    rows = np.arange(h)[:, None] * np.ones((1, sub.shape[1]))
    body = (sub[..., 3] > 200) & ~flash_mask(sub)
    return body & (rows > h * 0.88), body & (rows <= h * 0.88) & (rows > h * 0.30), rows, h


def stat(p):
    return p.mean(axis=0), p.std(axis=0) + 1e-6


def color_match(f, refs):
    x0, y0, x1, y1 = box[f]
    sub = arr[y0 : y1 + 1, x0 : x1 + 1]
    boots, cloth, rows, h = zones(sub)
    rb, rc = [], []
    for r in refs:
        rx0, ry0, rx1, ry1 = box[r]
        rs = arr[ry0 : ry1 + 1, rx0 : rx1 + 1]
        bb, cc, _, _ = zones(rs)
        rb.append(rs[bb][:, :3].astype(float))
        rc.append(rs[cc][:, :3].astype(float))
    tb, tc = stat(np.concatenate(rb)), stat(np.concatenate(rc))
    out = sub.astype(float)
    notflash = (sub[..., 3] > 0) & ~flash_mask(sub)
    for mask, tgt, zone in ((cloth, tc, notflash & (rows <= h * 0.88)), (boots, tb, notflash & (rows > h * 0.88))):
        sm, ss = stat(sub[mask][:, :3].astype(float))
        for c in range(3):
            v = (out[..., c] - sm[c]) / ss[c] * tgt[1][c] + tgt[0][c]
            out[..., c] = np.where(zone, np.clip(v, 0, 255), out[..., c])
    arr[y0 : y1 + 1, x0 : x1 + 1] = out.astype(np.uint8)


for f, refs in COLOR_MATCH.items():
    color_match(f, refs)


def grow(m, k):
    out = m.copy()
    for _ in range(k):
        out = out | np.roll(out, 1, 0) | np.roll(out, -1, 0) | np.roll(out, 1, 1) | np.roll(out, -1, 1)
    return out


bright = (arr[:, :, 0] >= 200) & (arr[:, :, 1] >= 110) & (arr[:, :, 3] >= 40)


def extract(f):
    """Кадр f листа як RGBA без сміття навколо (обрізаний по тілу)."""
    mask = np.zeros((H, W), bool)
    for c in cells[f]:
        mask |= lab == c[0]
    keep = grow(mask, 2) | (grow(mask, 14) & bright)
    x0, y0, x1, y1 = box[f]
    X0, Y0, X1, Y1 = max(0, x0 - 16), max(0, y0 - 16), min(W, x1 + 17), min(H, y1 + 17)
    crop = arr[Y0:Y1, X0:X1].copy()
    crop[:, :, 3] = np.where(keep[Y0:Y1, X0:X1], crop[:, :, 3], 0)
    # у межах свого кадру: інші кадри не чіпаємо (область не заходить далі 16 px, між кадрами більше)
    im = Image.fromarray(crop, "RGBA")
    bb = im.getchannel("A").getbbox()
    return im.crop(bb), (X0 + bb[0], Y0 + bb[1], X0 + bb[2] - 1, Y0 + bb[3] - 1)


# спільна лінія ґрунту рядів 1..3: медіана низу постатей ряду
row_base = {}
for r in range(3):
    row_base[r] = int(np.median([box[r * 7 + c + 1][3] for c in range(7)]))
print("лінії ґрунту рядів:", row_base)

frames = {}
for f, name in MAP.items():
    im, bb = extract(f)
    row = (f - 1) // 7
    if name == "corpse":
        canvas = Image.new("RGBA", (256, 96), (0, 0, 0, 0))
        assert im.width <= 256 and im.height <= 96, (im.size)
        canvas.alpha_composite(im, ((256 - im.width) // 2, (96 - im.height) // 2))
        frames[name] = canvas
        print(f"corpse: {im.width}x{im.height}")
        continue
    cwid = 256 if name.startswith("death") else 128
    canvas = Image.new("RGBA", (cwid, 256), (0, 0, 0, 0))
    # низ: рядки 1-3 за спільною лінією (підскок у бігу зберігається), падіння 22-25 за самим кадром
    if row < 3 and name != "death2" and name != "death3" and name != "death4" and name != "death5":
        bottom_in_frame = bb[3]
        y = 248 - im.height + 1 - max(0, row_base[row] - bottom_in_frame)
    else:
        y = 248 - im.height + 1
    # горизонталь: за сіткою листа (художник вирівняв ступні кожної клітинки по осі колонки), тож тіло не стрибає між кадрами.
    # Вісь колонки k = GRID0 + k*GRID_PITCH у координатах листа; на полотні вона в x = AXIS (трохи лівіше центра, щоб ствол гвинтівки вміщався).
    # Падіння 22-25 (лежачі) за центром габаритів.
    if row < 3:
        axis = (AXIS if cwid == 128 else AXIS + 64)
        x = bb[0] - (GRID0 + ((f - 1) % 7) * GRID_PITCH) + axis
        x = int(round(min(max(x, 0), cwid - im.width)))
    else:
        x = cwid // 2 - im.width // 2
    assert 0 <= x and x + im.width <= cwid, (name, x, im.width)
    assert y >= 0, (name, y)
    canvas.alpha_composite(im, (x, y))
    frames[name] = canvas

enemies_dir = os.path.join(a.textures_dir, "enemies", "soldier")
# прибрати старі кадри, яких більше немає в наборі
for old in os.listdir(enemies_dir):
    if old.startswith("soldier_") and old.endswith(".webp"):
        os.remove(os.path.join(enemies_dir, old))
sdir_root = os.path.join(enemies_dir, "strips")
for old in os.listdir(sdir_root):
    if old.startswith("soldier_"):
        shutil.rmtree(os.path.join(sdir_root, old))

STRIPS = 4
for name, im in frames.items():
    im.save(os.path.join(enemies_dir, f"soldier_{name}.webp"), lossless=True)
    sw = im.width // STRIPS
    sdir = os.path.join(sdir_root, f"soldier_{name}_w{sw}")
    os.makedirs(sdir, exist_ok=True)
    for k in range(STRIPS):
        im.crop((k * sw, 0, (k + 1) * sw, im.height)).save(os.path.join(sdir, f"soldier_{name}_strip{k:02d}.webp"), lossless=True)
print(f"кадрів {len(frames)}: {', '.join(frames)}")

if a.preview:
    names = list(frames)
    tw = sum(frames[n].width + 4 for n in names) + 8
    out = Image.new("RGBA", (tw, 272), (60, 56, 52, 255))
    xo = 4
    for nme in names:
        im = frames[nme]
        out.alpha_composite(im, (xo, 8 + 256 - im.height))
        xo += im.width + 4
    out.convert("RGB").save(a.preview)
    print("прев'ю:", a.preview)
