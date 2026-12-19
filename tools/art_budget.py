"""Бюджет текстурної пам'яті Roku для артів теми (рахує з файлів, без девайса).

Запуск:
    python -I -X utf8 tools/art_budget.py [шлях_до_textures_теми]
За замовчуванням: C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/textures.

Формула пам'яті виміряна на девайсі (r2d2_bitmaps): розмір у пам'яті = align32(ширина) * align32(висота) * 4 байти.
Наприклад: смуга 16x256 це 32x256x4 = 32768 Б (удвічі більше за «чесні» 16384), 1280x142 це 1280x160x4 = 819200 Б.
Тому вузькі смуги (8 і 16 px) марнують пам'ять: вони займають як смуги в 32 px.

Дві цифри на групу: «сирі» (ширина*висота*4) і «на девайсі» (з вирівнюванням). Рахується ПОСИЛАНИЙ набір гри: усе, що гра монтує (небо й цілі кадри ворога не вантажаться).
Звірка з девайсом (2026-12-19, гра з чистого кешу): оцінка 10,8 МБ проти виміряних 10,6 МБ (228 текстур, по 1 запису на URL), тож інструменту можна довіряти.
УВАГА при замірах на девайсі: «used» у `scripts/roku-memory-snapshot.mjs` включає кеш уже знищених екранів, який Roku витісняє сам при потребі. Реальне посилане навантаження міряти так:
запустити гру з чистого кешу (після тиску, див. doc/memory-plan.md) і брати лише URL гри.
"""
import collections
import os
import sys

from PIL import Image

ROOT = sys.argv[1] if len(sys.argv) > 1 else "C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/textures"
LIMIT = 53 * 1024 * 1024  # фактична стеля зайнятої текстурної пам'яті (замір 2026-12-19)
BUDGET = 48 * 1024 * 1024  # робочий бюджет посиланих текстур (стеля мінус запас)


def align32(v: int) -> int:
    return (v + 31) // 32 * 32


def mem(w: int, h: int) -> int:
    return align32(w) * align32(h) * 4


rows = []  # (група, підгрупа, файл, w, h); лише те, що гра реально монтує
SKIPPED = []  # (причина, файл, байт на девайсі)
for dp, _dn, fs in os.walk(ROOT):
    for f in fs:
        if not f.lower().endswith((".webp", ".png", ".jpg")):
            continue
        p = os.path.join(dp, f)
        rel = os.path.relpath(p, ROOT).replace("\\", "/")
        with Image.open(p) as im:
            w, h = im.size
        parts = rel.split("/")
        group = parts[0]
        if group == "sky":
            SKIPPED.append(("небо (SkyTest не в сцені)", rel, mem(w, h)))
            continue
        if group == "enemies" and "strips" not in parts:
            SKIPPED.append(("цілі кадри ворога (гра вантажить лише смуги)", rel, mem(w, h)))
            continue
        if group == "walls" or group == "doors":
            sub = parts[-2] if "strips" in parts else "whole"
            sub = sub.split("_")[-1] if "strips" in parts else "whole"  # w8, w16, ...
        elif group == "enemies":
            sub = parts[1] if len(parts) > 2 else ""
        elif group == "items":
            sub = "strips" if "strips" in parts else "whole"
        else:
            sub = ""
        rows.append((group, sub, rel, w, h))


def mb(b: int) -> str:
    return f"{b / 1048576:6.2f}"


print(f"Тека: {ROOT}")
print(f"Стеля пам'яті ~{LIMIT / 1048576:.0f} МБ, робочий бюджет посиланих текстур {BUDGET / 1048576:.0f} МБ\n")
print(f"{'група':12s} {'файлів':>7s} {'сирі МБ':>9s} {'на девайсі МБ':>14s} {'марнотратство':>14s}")
tot_raw = tot_dev = 0
by_group = collections.defaultdict(lambda: [0, 0, 0])
for g, s, rel, w, h in rows:
    by_group[g][0] += 1
    by_group[g][1] += w * h * 4
    by_group[g][2] += mem(w, h)
for g, (n, raw, dev) in sorted(by_group.items(), key=lambda x: -x[1][2]):
    tot_raw += raw
    tot_dev += dev
    print(f"{g:12s} {n:7d} {mb(raw):>9s} {mb(dev):>14s} {(dev / raw - 1) * 100 if raw else 0:12.0f} %")
print(f"{'РАЗОМ':12s} {len(rows):7d} {mb(tot_raw):>9s} {mb(tot_dev):>14s}\n")

# Стіни й двері: пам'ять за рівнями деталізації (смуги w8, w16, w32, w64 і ціла текстура), для всіх типів разом
print("Стіни й двері за рівнями деталізації (на девайсі, усі типи разом):")
lv = collections.defaultdict(lambda: [0, 0, 0])
for g, s, rel, w, h in rows:
    if g in ("walls", "doors"):
        lv[s][0] += 1
        lv[s][1] += w * h * 4
        lv[s][2] += mem(w, h)
total_walls = sum(v[2] for v in lv.values())
for s in sorted(lv, key=lambda k: (k == "whole", int(k[1:]) if k != "whole" else 999)):
    n, raw, dev = lv[s]
    print(f"  {s:6s} {n:4d} файлів  {mb(dev)} МБ ({dev / total_walls * 100:4.1f}% стін)  сирі {mb(raw)} МБ")
print(f"  разом {mb(total_walls)} МБ\n")

# Вороги: пам'ять одного типу, якщо змонтовані всі кадри
print("Вороги (усі кадри змонтовані):")
en = collections.defaultdict(lambda: [0, 0])
for g, s, rel, w, h in rows:
    if g == "enemies" and "strips" in rel:
        en[s or "?"][0] += 1
        en[s or "?"][1] += mem(w, h)
for k, (n, dev) in sorted(en.items(), key=lambda x: -x[1][1]):
    print(f"  {k:14s} {n:4d} смуг  {mb(dev)} МБ")
print()

if SKIPPED:
    print("Не вантажиться грою (не входить у суми вище):")
    agg = collections.defaultdict(lambda: [0, 0])
    for why, rel, b in SKIPPED:
        agg[why][0] += 1
        agg[why][1] += b
    for why, (n, b) in agg.items():
        print(f"  {why}: {n} файл(ів), {mb(b)} МБ")
    print()

# Найбільші окремі файли
print("Найбільші текстури (на девайсі):")
for g, s, rel, w, h in sorted(rows, key=lambda r: -mem(r[3], r[4]))[:8]:
    print(f"  {mb(mem(w, h))} МБ  {w}x{h}  {rel}")

# Що дасть прибирання найтоншого рівня стін
if "w8" in lv:
    print(f"\nПрибрати рівень w8 (16 смуг по 8 px): мінус {mb(lv['w8'][2])} МБ ({lv['w8'][2] / total_walls * 100:.0f}% стін)")
