"""Імпорт спрайт-листа солдата (10 кадрів ходьби, 5 колонок x 2 ряди) у кадри двіжка.

Запуск:
    python -I -X utf8 tools/import_soldier_sheet.py <лист.png, зазвичай textures/sources/enemies/...> <папка_textures_на_CDN> [--preview doc/soldier_sheet_import.png]

Що робить:
 1. Знаходить 10 постатей (зв'язні групи непрозорих пікселів), прибирає сміття на фоні (майже прозорі пікселі далі 2 px від постаті).
 2. Масштабує всі кадри однаковим коефіцієнтом до висоти 224 px у полотні 128x256, ступні кожного кадру на рядку 248, по центру x = 64.
 3. Пише walk0..walk9. Відсутні кадри виводить із самого арту (тимчасово, до арту дизайнера): idle = walk0, aim = idle,
    shoot = idle + спалах біля дула, pain = idle нахилений і підсвічений, death1..3 = idle, нахилений довкола ступень (полотно 256x256 того самого
    масштабу). corpse = лежачий кадр death3, вписаний у декаль 128x128 (з боку; справжній вигляд згори замінить дизайнер).
 4. Нарізає кожен кадр на 8 смуг (16 px для 128 px полотна, 32 px для 256 px) у enemies/soldier/strips/.
"""
import argparse
import math
import os
from collections import deque

import numpy as np
from PIL import Image, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument("sheet")
ap.add_argument("textures_dir")
ap.add_argument("--preview", default=None)
ap.add_argument("--prefix", default="walk", help="префікс імен кадрів (walk, shoot, ...)")
ap.add_argument("--skip", default="", help="індекси кадрів листа, які не імпортувати (через кому)")
ap.add_argument("--scale", type=float, default=None, help="масштаб (за замовчуванням за медіаною висот листа); для узгодження листів брати масштаб ходьби 0.809")
ap.add_argument("--names", default=None, help="імена кадрів листа по порядку через кому (- = пропустити), напр. idle,pain,death1,...; за замовчуванням <prefix><індекс>")
ap.add_argument("--rowh", type=int, default=300, help="висота ряду листа для впорядкування постатей (px)")
ap.add_argument("--count", type=int, default=10, help="очікувана кількість постатей")
ap.add_argument("--corpse-from", default=None, help="ім'я кадру, з якого зробити кадр corpse для декалі на підлозі: обрізка по тілу на полотні 256x96 (без зміни масштабу)")
ap.add_argument("--derive", action="store_true", help="вивести відсутні кадри (idle, aim, shoot, pain, death, corpse) із walk0: лише для листа ходьби")
a = ap.parse_args()

sheet = Image.open(a.sheet).convert("RGBA")
arr = np.asarray(sheet).astype(np.int32)
# темні напівпрозорі пікселі (альфа 200-249) це «марево» навколо спалаху, а не постать: тіло вважаємо суцільним при альфі >= 250 (або >= 200 для не темних)
dark = arr[:, :, :3].max(axis=2) < 50
solid = (arr[:, :, 3] >= 250) | ((arr[:, :, 3] >= 200) & ~dark)
H, W = solid.shape

# зв'язні групи
lab = np.zeros((H, W), np.int32)
boxes = []
n = 0
for y in range(H):
    for x in range(W):
        if solid[y, x] and lab[y, x] == 0:
            n += 1
            q = deque([(y, x)])
            lab[y, x] = n
            cnt = 0
            x0 = x1 = x
            y0 = y1 = y
            while q:
                cy, cx = q.popleft()
                cnt += 1
                x0, x1, y0, y1 = min(x0, cx), max(x1, cx), min(y0, cy), max(y1, cy)
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        yy, xx = cy + dy, cx + dx
                        if 0 <= yy < H and 0 <= xx < W and solid[yy, xx] and lab[yy, xx] == 0:
                            lab[yy, xx] = n
                            q.append((yy, xx))
            if cnt > 1500:
                boxes.append((n, x0, y0, x1, y1))
