// Карта коридору: стіни як відрізки у світових координатах (x вправо, z вперед).
// Напрямок відрізка A -> B вибраний так, щоб видима сторона йшла зліва направо на екрані (інакше це задня сторона стіни).

import { CORRIDOR_HALF_WIDTH, CORRIDOR_LENGTH, WALL_TEX_H_PX, WALL_TEX_PX } from "../constants";

export type TexKind = "brick" | "testBL" | "testTR";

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

export const WALLS: WallDef[] = [
    { ax: -HW, az: 0, bx: -HW, bz: LEN, cells: LEN, kind: ruler }, // ліва (від камери вперед)
    { ax: HW, az: LEN, bx: HW, bz: 0, cells: LEN, kind: ruler }, // права (від далекого кінця до близького)
    { ax: -HW, az: LEN, bx: HW, bz: LEN, cells: 2 * HW, kind: c => (c === 0 ? "testBL" : "testTR") } // торцева
];

/** Ім'я набору текстур за висотою файлу текстури (WALL_TEX_H_PX). */
export function texName(kind: TexKind): string {
    const H = WALL_TEX_H_PX;
    const square = H === WALL_TEX_PX;
    if (kind === "brick") {
        return square ? "wall_brick_64" : `wall_brick_64x${H}`;
    }
    if (kind === "testBL") {
        return square ? "wall_test_64" : `wall_test_bl_64x${H}`;
    }
    return square ? "wall_test_64" : `wall_test_tr_64x${H}`;
}
