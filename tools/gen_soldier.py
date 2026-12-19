"""Малює тестові (плейсхолдер) кадри ворога-солдата 128x256 RGBA і нарізає їх на смуги для двіжка.

Запуск:
    python -I -X utf8 tools/gen_soldier.py <папка_textures_на_CDN> [--preview doc/enemy_preview.png]

Кадри: idle, walk1, walk2, aim, shoot, pain, death1, death2, death3 (death*: 256x256 на ширшому полотні того самого масштабу, решта 128x256) і corpse (128x128, ВИГЛЯД ЗГОРИ: двіжок малює його декаллю на підлозі з перспективою). Фронтальний вигляд, світло зверху-зліва, ступні на рядку 248.
Результат: <папка>/enemies/soldier/soldier_<кадр>.webp (lossless) і смуги 8x16 px у enemies/soldier/strips/soldier_<кадр>_w16/soldier_<кадр>_stripNN.webp.
Справжній арт підставляється під тими самими іменами (ТЗ: doc/enemy-art-brief.md).
"""
import argparse
import math
import os

from PIL import Image, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument("textures_dir")
ap.add_argument("--preview", default=None)
a = ap.parse_args()

S = 4
W, H = 128 * S, 256 * S
BASE = 248 * S
CX = W // 2
OLIVE = (92, 112, 62)
OLIVE_D = (64, 80, 44)
OLIVE_L = (122, 146, 84)
SKIN = (232, 186, 150)
SKIN_D = (200, 150, 118)
STEEL = (74, 78, 86)
STEEL_L = (132, 140, 152)
BELT = (84, 56, 32)
OUT = (28, 30, 22)


