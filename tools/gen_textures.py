"""Генератор тестових текстур (WebP, lossless) для порівняння v1 і v2.

Запуск:  python -I -X utf8 tools/gen_textures.py <папка_виводу> [<папка_png_превʼю>]
Приклад: python -I -X utf8 tools/gen_textures.py C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/textures
"""
import math
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFont


def save_webp(img: Image.Image, out_dir: str, name: str, preview_dir: str | None) -> None:
    path = os.path.join(out_dir, name + ".webp")
    img.save(path, "WEBP", lossless=True, quality=100, method=6, exact=True)
    if preview_dir:
        img.save(os.path.join(preview_dir, name + ".png"))
    print(f"{name}.webp  {img.size[0]}x{img.size[1]}  {img.mode}  {os.path.getsize(path)} bytes")


def wall_test_64() -> Image.Image:
    """Тестова стіна: порядок і дзеркальність колонок видно по кольорах країв і градієнту."""
    s = 64
    img = Image.new("RGB", (s, s), (48, 48, 48))
    d = ImageDraw.Draw(img)
    # градієнт зліва направо (чорний -> білий) у середній смузі: видно порядок колонок
    for x in range(s):
        v = round(255 * x / (s - 1))
        d.line([(x, 20), (x, 43)], fill=(v, v, v))
    # вертикальні тики кожні 8 колонок, кожна друга довша
    for i, x in enumerate(range(0, s, 8)):
        d.line([(x, 4), (x, 14 if i % 2 else 10)], fill=(255, 255, 255))
        d.line([(x, 50), (x, 59 if i % 2 else 55)], fill=(255, 255, 255))
    # діагональ
    d.line([(0, 0), (s - 1, s - 1)], fill=(255, 0, 255))
    # країв: лівий червоний, правий синій, верх зелений, низ жовтий
    d.rectangle([0, 0, 3, s - 1], fill=(220, 30, 30))
    d.rectangle([s - 4, 0, s - 1, s - 1], fill=(30, 60, 230))
    d.rectangle([4, 0, s - 5, 3], fill=(30, 200, 60))
    d.rectangle([4, s - 4, s - 5, s - 1], fill=(240, 220, 30))
    # літера L зліва (щоб помітити дзеркальність), літера R справа
    font = ImageFont.load_default()
    d.text((7, 22), "L", fill=(255, 255, 0), font=font)
    d.text((s - 14, 22), "R", fill=(0, 255, 255), font=font)
    return img


