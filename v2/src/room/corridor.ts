// Карта коридору: стіни як відрізки у світових координатах (x вправо, z вперед).
// Напрямок відрізка A -> B вибраний так, щоб видима сторона йшла зліва направо на екрані (інакше це задня сторона стіни).

import activeMap from "../map/data/bunker1.json"; // вбудована запасна карта
import { compileMap } from "../map/compile";
import { KNOWN_ENEMIES } from "../config/enemies";
import { KNOWN_ITEMS } from "../config/items";
import type { CompiledLevel, CompiledMap, MapJson } from "../map/types";
import { DOOR_TEX_SIZES, TEX_FRAME_TEST, WALL_TEX_H_PX, WALL_TEX_W_PX } from "../constants";

export type TexKind = "brick" | "testBL" | "testTR" | "door" | "stone" | "wood";

/** Допустимі id текстур у картах (легенда `wall`/`door`). */
export const KNOWN_TEXTURES: TexKind[] = ["brick", "testBL", "testTR", "door", "stone", "wood"];

export interface WallDef {
    ax: number;
    az: number;
    bx: number;
    bz: number;
    cells: number; // довжина в комірках
    kind: (cell: number) => TexKind; // яка текстура в комірці
}

// Карта береться з модуля карт (src/map): JSON → компілятор → відрізки. Основна карта вантажиться з CDN (map/load.ts),
// вбудована bunker1 лишається запасною, якщо CDN недоступний або карта некоректна.
const embedded = compileMap(activeMap as MapJson, { knownTextures: KNOWN_TEXTURES, knownItems: KNOWN_ITEMS, knownEnemies: KNOWN_ENEMIES });
for (const issue of embedded.issues) {
    console.log(`[v2] embedded map ${issue.severity}: ${issue.message}${issue.col !== undefined ? ` (col ${issue.col}, row ${issue.row})` : ""}`);
}
if (embedded.map === undefined) {
    throw new Error("Вбудована карта некоректна, див. повідомлення вище");
}
export const EMBEDDED_MAP: CompiledMap = embedded.map;

/** Дані активного поверху карти для сцени: відрізки стін, двері, старт. */
export interface MapData {
    MAP: CompiledMap;
    LEVEL: CompiledLevel;
    WALLS: WallDef[];
    START: { x: number; z: number; yawDeg: number };
    DOOR_CELLS: { col: number; row: number }[];
    /** Грань -> номер комірки дверей (-1, якщо грань не двері). */
    FACE_DOOR: number[];
    findDoors: () => DoorInfo[];
}

export interface DoorInfo {
    cell: number; // глобальний індекс грані (порядок: стіни за порядком у WALLS, комірки за номером)
    id: number; // номер комірки дверей (усі грані однієї комірки відкриваються разом)
    x: number; // центр грані дверей у світових координатах
    z: number;
    nx: number; // нормаль видимої сторони (у бік гравця)
    nz: number;
}

/** Будує дані сцени з компільованої карти (поверх за замовчуванням 0; поверхи як шари: перемикання пізніше). */
export function buildMapData(map: CompiledMap, levelIndex = 0): MapData {
    const level = map.levels[levelIndex];
    const walls: WallDef[] = level.walls.map(w => ({
        ax: w.ax,
        az: w.az,
        bx: w.bx,
        bz: w.bz,
        cells: w.cells,
        kind: c => w.kinds[c] as TexKind
    }));
    const doorCells: { col: number; row: number }[] = [];
    const faceDoor: number[] = [];
    const ids = new Map<string, number>();
    for (const w of level.walls) {
        for (let c = 0; c < w.cells; c++) {
            if (w.kinds[c] !== "door") {
                faceDoor.push(-1);
                continue;
            }
            const ref = w.cellRefs[c];
            const key = `${ref.col},${ref.row}`;
            let id = ids.get(key);
            if (id === undefined) {
                id = doorCells.length;
                ids.set(key, id);
                doorCells.push({ col: ref.col, row: ref.row });
            }
            faceDoor.push(id);
        }
    }
    const findDoors = (): DoorInfo[] => {
        const doors: DoorInfo[] = [];
        let ci = 0;
        for (const w of walls) {
            const dx = w.bx - w.ax;
            const dz = w.bz - w.az;
            const len = Math.hypot(dx, dz);
            for (let c = 0; c < w.cells; c++, ci++) {
                if (w.kind(c) === "door") {
                    const t = (c + 0.5) / w.cells;
                    doors.push({ cell: ci, id: faceDoor[ci], x: w.ax + dx * t, z: w.az + dz * t, nx: dz / len, nz: -dx / len });
                }
            }
        }
        return doors;
    };
    return { MAP: map, LEVEL: level, WALLS: walls, START: level.start ?? { x: 0, z: 0, yawDeg: 0 }, DOOR_CELLS: doorCells, FACE_DOOR: faceDoor, findDoors };
}

/** Ім'я набору текстур за висотою файлу текстури (WALL_TEX_H_PX). */
export function texName(kind: TexKind): string {
    const W = WALL_TEX_W_PX;
    const H = WALL_TEX_H_PX;
    const size = `${W}x${H}`;
    if (W === 64 && H === 64) {
        // старий формат імен для висоти кімнати 1 (дверей цього розміру немає)
        return kind === "brick" || kind === "door" ? "wall_brick_64" : "wall_test_64";
    }
    const f = TEX_FRAME_TEST ? "_frame" : ""; // тестові копії з червоною рамкою
    if (kind === "door") {
        // текстура дверей є лише для перелічених розмірів, інакше цегла
        return DOOR_TEX_SIZES.includes(size) ? `door${f}_${size}` : `wall_brick${f}_${size}`;
    }
    if (kind === "brick") {
        return `wall_brick${f}_${size}`;
    }
    if (kind === "stone" || kind === "wood") {
        return `wall_${kind}${f}_${size}`;
    }
    return kind === "testBL" ? `wall_test_bl${f}_${size}` : `wall_test_tr${f}_${size}`;
}