boxes.sort(key=lambda b: (b[2] // a.rowh, b[1]))  # ряд за рядом, зліва направо
assert len(boxes) == a.count, f"очікувалось {a.count} постатей, знайдено {len(boxes)}"

heights = [b[4] - b[2] + 1 for b in boxes]
scale = a.scale if a.scale is not None else 224.0 / float(np.median(heights))

frames = {}
for i, (label, x0, y0, x1, y1) in enumerate(boxes):
    mask = lab == label
    # зона навколо постаті 2 px: зберігаємо напівпрозорі краї, прибираємо сміття
    def grow(m, k):
        out = m.copy()
        for _ in range(k):
            out = out | np.roll(out, 1, 0) | np.roll(out, -1, 0) | np.roll(out, 1, 1) | np.roll(out, -1, 1)
        return out

    keep = grow(mask, 2)
    # яскраві пікселі спалаху (жовто-білі, достатньо видимі) зберігаємо до 14 px від постаті; темне «марево» навколо прибирається
    bright = (arr[:, :, 0] >= 200) & (arr[:, :, 1] >= 110) & (arr[:, :, 3] >= 40)
    keep = keep | (grow(mask, 14) & bright)
    crop = arr[y0 - 3 : y1 + 4, x0 - 3 : x1 + 4].copy()
    kc = keep[y0 - 3 : y1 + 4, x0 - 3 : x1 + 4]
    crop[:, :, 3] = np.where(kc, crop[:, :, 3], 0)
    im = Image.fromarray(crop.astype(np.uint8), "RGBA")
    bb = im.getchannel("A").getbbox()
    im = im.crop(bb)
    im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
    names = a.names.split(",") if a.names else None
    name = names[i] if names else f"{a.prefix}{i}"
    if str(i) in a.skip.split(",") or name == "-":
        continue
    cw = 256 if name.startswith("death") else 128  # лежачі кадри падіння на ширшому полотні того самого масштабу
    canvas = Image.new("RGBA", (cw, 256), (0, 0, 0, 0))
    canvas.alpha_composite(im, (cw // 2 - im.width // 2, 248 - im.height))
    frames[name] = canvas

idle = frames.get("walk0", next(iter(frames.values()))).copy()
if a.derive:
    frames["idle"] = idle
    frames["aim"] = idle.copy()


if a.derive:
    def barrel_tip(im):
        px = np.asarray(im).astype(int)
        al = px[:, :, 3]
        gray = (np.abs(px[:, :, 0] - px[:, :, 1]) < 14) & (np.abs(px[:, :, 1] - px[:, :, 2]) < 14) & (px[:, :, 0] < 120) & (al > 200)
        ys, xs = np.where(gray)
        # дуло: правий верхній кінець сірої зброї нижче голови (голова й шолом займають y < 76)
        sel = (xs > 80) & (ys > 76) & (ys < 150)
        if not sel.any():
            return 108, 92
        k = np.argmax(xs[sel] - ys[sel])  # найправіший і водночас найвищий
        return int(xs[sel][k]), int(ys[sel][k])


    bx, by = barrel_tip(idle)
    shoot = Image.new("RGBA", (128, 256), (0, 0, 0, 0))
    shoot.alpha_composite(idle, (-2, 3))  # віддача
    d = ImageDraw.Draw(shoot)
    fx, fy = bx + 4, by - 3
    pts = []
    for k in range(16):
        ang = k * math.pi / 8
        r = 20 if k % 2 == 0 else 8
        pts.append((fx + r * math.cos(ang), fy + r * math.sin(ang)))
    d.polygon(pts, fill=(255, 168, 40, 255), outline=(255, 96, 24, 255))
    d.ellipse((fx - 6, fy - 6, fx + 6, fy + 6), fill=(255, 244, 170, 255))
    frames["shoot"] = shoot

    pain = idle.rotate(9, resample=Image.BICUBIC, center=(64, 248), translate=(-4, 0))
    px = np.asarray(pain).astype(np.float64)
    m = px[:, :, 3] > 0
    px[:, :, :3][m] = px[:, :, :3][m] * 0.72 + np.array([255, 140, 120]) * 0.28  # легке почервоніння замість білого
    frames["pain"] = Image.fromarray(np.clip(px, 0, 255).astype(np.uint8), "RGBA")


    def fall(im, deg, squash=1.0):
        big = im.resize((128 * 4, 256 * 4), Image.LANCZOS)
        r = big.rotate(deg, resample=Image.BICUBIC, expand=True)
        box = r.getchannel("A").getbbox()
        r = r.crop(box)
        r = r.resize((r.width, max(1, int(r.height * squash))), Image.LANCZOS)
        FW = 256 * 4
        if r.width > FW:
            k = FW / r.width
            r = r.resize((FW, max(1, int(r.height * k))), Image.LANCZOS)
        canvas = Image.new("RGBA", (FW, FW), (0, 0, 0, 0))
        canvas.alpha_composite(r, ((FW - r.width) // 2, 248 * 4 - r.height))
        return canvas.resize((256, 256), Image.LANCZOS)


    frames["death1"] = fall(idle, 25)
    frames["death2"] = fall(idle, 62, 0.95)
    frames["death3"] = fall(idle, 84, 0.8)

    enemies_dir = os.path.join(a.textures_dir, "enemies", "soldier")
    # труп: лежачий кадр (death3) обрізаний і вписаний у декаль 128x128 (ширина 1.5, глибина 1.0 клітинки): товщина тіла ≈0.4 клітинки
    d3 = frames["death3"]
    bb = d3.getchannel("A").getbbox()
    body = d3.crop(bb)
    kk = 124.0 / body.width
    body = body.resize((124, max(1, round(body.height * kk))), Image.LANCZOS)
    corpse = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    corpse.alpha_composite(body, (2, 64 - body.height // 2))
    frames["corpse"] = corpse


if a.corpse_from:
    src = frames[a.corpse_from]
    body = src.crop(src.getchannel("A").getbbox())
    if body.width > 256 or body.height > 96:
        k = min(256 / body.width, 96 / body.height)
        body = body.resize((max(1, round(body.width * k)), max(1, round(body.height * k))), Image.LANCZOS)
    corpse = Image.new("RGBA", (256, 96), (0, 0, 0, 0))
    corpse.alpha_composite(body, ((256 - body.width) // 2, (96 - body.height) // 2))
    frames["corpse"] = corpse
    print(f"corpse: тіло {body.width}x{body.height} px")

enemies_dir = os.path.join(a.textures_dir, "enemies", "soldier")
STRIPS = 8
for name, im in frames.items():
    im.save(os.path.join(enemies_dir, f"soldier_{name}.webp"), lossless=True)
    sw = im.width // STRIPS
    sdir = os.path.join(enemies_dir, "strips", f"soldier_{name}_w{sw}")
    os.makedirs(sdir, exist_ok=True)
    for k in range(STRIPS):
        im.crop((k * sw, 0, (k + 1) * sw, im.height)).save(os.path.join(sdir, f"soldier_{name}_strip{k:02d}.webp"), lossless=True)
print(f"масштаб {scale:.3f}; кадрів {len(frames)}: {', '.join(frames)}")

if a.preview:
    names = list(frames)
    tw = sum(frames[n].width + 4 for n in names) + 8
    sheet_out = Image.new("RGBA", (tw, 272), (60, 56, 52, 255))
    xo = 4
    for nme in names:
        im = frames[nme]
        sheet_out.alpha_composite(im, (xo, 8 + 256 - im.height))
        xo += im.width + 4
    sheet_out.convert("RGB").save(a.preview)
    print("прев'ю:", a.preview)