def wall_brick_64() -> Image.Image:
    """Безшовна цегла 64x64: 4 ряди по 16 пікселів, цеглина 32 px, ряди зсунуті."""
    s = 64
    rnd = random.Random(7)
    img = Image.new("RGB", (s, s), (150, 140, 130))  # розчин
    d = ImageDraw.Draw(img)
    for row in range(4):
        y0 = row * 16
        offset = 16 if row % 2 else 0
        for col in range(-1, 3):
            x0 = col * 32 + offset
            base = rnd.randint(-18, 18)
            color = (150 + base, 62 + base // 2, 48 + base // 3)
            for dx in (0, -s, s):  # малюємо з обгорткою, щоб текстура зшивалась
                d.rectangle([x0 + dx + 1, y0 + 1, x0 + dx + 30, y0 + 14], fill=color)
    # дрібний шум, детерміновано
    px = img.load()
    for y in range(s):
        for x in range(s):
            r, g, b = px[x, y]
            n = rnd.randint(-6, 6)
            px[x, y] = (max(0, min(255, r + n)), max(0, min(255, g + n)), max(0, min(255, b + n)))
    return img


def sprite_test_128() -> Image.Image:
    """Бочка з прозорим фоном; червона точка зліва вгорі та біла стрілка вгору."""
    S = 4  # суперсемплінг для гладких країв і альфи
    w = h = 128 * S
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    brown = (130, 80, 40, 255)
    dark = (60, 35, 15, 255)
    # корпус
    d.rounded_rectangle([20 * S, 14 * S, 108 * S, 114 * S], radius=18 * S, fill=brown, outline=dark, width=3 * S)
    # обручі
    for y in (34, 64, 94):
        d.line([(21 * S, y * S), (107 * S, y * S)], fill=dark, width=4 * S)
    # стрілка вгору
    d.polygon([(64 * S, 44 * S), (46 * S, 68 * S), (58 * S, 68 * S), (58 * S, 88 * S), (70 * S, 88 * S),
               (70 * S, 68 * S), (82 * S, 68 * S)], fill=(255, 255, 255, 255))
    # червона точка зліва вгорі (дзеркальність)
    d.ellipse([24 * S, 18 * S, 38 * S, 32 * S], fill=(230, 30, 30, 255))
    return img.resize((128, 128), Image.LANCZOS)


def sky_horizon(w: int = 1536, h: int = 1280) -> Image.Image:
    """Небо/земля з горизонтом по центру та орієнтирами для перевірки повороту."""
    img = Image.new("RGB", (w, h))
    px = img.load()
    mid = h // 2
    for y in range(h):
        if y < mid:
            t = y / mid
            c = (int(40 + 120 * t), int(90 + 120 * t), int(190 + 50 * t))
        else:
            t = (y - mid) / (h - mid)
            c = (int(70 - 30 * t), int(140 - 60 * t), int(60 - 30 * t))
        for x in range(w):
            px[x, y] = c
    d = ImageDraw.Draw(img)
    # горизонт
    d.line([(0, mid), (w, mid)], fill=(255, 255, 255), width=4)
    # тики по горизонту кожні 128 px
    for x in range(0, w + 1, 128):
        d.line([(x, mid - 20), (x, mid + 20)], fill=(255, 255, 255), width=3)
    # хмари
    rnd = random.Random(3)
    for _ in range(14):
        cx, cy = rnd.randint(60, w - 60), rnd.randint(40, mid - 90)
        for k in range(4):
            rx, ry = rnd.randint(40, 90), rnd.randint(18, 34)
            ox = cx + k * 35 - 50
            d.ellipse([ox - rx, cy - ry, ox + rx, cy + ry], fill=(245, 245, 250))
    # лінії на землі, що сходяться до горизонту (перспектива для орієнтації)
    for i in range(-8, 9):
        d.line([(w // 2 + i * 40, mid), (w // 2 + i * 220, h)], fill=(30, 90, 40), width=2)
    # центральне коло та перехрестя, кутові маркери
    d.ellipse([w // 2 - 60, mid - 60, w // 2 + 60, mid + 60], outline=(255, 220, 0), width=4)
    d.line([(w // 2 - 80, mid), (w // 2 + 80, mid)], fill=(255, 220, 0), width=3)
    d.line([(w // 2, mid - 80), (w // 2, mid + 80)], fill=(255, 220, 0), width=3)
    for (x, y, c) in [(0, 0, (255, 0, 0)), (w - 80, 0, (0, 0, 255)), (0, h - 80, (255, 255, 0)), (w - 80, h - 80, (0, 255, 0))]:
        d.rectangle([x, y, x + 79, y + 79], fill=c)
    return img


def main() -> None:
    out_dir = sys.argv[1]
    preview_dir = sys.argv[2] if len(sys.argv) > 2 else None
    os.makedirs(out_dir, exist_ok=True)
    if preview_dir:
        os.makedirs(preview_dir, exist_ok=True)
    save_webp(wall_test_64(), out_dir, "wall_test_64", preview_dir)
    save_webp(wall_brick_64(), out_dir, "wall_brick_64", preview_dir)
    save_webp(sprite_test_128(), out_dir, "sprite_test_128", preview_dir)
    save_webp(sky_horizon(), out_dir, "sky_horizon_1536x1280", preview_dir)


if __name__ == "__main__":
    main()
