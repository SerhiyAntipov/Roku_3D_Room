"""УВАГА: скрипт ПЕРЕЗАПИСУЄ арт призів тестовими плейсхолдерами. Після того як дизайнер здав справжній арт, не запускати (тінь для підлоги окремо: tools/gen_shadow.py).

Малює тестові (плейсхолдер) спрайти призів 128x128 RGBA: монета, ящик патронів, аптечка, кристал, і м'яку тінь для підлоги.

Запуск:
    python -I -X utf8 tools/gen_items.py <папка_textures_на_CDN> [--preview doc/items_preview.png]

Спрайти намальовані з видом зверху-збоку (~30 градусів), щоб було видно верхню й бічні грані (псевдооб'єм); малюються у 4x і зменшуються
(згладжування). Результат: <папка>/items/<імя>_128.webp (lossless), смуги 4x32 px у items/strips/<імя>_128_w32/<імя>_128_stripNN.webp і shadow_128x64.webp. Заміняються справжнім артом із тими самими іменами.
"""
import argparse
import math
import os

from PIL import Image, ImageDraw, ImageFilter

ap = argparse.ArgumentParser()
ap.add_argument("textures_dir")
ap.add_argument("--preview", default=None)
a = ap.parse_args()

S = 4  # коефіцієнт згладжування
N = 128 * S


def canvas():
    im = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def shade(c, k):
    return tuple(max(0, min(255, int(v * k))) for v in c[:3]) + (255,)


BASE_Y = 120  # основа предмета (нижня точка) на цьому рядку з 128: так само має бути в справжньому арті


def finish(im):
    im = im.resize((128, 128), Image.LANCZOS)
    box = im.getchannel("A").getbbox()
    if box is not None:
        # зсуваємо вертикально, щоб нижня точка опинилась на BASE_Y
        out = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        out.paste(im, (0, BASE_Y - box[3]))
        im = out
    return im


def ellipse(d, cx, cy, rx, ry, fill, outline=None, width=0):
    d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=fill, outline=outline, width=width)


