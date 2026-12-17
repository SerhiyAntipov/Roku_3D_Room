"""Генератор високих тайлів стіни 64×128 (висота 2 комірки) із тих самих 64×64, що й у gen_textures.py.

Запуск:  python -I -X utf8 tools/gen_wall_tall.py <папка_виводу> [--quality 90]
Створює (WebP, quality 90 за стандартом проєкту):
  wall_brick_64x128.webp      цегла на всю висоту (два однакових безшовних тайли один над одним)
  wall_test_bl_64x128.webp    нижня половина тест-текстура (лівий нижній тайл), верхня цегла
  wall_test_tr_64x128.webp    верхня половина тест-текстура (правий верхній тайл), нижня цегла
Нарізання на смуги: tools/slice_textures.py (з цих файлів, --lossless).
"""
import argparse
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen_textures import wall_brick_64, wall_test_64  # noqa: E402


def stack(top: Image.Image, bottom: Image.Image) -> Image.Image:
    out = Image.new("RGB", (64, 128))
    out.paste(top, (0, 0))
    out.paste(bottom, (0, 64))
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("out_dir")
    ap.add_argument("--quality", type=int, default=90)
    a = ap.parse_args()
    os.makedirs(a.out_dir, exist_ok=True)
    brick, test = wall_brick_64(), wall_test_64()
    items = {
        "wall_brick_64x128": stack(brick, brick),
        "wall_test_bl_64x128": stack(brick, test),  # низ = тест (ряд 0), верх = цегла
        "wall_test_tr_64x128": stack(test, brick),  # верх = тест (ряд 1), низ = цегла
    }
    for name, img in items.items():
        path = os.path.join(a.out_dir, name + ".webp")
        img.save(path, "WEBP", quality=a.quality, method=6)
        print(f"{name}.webp  {img.size[0]}x{img.size[1]}  {os.path.getsize(path)} байт")


if __name__ == "__main__":
    main()
