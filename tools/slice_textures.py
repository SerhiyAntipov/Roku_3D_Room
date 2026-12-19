"""Нарізання текстури на вертикальні смуги (для тесту стін у SceneGraph, де у poster немає вирізки).

Використання:
    python -I -X utf8 tools/slice_textures.py <вхідний_файл> <ширина_смуги_px> <папка_виводу> [опції]

Опції:
    --quality N      якість WebP (за замовчуванням 90, стандарт проєкту)
    --lossless       писати без втрат (краще для тестових текстур, див. нижче)
    --prefix NAME    префікс імен смуг (за замовчуванням: імʼя вхідного файлу без розширення)

Результат у <папка_виводу>:
    <prefix>_strip00.webp, <prefix>_strip01.webp, ...   смуги зліва направо
    <prefix>_strips.json                                 опис: розмір вихідної текстури, ширина смуги, список смуг

Примітки:
- Остання смуга може бути вужчою, якщо ширина текстури не ділиться на ширину смуги.
- Для якості краще різати з lossless-оригіналу й кодувати один раз. Якщо вхідний файл уже стиснутий із
  втратами (наприклад, q90), повторне кодування q90 додає артефактів: тоді використовуйте --lossless.
- Прозорість (RGBA) зберігається.

Приклад:
    python -I -X utf8 tools/slice_textures.py C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/textures/walls/wall_brick_128x256.webp 8 \
        C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/textures/walls/strips/wall_brick_128x256_w8
"""
import argparse
import json
import os

from PIL import Image


def main() -> None:
    ap = argparse.ArgumentParser(description="Нарізає текстуру на вертикальні смуги (WebP)")
    ap.add_argument("input")
    ap.add_argument("strip_width", type=int)
    ap.add_argument("out_dir")
    ap.add_argument("--quality", type=int, default=90)
    ap.add_argument("--lossless", action="store_true")
    ap.add_argument("--prefix", default=None)
    a = ap.parse_args()

    if a.strip_width < 1:
        raise SystemExit("ширина смуги має бути >= 1")

    img = Image.open(a.input)
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA" if "A" in img.getbands() else "RGB")
    w, h = img.size
    prefix = a.prefix or os.path.splitext(os.path.basename(a.input))[0]
    os.makedirs(a.out_dir, exist_ok=True)

    strips = []
    total = 0
    for i, x in enumerate(range(0, w, a.strip_width)):
        sw = min(a.strip_width, w - x)
        name = f"{prefix}_strip{i:02d}.webp"
        path = os.path.join(a.out_dir, name)
        crop = img.crop((x, 0, x + sw, h))
        if a.lossless:
            crop.save(path, "WEBP", lossless=True, quality=100, method=6, exact=True)
        else:
            crop.save(path, "WEBP", quality=a.quality, method=6)
        size = os.path.getsize(path)
        total += size
        strips.append({"file": name, "x": x, "width": sw, "height": h, "bytes": size})

    meta = {
        "source": os.path.basename(a.input),
        "sourceWidth": w,
        "sourceHeight": h,
        "stripWidth": a.strip_width,
        "count": len(strips),
        "lossless": a.lossless,
        "quality": None if a.lossless else a.quality,
        "strips": strips,
    }
    with open(os.path.join(a.out_dir, f"{prefix}_strips.json"), "w", encoding="utf8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print(f"{prefix}: {len(strips)} смуг по {a.strip_width}px ({w}x{h}), разом {total} байт -> {a.out_dir}")


if __name__ == "__main__":
    main()