def coin():
    im, d = canvas()
    cx, cy = N // 2, int(N * 0.52)
    rx, ry = int(N * 0.40), int(N * 0.20)
    th = int(N * 0.075)
    gold = (232, 188, 52)
    # бічна стінка (товщина): нижній еліпс і прямокутник між краями
    ellipse(d, cx, cy + th, rx, ry, shade(gold, 0.55))
    d.rectangle((cx - rx, cy, cx + rx, cy + th), fill=shade(gold, 0.55))
    ellipse(d, cx, cy + th, rx, ry, shade(gold, 0.55))
    # ребро: світліша смуга зліва
    d.rectangle((cx - rx, cy, cx - rx + int(rx * 0.35), cy + th), fill=shade(gold, 0.75))
    # верхня грань: концентричні еліпси для градієнта
    steps = 18
    for i in range(steps):
        t = i / (steps - 1)
        ellipse(d, cx, cy, int(rx * (1 - t * 0.9)), int(ry * (1 - t * 0.9)), shade(gold, 0.80 + 0.35 * t))
    ellipse(d, cx, cy, rx, ry, None, shade(gold, 0.60), 3 * S // 2)
    ellipse(d, cx, cy, int(rx * 0.78), int(ry * 0.78), None, shade(gold, 0.68), 2 * S // 2)
    # емблема: зірка, стиснута по вертикалі
    pts = []
    for k in range(10):
        ang = math.pi / 2 + k * math.pi / 5
        rr = (0.5 if k % 2 == 0 else 0.22) * rx * 0.9
        pts.append((cx + rr * math.cos(ang), cy - rr * math.sin(ang) * (ry / rx)))
    d.polygon(pts, fill=shade(gold, 0.62))
    pts2 = [(x - 2 * S, y - 1.5 * S) for x, y in pts]
    d.polygon(pts2, fill=shade(gold, 1.12))
    # блік
    ellipse(d, cx - int(rx * 0.45), cy - int(ry * 0.45), int(rx * 0.16), int(ry * 0.10), (255, 248, 200, 230))
    return finish(im)


def box(front, top, side, label, cross=False, bullets=False):
    im, d = canvas()
    x0, x1 = int(N * 0.18), int(N * 0.66)
    yt, yb = int(N * 0.42), int(N * 0.80)
    dx, dy = int(N * 0.16), int(N * 0.14)
    # права грань
    d.polygon([(x1, yt), (x1 + dx, yt - dy), (x1 + dx, yb - dy), (x1, yb)], fill=side)
    # верхня грань
    d.polygon([(x0, yt), (x0 + dx, yt - dy), (x1 + dx, yt - dy), (x1, yt)], fill=top)
    # фронтальна грань
    d.rectangle((x0, yt, x1, yb), fill=front)
    # ребра
    edge = shade(front, 0.55)
    d.line([(x0, yt), (x1, yt), (x1 + dx, yt - dy)], fill=edge, width=2 * S // 2)
    d.line([(x1, yt), (x1, yb)], fill=edge, width=2 * S // 2)
    d.line([(x0, yt), (x0, yb)], fill=edge, width=2 * S // 2)
    d.line([(x0, yb), (x1, yb)], fill=shade(front, 0.45), width=2 * S // 2)
    if bullets:
        # ремінь і табличка
        d.rectangle((x0, yt + int((yb - yt) * 0.18), x1, yt + int((yb - yt) * 0.30)), fill=shade(front, 0.70))
        d.rectangle((x0 + 10 * S, yt + int((yb - yt) * 0.45), x1 - 10 * S, yt + int((yb - yt) * 0.82)), fill=label)
        lx0 = x0 + 10 * S  # внутрішня ліва межа таблички
        lw = (x1 - x0) - 20 * S
        bw = int(lw * 0.17)
        gap = int((lw - 4 * bw) / 5)
        for i in range(4):
            bx = lx0 + gap + i * (bw + gap)
            top_y = yt + int((yb - yt) * 0.52)
            bot_y = yt + int((yb - yt) * 0.76)
            d.rectangle((bx, top_y, bx + bw, bot_y), fill=(222, 176, 70, 255))
            d.polygon([(bx, top_y), (bx + bw, top_y), (bx + bw // 2, top_y - int(bw * 0.7))], fill=(150, 98, 50, 255))
    if cross:
        cxm = (x0 + x1) // 2
        cym = (yt + yb) // 2 + 5 * S
        arm, wid = int(N * 0.12), int(N * 0.045)
        red = (205, 34, 40, 255)
        d.rectangle((cxm - wid, cym - arm, cxm + wid, cym + arm), fill=red)
        d.rectangle((cxm - arm, cym - wid, cxm + arm, cym + wid), fill=red)
        # хрест на кришці, стиснутий по вертикалі
        tx = (x0 + dx // 2 + x1 + dx // 2) // 2
        ty = yt - dy // 2
        d.polygon([(tx - 5 * S, ty - 2 * S), (tx + 5 * S, ty - 2 * S), (tx + 5 * S, ty + 2 * S), (tx - 5 * S, ty + 2 * S)], fill=red)
        d.polygon([(tx - 2 * S, ty - 6 * S), (tx + 2 * S, ty - 6 * S), (tx + 2 * S, ty + 6 * S), (tx - 2 * S, ty + 6 * S)], fill=red)
        d.rectangle((x0 + 4 * S, yt + 4 * S, x0 + 8 * S, yb - 4 * S), fill=shade(front, 0.92))
    # блік на верхній кромці
    d.line([(x0 + 4 * S, yt + 3 * S), (x1 - 4 * S, yt + 3 * S)], fill=shade(top, 1.18), width=2 * S // 2)
    return finish(im)


def gem():
    im, d = canvas()
    cx = N // 2
    top, mid, bot = int(N * 0.26), int(N * 0.46), int(N * 0.84)
    wt, wm = int(N * 0.20), int(N * 0.38)
    blue = (60, 140, 230)
    # павільйон (низ): три грані
    d.polygon([(cx - wm, mid), (cx + wm, mid), (cx, bot)], fill=shade(blue, 0.55))
    d.polygon([(cx - wm, mid), (cx - wt // 2, mid), (cx, bot)], fill=shade(blue, 0.78))
    d.polygon([(cx + wt // 2, mid), (cx + wm, mid), (cx, bot)], fill=shade(blue, 0.50))
    d.polygon([(cx - wt // 2, mid), (cx + wt // 2, mid), (cx, bot)], fill=shade(blue, 0.66))
    # корона (верх)
    d.polygon([(cx - wt, top), (cx + wt, top), (cx + wm, mid), (cx - wm, mid)], fill=shade(blue, 1.05))
    d.polygon([(cx - wt, top), (cx - wt // 3, top), (cx - wt // 2, mid), (cx - wm, mid)], fill=shade(blue, 1.30))
    d.polygon([(cx + wt // 3, top), (cx + wt, top), (cx + wm, mid), (cx + wt // 2, mid)], fill=shade(blue, 0.82))
    d.polygon([(cx - wt, top), (cx + wt, top), (cx + wt // 3, top + 18 * S), (cx - wt // 3, top + 18 * S)], fill=shade(blue, 1.45))
    d.line([(cx - wt, top), (cx + wt, top), (cx + wm, mid), (cx, bot), (cx - wm, mid), (cx - wt, top)], fill=shade(blue, 0.40), width=2 * S // 2 + 1)
    d.line([(cx - wm, mid), (cx + wm, mid)], fill=shade(blue, 0.45), width=2 * S // 2)
    ellipse(d, cx - int(wt * 0.7), top + int((mid - top) * 0.35), 5 * S, 3 * S, (255, 255, 255, 235))
    return finish(im)


def shadow():
    w, h = 128, 64
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    for y in range(h):
        for x in range(w):
            u = (x + 0.5 - w / 2) / (w / 2)
            v = (y + 0.5 - h / 2) / (h / 2)
            r = math.hypot(u, v)
            al = max(0.0, 1.0 - r)
            px[x, y] = (0, 0, 0, int(190 * al ** 1.3))
    return im


out = os.path.join(a.textures_dir, "items")
os.makedirs(out, exist_ok=True)
sprites = {
    "coin": coin(),
    "ammo": box((82, 104, 58, 255), (116, 140, 82, 255), (56, 72, 40, 255), (232, 205, 120, 255), bullets=True),
    "medkit": box((232, 232, 232, 255), (250, 250, 250, 255), (178, 178, 182, 255), (232, 232, 232, 255), cross=True),
    "gem": gem(),
}
STRIPS = 4  # смуг на спрайт (для обрізання по межі ближньої грані без стискання текстури)
for name, im in sprites.items():
    im.save(os.path.join(out, f"{name}_128.webp"), lossless=True)
    sdir = os.path.join(out, "strips", f"{name}_128_w{128 // STRIPS}")
    os.makedirs(sdir, exist_ok=True)
    for k in range(STRIPS):
        im.crop((k * (128 // STRIPS), 0, (k + 1) * (128 // STRIPS), 128)).save(os.path.join(sdir, f"{name}_128_strip{k:02d}.webp"), lossless=True)
shadow().save(os.path.join(out, "shadow_128x64.webp"), lossless=True)
print("записано в", out, ":", ", ".join(f"{n}_128.webp" for n in sprites), ", shadow_128x64.webp")

if a.preview:
    sheet = Image.new("RGBA", (128 * 4 * 2 + 40, 128 * 2 + 40), (70, 66, 60, 255))
    # зліва ряд у натуральному розмірі, нижче ×2
    for i, (n, im) in enumerate(sprites.items()):
        sheet.alpha_composite(im, (20 + i * 150, 12))
        big = im.resize((256, 256), Image.LANCZOS)
        sheet.alpha_composite(big, (20 + i * 150 if i == 0 else 20 + i * 150, 12)) if False else None
    row2 = Image.new("RGBA", (128 * 2 * 4 + 40, 280), (70, 66, 60, 255))
    for i, (n, im) in enumerate(sprites.items()):
        sh = shadow().resize((int(128 * 1.4), int(64 * 1.4)), Image.LANCZOS)
        row2.alpha_composite(sh, (10 + i * 264 + 55, 180))
        row2.alpha_composite(im.resize((200, 200), Image.LANCZOS), (10 + i * 264 + 30, 20))
    final = Image.new("RGBA", (row2.width, 150 + row2.height), (70, 66, 60, 255))
    for i, (n, im) in enumerate(sprites.items()):
        final.alpha_composite(im, (20 + i * 264 + 60, 10))
    final.alpha_composite(row2, (0, 150))
    final.convert("RGB").save(a.preview)
    print("прев'ю:", a.preview)
