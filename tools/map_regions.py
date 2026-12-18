"""Розріз карти на простори для двіжка: кімнати, коридори, вузли-перехрестя, дверні проєми, колони.

Запуск:
    python -I -X utf8 tools/map_regions.py <карта.json> <вихід.png> [--cell 24] [--level 0]

Правила (автоматичні):
- дверні клітинки (проєми): кожна окремий простір;
- кімната: прохідна клітинка (не двері), що входить у суцільний блок 2x2 прохідних клітинок; зв'язні (4-сусідство) групи це кімнати;
- коридор: решта прохідних клітинок; перехрестя (3 і більше прохідних сусідів) окремі вузли, решта зв'язні відрізки це коридори;
- колона: суцільна група стінових клітинок (8-сусідство), усі сусіди якої це клітинки однієї кімнати (стоїть усередині кімнати, периметра не торкається).
Вивід: картинка з розфарбованими просторами й підписами, зведення в консоль.
"""
import argparse
import collections
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument("map")
ap.add_argument("out")
ap.add_argument("--cell", type=int, default=24)
ap.add_argument("--level", type=int, default=0)
a = ap.parse_args()

m = json.loads(Path(a.map).read_text(encoding="utf8"))
legend = m["legend"]
rows = m["levels"][a.level]["rows"]
H, W = len(rows), len(rows[0])


def kind(c, r):
    if not (0 <= c < W and 0 <= r < H):
        return "wall"
    e = legend.get(rows[r][c], {})
    if "wall" in e:
        return "wall"
    if "door" in e:
        return "door"
    return "floor"  # floor, start, stairs


K = [[kind(c, r) for c in range(W)] for r in range(H)]
passable = lambda c, r: 0 <= c < W and 0 <= r < H and K[r][c] != "wall"
walkfloor = lambda c, r: 0 <= c < W and 0 <= r < H and K[r][c] == "floor"
N4 = [(1, 0), (-1, 0), (0, 1), (0, -1)]
N8 = N4 + [(1, 1), (1, -1), (-1, 1), (-1, -1)]

# клітинки кімнат: входять у блок 2x2 з підлоги
room_cell = [[False] * W for _ in range(H)]
for r in range(H - 1):
    for c in range(W - 1):
        if all(walkfloor(c + dc, r + dr) for dc in (0, 1) for dr in (0, 1)):
            for dc in (0, 1):
                for dr in (0, 1):
                    room_cell[r + dr][c + dc] = True

# перехрестя: коридорні клітинки з >= 3 прохідними сусідами
def corridor_like(c, r):
    return walkfloor(c, r) and not room_cell[r][c]


hub = [[False] * W for _ in range(H)]
for r in range(H):
    for c in range(W):
        if corridor_like(c, r) and sum(1 for dc, dr in N4 if passable(c + dc, r + dr)) >= 3:
            hub[r][c] = True

space = [[None] * W for _ in range(H)]  # (тип, номер)
counts = collections.Counter()


def flood(c0, r0, ok, label):
    stack = [(c0, r0)]
    space[r0][c0] = label
    cells = [(c0, r0)]
    while stack:
        c, r = stack.pop()
        for dc, dr in N4:
            cc, rr = c + dc, r + dr
            if 0 <= cc < W and 0 <= rr < H and space[rr][cc] is None and ok(cc, rr):
                space[rr][cc] = label
                stack.append((cc, rr))
                cells.append((cc, rr))
    return cells


for r in range(H):
    for c in range(W):
        if K[r][c] == "door":
            counts["door"] += 1
            space[r][c] = ("door", counts["door"])
for r in range(H):
    for c in range(W):
        if space[r][c] is None and hub[r][c]:
            counts["hub"] += 1
            space[r][c] = ("hub", counts["hub"])
for r in range(H):
    for c in range(W):
        if space[r][c] is None and room_cell[r][c]:
            counts["room"] += 1
            flood(c, r, lambda cc, rr: room_cell[rr][cc] and space[rr][cc] is None, ("room", counts["room"]))
for r in range(H):
    for c in range(W):
        if space[r][c] is None and corridor_like(c, r) and not hub[r][c]:
            counts["corridor"] += 1
            flood(c, r, lambda cc, rr: corridor_like(cc, rr) and not hub[rr][cc] and space[rr][cc] is None, ("corridor", counts["corridor"]))