def new():
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def poly(d, pts, fill):
    d.polygon(pts, fill=fill, outline=OUT)
    d.line(pts + [pts[0]], fill=OUT, width=3 * S // 2)


def leg(d, x, top, bottom, dx_bottom, raise_px=0, width=70):
    xb = x + dx_bottom
    b = bottom - raise_px
    poly(d, [(x - width // 2, top), (x + width // 2, top), (xb + width // 2 - 4, b - 54), (xb - width // 2 + 4, b - 54)], OLIVE)
    poly(d, [(xb - width // 2 + 2, b - 58), (xb + width // 2 - 2, b - 58), (xb + width // 2 + 10, b), (xb - width // 2 - 10, b)], (46, 38, 30))
    d.line([(x - width // 2 + 6, top + 10), (xb - width // 2 + 10, b - 56)], fill=OLIVE_L, width=3 * S // 2)


def head(d, dy=0, dx=0, hurt=False, squint=False):
    cx, cy = CX + dx, 270 + dy
    # шия
    d.rectangle((cx - 24, cy + 40, cx + 24, cy + 70), fill=SKIN_D, outline=OUT)
    # обличчя
    face = (236, 160, 140) if hurt else SKIN
    d.ellipse((cx - 56, cy - 52, cx + 56, cy + 58), fill=face, outline=OUT, width=3 * S // 2)
    d.ellipse((cx - 56, cy - 10, cx - 16, cy + 40), fill=None)
    # шолом: купол і козирок
    d.pieslice((cx - 78, cy - 100, cx + 78, cy + 40), 180, 360, fill=OLIVE_D, outline=OUT, width=3 * S // 2)
    d.pieslice((cx - 60, cy - 92, cx + 10, cy - 20), 180, 360, fill=OLIVE)
    d.rectangle((cx - 80, cy - 34, cx + 80, cy - 16), fill=OLIVE_D, outline=OUT)
    d.line([(cx - 50, cy - 16), (cx - 52, cy + 40)], fill=BELT, width=3 * S // 2)
    d.line([(cx + 50, cy - 16), (cx + 52, cy + 40)], fill=BELT, width=3 * S // 2)
    # очі, рот
    ey = cy + 8
    d.ellipse((cx - 30, ey - 8, cx - 12, ey + 8), fill=(250, 250, 250), outline=OUT)
    d.ellipse((cx + 12, ey - 8, cx + 30, ey + 8) if not squint else (cx + 12, ey - 2, cx + 30, ey + 3), fill=(250, 250, 250), outline=OUT)
    d.ellipse((cx - 25, ey - 4, cx - 17, ey + 4), fill=OUT)
    d.ellipse((cx + 17, ey - 4, cx + 25, ey + 3), fill=OUT)
    if hurt:
        d.arc((cx - 22, cy + 28, cx + 22, cy + 52), 200, 340, fill=OUT, width=3 * S // 2)
    else:
        d.line([(cx - 16, cy + 34), (cx + 16, cy + 34)], fill=(120, 60, 50), width=3 * S // 2)


def torso(d, dx=0, dy=0):
    top, bot = 392 + dy, 668 + dy
    poly(d, [(CX - 96 + dx, top), (CX + 96 + dx, top), (CX + 74 + dx, bot), (CX - 74 + dx, bot)], OLIVE)
    d.polygon([(CX - 96 + dx, top), (CX - 30 + dx, top), (CX - 20 + dx, bot), (CX - 74 + dx, bot)], fill=OLIVE_L)
    poly(d, [(CX - 70 + dx, bot - 40), (CX + 70 + dx, bot - 40), (CX + 74 + dx, bot), (CX - 74 + dx, bot)], BELT)
    d.rectangle((CX - 14 + dx, bot - 38, CX + 14 + dx, bot - 6), fill=(214, 176, 70), outline=OUT)
    d.rectangle((CX - 52 + dx, top + 50, CX - 8 + dx, top + 110), fill=OLIVE_D, outline=OUT)
    d.rectangle((CX + 8 + dx, top + 50, CX + 52 + dx, top + 110), fill=OLIVE_D, outline=OUT)


def arm(d, p0, p1, p2, width=50):
    d.line([p0, p1], fill=OUT, width=width + 8)
    d.line([p1, p2], fill=OUT, width=width + 8)
    d.line([p0, p1], fill=OLIVE, width=width)
    d.line([p1, p2], fill=OLIVE, width=width)
    d.ellipse((p2[0] - 30, p2[1] - 30, p2[0] + 30, p2[1] + 30), fill=SKIN, outline=OUT, width=3 * S // 2)


def rifle_across(d, dx=0, dy=0):
    pts = [(CX - 120 + dx, 640 + dy), (CX - 108 + dx, 604 + dy), (CX + 112 + dx, 470 + dy), (CX + 130 + dx, 500 + dy), (CX - 100 + dx, 660 + dy)]
    poly(d, pts, STEEL)
    d.line([(CX - 108 + dx, 610 + dy), (CX + 112 + dx, 476 + dy)], fill=STEEL_L, width=3 * S // 2)
    poly(d, [(CX - 150 + dx, 676 + dy), (CX - 108 + dx, 604 + dy), (CX - 60 + dx, 632 + dy), (CX - 100 + dx, 700 + dy)], (110, 70, 40))


def rifle_front(d, flash=False):
    # зброя спрямована в глядача: ствол як круг, ложе позаду до плеча
    poly(d, [(CX + 20, 470), (CX + 110, 440), (CX + 130, 520), (CX + 36, 560)], STEEL)
    poly(d, [(CX + 20, 520), (CX + 60, 640), (CX + 20, 650), (CX - 30, 540)], (110, 70, 40))
    d.ellipse((CX + 56, 438, CX + 124, 506), fill=STEEL, outline=OUT, width=3 * S // 2)
    d.ellipse((CX + 74, 456, CX + 106, 488), fill=(14, 14, 16))
    if flash:
        cx, cy = CX + 90, 472
        pts = []
        for k in range(16):
            ang = k * math.pi / 8
            rr = 64 if k % 2 == 0 else 26
            pts.append((cx + rr * math.cos(ang), cy + rr * math.sin(ang)))
        d.polygon(pts, fill=(255, 168, 40), outline=(255, 90, 20))
        d.ellipse((cx - 22, cy - 22, cx + 22, cy + 22), fill=(255, 244, 170))


def soldier(pose):
    im, d = new()
    walk = pose in ("walk1", "walk2")
    bob = -10 if walk else 0
    # ноги
    if pose == "walk1":
        leg(d, CX - 38, 640, BASE, -24, 0)
        leg(d, CX + 38, 640, BASE, 24, 34)
    elif pose == "walk2":
        leg(d, CX - 38, 640, BASE, -24, 34)
        leg(d, CX + 38, 640, BASE, 24, 0)
    else:
        leg(d, CX - 38, 640, BASE, -8, 0)
        leg(d, CX + 38, 640, BASE, 8, 0)
    body_dy = bob + (-8 if pose == "shoot" else 0)
    torso(d, 0, body_dy)
    if pose in ("aim", "shoot"):
        arm(d, (CX - 92, 424 + body_dy), (CX - 70, 540 + body_dy), (CX - 4, 560 + body_dy))
        rifle_front(d, flash=(pose == "shoot"))
        arm(d, (CX + 92, 424 + body_dy), (CX + 118, 520 + body_dy), (CX + 52, 540 + body_dy))
        head(d, body_dy, 0, squint=True)
    elif pose == "pain":
        arm(d, (CX - 92, 424), (CX - 120, 520), (CX - 20, 500))
        arm(d, (CX + 92, 424), (CX + 130, 500), (CX + 30, 470))
        head(d, -14, -10, hurt=True)
    elif pose in ("dead", "dead_norifle"):
        arm(d, (CX - 92, 424), (CX - 150, 500), (CX - 180, 580))
        arm(d, (CX + 92, 424), (CX + 150, 500), (CX + 180, 580))
        head(d, 0, 0, hurt=True)
    else:
        rifle_across(d, 0, bob)
        arm(d, (CX - 92, 424 + bob), (CX - 110, 540 + bob), (CX - 60, 606 + bob))
        arm(d, (CX + 92, 424 + bob), (CX + 118, 500 + bob), (CX + 70, 520 + bob))
        head(d, bob)
    return im


def fin(im):
    return im.resize((128, 256), Image.LANCZOS)


def align_base(im, base_row=248):
    box = im.getchannel("A").getbbox()
    if box is None:
        return im
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste(im, (0, base_row - box[3]))
    return out


def fall(im, deg, squash=1.0):
    """Падіння: повертаємо постать у площині екрана (без зменшення, щільність пікселів як у стоячих кадрів) на ширшому полотні 256x256, основа на рядку 248."""
    r = im.rotate(deg, resample=Image.BICUBIC, expand=True)
    box = r.getchannel("A").getbbox()
    r = r.crop(box)
    r = r.resize((r.width, max(1, int(r.height * squash))), Image.LANCZOS)
    FW = 256 * S
    canvas = Image.new("RGBA", (FW, FW), (0, 0, 0, 0))
    # якщо виходить за полотно (коли поворот ~45°), урізати за шириною мінімально
    if r.width > FW:
        k = FW / r.width
        r = r.resize((FW, max(1, int(r.height * k))), Image.LANCZOS)
    canvas.paste(r, ((FW - r.width) // 2, BASE - r.height))
    return canvas


def fin_wide(im):
    return im.resize((256, 256), Image.LANCZOS)


frames = {}
for name in ("idle", "walk1", "walk2", "aim", "shoot", "pain"):
    frames[name] = fin(soldier(name))
dead = soldier("dead")
frames["death1"] = fin_wide(fall(dead, 25))
frames["death2"] = fin_wide(fall(dead, 62, 0.95))
frames["death3"] = fin_wide(fall(dead, 84, 0.8))
def corpse_top():
    """Труп згори (кадр 128x128, вигляд як на підлозі: голова ліворуч, ступні праворуч, зброя поруч). Двіжок малює його декаллю з перспективою."""
    SW = 128 * S
    im = Image.new("RGBA", (SW, SW), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cy = SW // 2
    # зброя на підлозі
    d.polygon([(130, cy + 150), (370, cy + 120), (380, cy + 140), (140, cy + 176)], fill=STEEL, outline=OUT)
    d.polygon([(100, cy + 146), (150, cy + 140), (156, cy + 184), (104, cy + 190)], fill=(110, 70, 40), outline=OUT)
    # ноги (праворуч), ботинки
    for k, off in ((-1, -34), (1, 34)):
        d.polygon([(300, cy + off - 34), (440, cy + off * 1.2 - 40), (440, cy + off * 1.2 + 40), (300, cy + off + 34)], fill=OLIVE, outline=OUT)
        d.polygon([(436, cy + off * 1.2 - 42), (486, cy + off * 1.25 - 34), (486, cy + off * 1.25 + 34), (436, cy + off * 1.2 + 42)], fill=(46, 38, 30), outline=OUT)
    # руки розкинуті
    d.line([(190, cy - 60), (150, cy - 170)], fill=OUT, width=64)
    d.line([(190, cy - 60), (150, cy - 170)], fill=OLIVE, width=52)
    d.line([(190, cy + 60), (140, cy + 150)], fill=OUT, width=64)
    d.line([(190, cy + 60), (140, cy + 150)], fill=OLIVE, width=52)
    d.ellipse((118, cy - 202, 182, cy - 142), fill=SKIN, outline=OUT, width=3 * S // 2)
    # тулуб
    d.polygon([(170, cy - 96), (320, cy - 78), (326, cy + 78), (170, cy + 96)], fill=OLIVE, outline=OUT)
    d.polygon([(170, cy - 96), (246, cy - 88), (250, cy + 88), (170, cy + 96)], fill=OLIVE_L)
    d.rectangle((300, cy - 80, 330, cy + 80), fill=BELT, outline=OUT)
    # голова з шоломом (зліва)
    d.ellipse((50, cy - 62, 190, cy + 62), fill=SKIN, outline=OUT, width=3 * S // 2)
    d.ellipse((46, cy - 76, 168, cy + 76), fill=OLIVE_D, outline=OUT, width=3 * S // 2)
    d.ellipse((60, cy - 60, 126, cy - 8), fill=OLIVE)
    return im.resize((128, 128), Image.LANCZOS)


frames["corpse"] = corpse_top()

out = os.path.join(a.textures_dir, "enemies", "soldier")
os.makedirs(out, exist_ok=True)
STRIPS = 8
for name, im in frames.items():
    im.save(os.path.join(out, f"soldier_{name}.webp"), lossless=True)
    sdir = os.path.join(out, "strips", f"soldier_{name}_w{im.width // STRIPS}")
    os.makedirs(sdir, exist_ok=True)
    for k in range(STRIPS):
        im.crop((k * (im.width // STRIPS), 0, (k + 1) * (im.width // STRIPS), im.height)).save(os.path.join(sdir, f"soldier_{name}_strip{k:02d}.webp"), lossless=True)
print("записано в", out, ":", ", ".join(frames))

if a.preview:
    total_w = sum(im.width + 6 for im in frames.values()) + 10
    sheet = Image.new("RGBA", (total_w, 256 + 16), (60, 56, 52, 255))
    xo = 8
    for name, im in frames.items():
        sheet.alpha_composite(im, (xo, 8 + (256 - im.height)))
        xo += im.width + 6
    sheet.convert("RGB").save(a.preview)
    print("прев'ю:", a.preview)
