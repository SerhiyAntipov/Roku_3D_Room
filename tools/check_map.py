"""Перевіряє, що для карти на CDN є всі файли текстур, потрібні рендеру.

Запуск:
    python -I -X utf8 tools/check_map.py <карта.json> [--cdn C:/xampp/htdocs/cdn/v_1_0_1_3D_Room]

Для кожної текстури карти (wall/door у легенді) перевіряє цілу текстуру й набори смуг за LEVEL_STRIPS і розмірами
з v2/src/constants.ts (WALL_TEX_W_PX x WALL_TEX_H_PX, DOOR_TEX_SIZES): textures/<імя>.webp і
textures/strips/<імя>_w<ширина>/<імя>_strip<NN>.webp. Код виходу 1, якщо чогось бракує.
"""
import argparse
import json
import re
import sys
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument("map")
ap.add_argument("--cdn", default="C:/xampp/htdocs/cdn/v_1_0_1_3D_Room")
a = ap.parse_args()

consts = Path(__file__).resolve().parent.parent / "v2" / "src" / "constants.ts"
src = consts.read_text(encoding="utf8")


def num(name: str) -> int:
    return int(re.search(rf"export const {name}\s*(?::\s*number)?\s*=\s*(\d+)", src).group(1))


W, H = num("WALL_TEX_W_PX"), num("WALL_TEX_H_PX")
strips = [int(x) for x in re.search(r"LEVEL_STRIPS[^=]*=\s*\[([^\]]*)\]", src).group(1).split(",")]
door_sizes = re.findall(r'"(\d+x\d+)"', re.search(r"DOOR_TEX_SIZES[^=]*=\s*\[([^\]]*)\]", src).group(1))
size = f"{W}x{H}"
frame = "_frame" if re.search(r"TEX_FRAME_TEST\s*=\s*true", src) else ""  # тестові копії з червоною рамкою

m = json.loads(Path(a.map).read_text(encoding="utf8"))
used = set()
for ent in m["legend"].values():
    if "wall" in ent:
        used.add(ent["wall"])
    if "door" in ent:
        used.add(ent["door"])


def tex_name(kind: str) -> str:
    if kind == "door":
        return f"door{frame}_{size}" if size in door_sizes else f"wall_brick{frame}_{size}"
    if kind == "brick":
        return f"wall_brick{frame}_{size}"
    if kind in ("stone", "wood"):
        return f"wall_{kind}{frame}_{size}"
    return f"wall_test_bl{frame}_{size}" if kind == "testBL" else f"wall_test_tr{frame}_{size}"


KNOWN = {"brick", "testBL", "testTR", "door", "stone", "wood"}  # як KNOWN_TEXTURES у v2/src/room/corridor.ts
cdn = Path(a.cdn)
missing = [f"невідомий id текстури: {k}" for k in sorted(used - KNOWN)]
used = used & KNOWN
total = 0
for kind in sorted(used):
    name = tex_name(kind)
    for n in strips:
        if n == 1:
            files = [cdn / "textures" / f"{name}.webp"]
        else:
            d = cdn / "textures" / "strips" / f"{name}_w{W // n}"
            files = [d / f"{name}_strip{k:02d}.webp" for k in range(n)]
        for f in files:
            total += 1
            if not f.exists():
                missing.append(str(f))
print(f"карта {m['name']}: текстури {sorted(used)} -> набори {sorted(tex_name(k) for k in used)} ({size}), перевірено файлів: {total}")
if missing:
    print(f"БРАКУЄ {len(missing)} файлів:")
    for f in missing[:20]:
        print("  ", f)
    sys.exit(1)
print("OK: усі файли на місці")
