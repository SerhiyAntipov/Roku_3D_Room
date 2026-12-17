// Карта коридору: стіни як відрізки у світових координатах (x вправо, z вперед).
// Напрямок відрізка A -> B вибраний так, щоб видима сторона йшла зліва направо на екрані (інакше це задня сторона стіни).

import activeMap from "../map/data/bunker1.json"; // активна карта (corridor1.json або bunker1.json); пізніше вантажиться з CDN
import { compileMap } from "../map/compile";
import type { CompiledLevel, CompiledMap, MapJson } from "../map/types";
import { DOOR_TEX_SIZES, WALL_TEX_H_PX, WALL_TEX_W_PX } from "../constants";

export type TexKind = "brick" | "testBL" | "testTR" | "door";

/** Допустимі id текстур у картах (легенда `wall`/`door`). */
export const KNOWN_TEXTURES: TexKind[] = ["brick", "testBL", "testTR", "door"];

export interface WallDef {
    ax: number;
    az: number;
    bx: number;
    bz: number;
    cells: number; // довжина в комірках
    kind: (cell: number) => TexKind; // яка текстура в комірці
}

// Карта береться з модуля карт (src/map): JSON → компілятор → відрізки. Зараз вбудована карта corridor1.
// Далі карти завантажуватимуться з CDN (поки вбудована).
const compiled = compileMap(activeMap as MapJson, { knownTextures: KNOWN_TEXTURES });
for (const issue of compiled.issues) {
    console.log(`[v2] map ${issue.severity}: ${issue.message}${issue.col !== undefined ? ` (col ${issue.col}, row ${issue.row})` : ""}`);
}
if (compiled.map === undefined) {
    throw new Error("Карта некоректна, див. повідомлення вище");
}

export const MAP: CompiledMap = compiled.map;
export const LEVEL: CompiledLevel = MAP.levels[0]; // активний поверх (поверхи як шари: перемикання пізніше)

export const WALLS: WallDef[] = LEVEL.walls.map(w => ({
    ax: w.ax,
    az: w.az,
    bx: w.bx,
    bz: w.bz,
    cells: w.cells,
    kind: c => w.kinds[c] as TexKind
}));

/** Старт гравця й межі прохідної області (для колізій) з карти. */
export const START = LEVEL.start ?? { x: 0, z: 0, yawDeg: 0 };
export const BOUNDS = LEVEL.bounds;

/** Ім'я набору текстур за висотою файлу текстури (WALL_TEX_H_PX). */
export function texName(kind: TexKind): string {
    const W = WALL_TEX_W_PX;
    const H = WALL_TEX_H_PX;
    const size = `${W}x${H}`;
    if (W === 64 && H === 64) {
        // старий формат імен для висоти кімнати 1 (дверей цього розміру немає)
        return kind === "brick" || kind === "door" ? "wall_brick_64" : "wall_test_64";
    }
    if (kind === "door") {
        // текстура дверей є лише для перелічених розмірів, інакше цегла
        return DOOR_TEX_SIZES.includes(size) ? `door_${size}` : `wall_brick_${size}`;
    }
    if (kind === "brick") {
        return `wall_brick_${size}`;
    }
    return kind === "testBL" ? `wall_test_bl_${size}` : `wall_test_tr_${size}`;
}

export interface DoorInfo {
    cell: number; // глобальний індекс грані (порядок: стіни за порядком у WALLS, комірки за номером)
    id: number; // номер комірки дверей (усі грані однієї комірки відкриваються разом)
    x: number; // центр грані дверей у світових координатах
    z: number;
    nx: number; // нормаль видимої сторони (у бік гравця)
    nz: number;
}

/** Комірки дверей карти (col, row) і відображення грань -> номер комірки дверей (-1, якщо грань не двері). */
export const DOOR_CELLS: { col: number; row: number }[] = [];
export const FACE_DOOR: number[] = [];
{
    const ids = new Map<string, number>();
    for (const w of LEVEL.walls) {
        for (let c = 0; c < w.cells; c++) {
            if (w.kinds[c] !== "door") {
                FACE_DOOR.push(-1);
                continue;
            }
            const ref = w.cellRefs[c];
            const key = `${ref.col},${ref.row}`;
            let id = ids.get(key);
            if (id === undefined) {
                id = DOOR_CELLS.length;
                ids.set(key, id);
                DOOR_CELLS.push({ col: ref.col, row: ref.row });
            }
            FACE_DOOR.push(id);
        }
    }
}

/** Усі грані дверей карти: центр і нормаль видимої сторони. */
export function findDoors(): DoorInfo[] {
    const doors: DoorInfo[] = [];
    let ci = 0;
    for (const w of WALLS) {
        const dx = w.bx - w.ax;
        const dz = w.bz - w.az;
        const len = Math.hypot(dx, dz);
        for (let c = 0; c < w.cells; c++, ci++) {
            if (w.kind(c) === "door") {
                const t = (c + 0.5) / w.cells;
                doors.push({ cell: ci, id: FACE_DOOR[ci], x: w.ax + dx * t, z: w.az + dz * t, nx: dz / len, nz: -dx / len });
            }
        }
    }
    return doors;
}
