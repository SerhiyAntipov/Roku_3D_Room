// Карта коридору: стіни як відрізки у світових координатах (x вправо, z вперед).
// Напрямок відрізка A -> B вибраний так, щоб видима сторона йшла зліва направо на екрані (інакше це задня сторона стіни).

import { CORRIDOR_HALF_WIDTH, CORRIDOR_LENGTH, DOOR_TEX_SIZES, WALL_TEX_H_PX, WALL_TEX_W_PX } from "../constants";

export type TexKind = "brick" | "testBL" | "testTR" | "door";

export interface WallDef {
    ax: number;
    az: number;
    bx: number;
    bz: number;
    cells: number; // довжина в комірках
    kind: (cell: number) => TexKind; // яка текстура в комірці
}

const HW = CORRIDOR_HALF_WIDTH;
const LEN = CORRIDOR_LENGTH;

// Лінійка: кожна 4-та комірка бічних стін тест-текстура (видно перспективу й неперервність), решта цегла
const ruler = (c: number): TexKind => (c % 4 === 0 ? "testBL" : "brick");

// Двері: по одній на кожній бічній стіні (зі зсувом по глибині) і на торцевій
const LEFT_DOOR_CELL = 5;
const RIGHT_DOOR_CELL = 9;

export const WALLS: WallDef[] = [
    { ax: -HW, az: 0, bx: -HW, bz: LEN, cells: LEN, kind: c => (c === LEFT_DOOR_CELL ? "door" : ruler(c)) }, // ліва (від камери вперед)
    { ax: HW, az: LEN, bx: HW, bz: 0, cells: LEN, kind: c => (c === RIGHT_DOOR_CELL ? "door" : ruler(c)) }, // права (від далекого кінця до близького)
    { ax: -HW, az: LEN, bx: HW, bz: LEN, cells: 2 * HW, kind: c => (c === 0 ? "door" : "testTR") }, // торцева: двері та тест
    { ax: HW, az: 0, bx: -HW, bz: 0, cells: 2 * HW, kind: () => "brick" } // вхідна (позаду камери на старті): видна, коли розвернутись
];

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
    cell: number; // глобальний індекс комірки (порядок: стіни за порядком у WALLS, комірки за номером)
    x: number; // центр дверей у світових координатах
    z: number;
    nx: number; // нормаль видимої сторони (у бік гравця)
    nz: number;
}

/** Усі двері карти: центр і нормаль видимої сторони. */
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
                doors.push({ cell: ci, x: w.ax + dx * t, z: w.az + dz * t, nx: dz / len, nz: -dx / len });
            }
        }
    }
    return doors;
}
