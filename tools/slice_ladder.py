"""Нарізає текстуру стіни на ВСІ рівні поділу коридору одразу: смуги 8, 16, 32, 64 px для текстури 128 px завширшки (16, 8, 4, 2 смуги на комірку).
Цілий постер (рівень 128 px) це сама текстура, окремо нарізати не треба.

Запуск:
    python -I -X utf8 tools/slice_ladder.py <файл.webp> [--widths 8,16,32,64]
Приклад:
    python -I -X utf8 tools/slice_ladder.py C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/textures/walls/wall_brick_128x256.webp

Результат: <папка файлу>/strips/<імʼя> (walls/strips або doors/strips)_w<ширина>/<імʼя>_stripNN.webp (lossless, як у slice_textures.py).
Після додавання або зміни файлів на CDN збільшити ASSET_VERSION у v2/src/constants.ts (Roku кешує навіть невдалі відповіді за URL).
"""
import argparse
import os
import subprocess
import sys

here = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument("input")
ap.add_argument("--widths", default="8,16,32,64")
a = ap.parse_args()
name = os.path.splitext(os.path.basename(a.input))[0]
for w in (int(x) for x in a.widths.split(",")):
    out = os.path.join(os.path.dirname(os.path.abspath(a.input)), "strips", f"{name}_w{w}")
    subprocess.run([sys.executable, "-I", "-X", "utf8", os.path.join(here, "slice_textures.py"), a.input, str(w), out, "--lossless"], check=True)