# колони: групи стін (8-сусідство), усі сусідні клітинки яких належать одній кімнаті
seen = [[False] * W for _ in range(H)]
columns = []
for r in range(H):
    for c in range(W):
        if K[r][c] != "wall" or seen[r][c]:
            continue
        comp, stack = [(c, r)], [(c, r)]
        seen[r][c] = True
        while stack:
            x, y = stack.pop()
            for dc, dr in N8:
                xx, yy = x + dc, y + dr
                if 0 <= xx < W and 0 <= yy < H and K[yy][xx] == "wall" and not seen[yy][xx]:
                    seen[yy][xx] = True
                    stack.append((xx, yy))
                    comp.append((xx, yy))
        if len(comp) > 6:
            continue  # велика група це маса стін, не колона
        s = set(comp)
        around = set()
        ok = True
        for x, y in comp:
            for dc, dr in N8:
                xx, yy = x + dc, y + dr
                if (xx, yy) in s:
                    continue
                if not (0 <= xx < W and 0 <= yy < H) or space[yy][xx] is None or space[yy][xx][0] != "room":
                    ok = False
                else:
                    around.add(space[yy][xx])
        if ok and len(around) == 1:
            columns.append((comp, next(iter(around))))

LBL = {"room": "K", "corridor": "C", "hub": "h", "door": "d"}
COL = {"room": (196, 214, 170), "corridor": (240, 214, 130), "hub": (240, 150, 110), "door": (120, 170, 235)}
cs = a.cell
margin = 30
try:
    font = ImageFont.truetype("arial.ttf", max(9, cs // 2))
    big = ImageFont.truetype("arial.ttf", 16)
except OSError:
    font = big = ImageFont.load_default()
img = Image.new("RGB", (W * cs + margin * 2, H * cs + margin * 2 + 60), (24, 24, 28))
d = ImageDraw.Draw(img)
top = margin + 20
d.text((margin, 4), f"{m['name']} / рівень {a.level}: розріз на простори", fill=(255, 255, 255), font=big)
colset = {cell for comp, _ in columns for cell in comp}
for r in range(H):
    for c in range(W):
        x0, y0 = margin + c * cs, top + r * cs
        box = (x0, y0, x0 + cs, y0 + cs)
        if (c, r) in colset:
            d.rectangle(box, fill=(180, 60, 160))
        elif K[r][c] == "wall":
            d.rectangle(box, fill=(70, 70, 78))
        else:
            sp = space[r][c]
            d.rectangle(box, fill=COL[sp[0]], outline=(120, 120, 110))
# підписи: номер у центрі кожного простору
cent = collections.defaultdict(list)
for r in range(H):
    for c in range(W):
        if space[r][c] is not None:
            cent[space[r][c]].append((c, r))
for (t, n), cells in cent.items():
    if t == "room" or (t == "corridor" and len(cells) >= 2):
        cx = sum(c for c, _ in cells) / len(cells)
        cy = sum(r for _, r in cells) / len(cells)
        d.text((margin + cx * cs + 2, top + cy * cs + cs // 4), f"{LBL[t]}{n}", fill=(20, 20, 20), font=font)
    else:
        for c, r in cells:
            d.text((margin + c * cs + 3, top + r * cs + cs // 4), f"{LBL[t]}{n}"[:3], fill=(20, 20, 20), font=font)
ly = top + H * cs + 8
for i, (name, col) in enumerate([("кімната (K)", COL["room"]), ("коридор (C)", COL["corridor"]), ("вузол-перехрестя (h)", COL["hub"]), ("проєм дверей (d)", COL["door"]), ("колона", (180, 60, 160))]):
    x = margin + i * 190
    d.rectangle((x, ly, x + 16, ly + 16), fill=col)
    d.text((x + 22, ly), name, fill=(255, 255, 255), font=font)
img.save(a.out)

print(f"кімнат {counts['room']}, коридорів {counts['corridor']}, вузлів {counts['hub']}, проємів {counts['door']}, колон {len(columns)}")
for (t, n), cells in sorted(cent.items()):
    if t in ("room", "corridor"):
        print(f"  {LBL[t]}{n}: {len(cells)} клітинок")
for comp, room in columns:
    print(f"  колона {sorted(comp)} у кімнаті K{room[1]}")
