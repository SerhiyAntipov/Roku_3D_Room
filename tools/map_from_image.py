"""Перетворює картинку карти рівня Wolfenstein 3D (чорний фон, намальовані лише стіни, старт синьою крапкою)
у JSON нашого формату карти.

Запуск:
    python -I -X utf8 tools/map_from_image.py <картинка> <вихідний.json> [--name ІМЯ]
        [--cs 8.0 --ox 0 --oy -1.4] [--cols 63 --rows 57] [--height 2]

Джерело, під яке налаштовано за замовчуванням: Steam-гайд (id 1325446230), файл «Episode 1 - Floor 1.jpg» (505×456, комірка 8 px).

Що робить:
1. Комірка сітки = cs пікселів, зсув (ox, oy). Для кожної комірки класифікується колір:
   # сіра стіна, w коричнева (дерево), b синя стіна, g / y / r кольорові позначки (зелена, жовта, червона рамка),
   . чорне (підлога або порожнеча).
2. Старт гравця = суцільна синя крапка (шукається ерозією серед чисто синіх пікселів).
3. Підлога = чорні комірки (і позначки), ДОСЯЖНІ від старту 4-зв'язним заповненням. Недосяжне чорне це масивний камінь.
   Двері на цій карті не намальовані (прогалини в лініях стін), тому проходи залишаються відкритими; позначки g/y/r
   записуються як двері з id markGreen / markYellow / markRed (значення позначок уточнюється за гайдом).
4. Навколо карти додається кільце масивного каменю (щоб підлога не торкалась краю сітки).
Вивід: JSON (легенда: # stone, w wood, b blue, G/Y/R двері-позначки, . підлога, S старт) і статистика;
застереження про досяжні клітинки на краю картинки (карта могла бути обрізана).
Обмеження: предмети, вороги, секретні двері (крім позначок) не розпізнаються.
"""
import argparse
import collections
import json

import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("image")
ap.add_argument("out")
ap.add_argument("--name", default="map")
ap.add_argument("--cs", type=float, default=8.0)
ap.add_argument("--ox", type=float, default=0.0)
ap.add_argument("--oy", type=float, default=-1.4)
ap.add_argument("--cols", type=int, default=63)
ap.add_argument("--rows", type=int, default=57)
ap.add_argument("--height", type=int, default=2)
a = ap.parse_args()

px = np.asarray(Image.open(a.image).convert("RGB")).astype(int)
H, W, _ = px.shape
R, G, B = px[:, :, 0], px[:, :, 1], px[:, :, 2]
cols, rows, cs, ox, oy = a.cols, a.rows, a.cs, a.ox, a.oy

# старт: суцільна синя пляма (ерозія 5x5 серед чисто синіх пікселів)
pure = (B > 190) & (R < 70) & (G < 70)
er = pure.copy()
for dy in range(-2, 3):
    for dx in range(-2, 3):
        er &= np.roll(np.roll(pure, dy, axis=0), dx, axis=1)
ys, xs = np.where(er)
if len(xs) == 0:
    raise SystemExit("Не знайдено синьої крапки старту")
start_px = (float(xs.mean()), float(ys.mean()))
sc = int((start_px[0] - ox) // cs)
sr = int((start_px[1] - oy) // cs)

mk_g = (G > 170) & (R < 110) & (B < 110)
mk_y = (R > 190) & (G > 190) & (B < 100)
mk_r = (R > 190) & (G < 70) & (B < 70)


def cell_slice(c: int, r: int):
    x0, x1 = int(round(ox + cs * c)), int(round(ox + cs * (c + 1)))
    y0, y1 = max(0, int(round(oy + cs * r))), min(H, int(round(oy + cs * (r + 1))))
    return slice(y0, y1), slice(x0, x1)


grid = [["."] * cols for _ in range(rows)]
for r in range(rows):
    for c in range(cols):
        sy, sx = cell_slice(c, r)
        if sy.start >= sy.stop or sx.start >= sx.stop or (c, r) == (sc, sr):
            continue
        blk = px[sy, sx].reshape(-1, 3)
        n = len(blk)
        if mk_g[sy, sx].sum() / n > 0.12:
            grid[r][c] = "G"
            continue
        if mk_y[sy, sx].sum() / n > 0.12:
            grid[r][c] = "Y"
            continue
        if mk_r[sy, sx].sum() / n > 0.12:
            grid[r][c] = "R"
            continue
        lit = blk[blk.max(axis=1) > 45]
        if len(lit) / n < 0.30:
            continue
        m = lit.mean(axis=0)
        if m[2] > m[0] + 35 and m[2] > m[1] + 35:
            grid[r][c] = "b"
        elif m[0] > m[1] + 12 and m[1] > m[2] + 8:
            grid[r][c] = "w"
        elif max(m) - min(m) < 30:
            grid[r][c] = "#"
        else:
            grid[r][c] = "#"  # невпізнане: камінь

# підлога = досяжне від старту (4-зв'язність) серед чорних клітинок і позначок
reach = [[False] * cols for _ in range(rows)]
stack = [(sc, sr)]
reach[sr][sc] = True
while stack:
    c, r = stack.pop()
    for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        cc, rr = c + dc, r + dr
        if 0 <= cc < cols and 0 <= rr < rows and not reach[rr][cc] and grid[rr][cc] in ".GYR":
            reach[rr][cc] = True
            stack.append((cc, rr))

edge_floor = 0
floor = 0
for r in range(rows):
    for c in range(cols):
        if grid[r][c] == ".":
            if reach[r][c]:
                floor += 1
                if r in (0, rows - 1) or c in (0, cols - 1):
                    edge_floor += 1
            else:
                grid[r][c] = "#"
grid[sr][sc] = "S"

pad = ["#" * (cols + 2)]
rows_out = pad + ["#" + "".join(row) + "#" for row in grid] + pad
out = {
    "name": a.name,
    "version": 1,
    "heightCells": a.height,
    "legend": {
        "#": {"wall": "stone"},
        "w": {"wall": "wood"},
        "b": {"wall": "blue"},
        "G": {"door": "markGreen"},
        "Y": {"door": "markYellow"},
        "R": {"door": "markRed"},
        ".": {"floor": True},
        "S": {"start": True, "yawDeg": 0},
    },
    "levels": [{"name": "floor1", "rows": rows_out}],
}
with open(a.out, "w", encoding="utf8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)

cnt = collections.Counter(ch for row in grid for ch in row)
print(f"сітка {cols}x{rows} (+ кільце 1 = {cols + 2}x{rows + 2}); старт: колонка {sc}, рядок {sr} (піксель {start_px[0]:.0f},{start_px[1]:.0f})")
print("комірки:", dict(cnt))
print(f"досяжної підлоги: {floor}, з них на краю картинки: {edge_floor}" + (" (УВАГА: карта могла бути обрізана)" if edge_floor else ""))
