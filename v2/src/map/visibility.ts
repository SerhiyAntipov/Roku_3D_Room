// Видимість граней стін через промені по сітці (DDA). Чистий TypeScript, без залежності від SDK.
// Із позиції камери пускається набір променів по ширині екрана; кожен іде сіткою до першої суцільної комірки
// (стіна або зачинені двері) і позначає видиму грань. Усе, що за стіною, у відповідь не потрапляє, тож
// кількість граней для малювання залежить від того, що видно, а не від розміру карти.

import type { CompiledLevel } from "./types";
import { isClosedDoor, isSolidCell } from "./collision";
import type { DoorEdge } from "./types";

// Вектор (x, z) назовні від комірки через межу, на якій стоїть площина дверей
const EDGE_X: Record<DoorEdge, number> = { N: 0, S: 0, E: 1, W: -1 };
const EDGE_Z: Record<DoorEdge, number> = { N: 1, S: -1, E: 0, W: 0 };

/** Глобальні індекси граней: стіни за порядком у level.walls, комірки від A до B (як у рендері). */
export interface FaceIndex {
    count: number;
    /** (col, row, нормаль) -> індекс грані; ключ будується через faceKey. */
    byKey: Map<number, number>;
}

const faceKey = (col: number, row: number, nx: number, nz: number): number => ((col * 4096 + row) * 3 + (nx + 1)) * 3 + (nz + 1);

export function buildFaceIndex(level: CompiledLevel): FaceIndex {
    const byKey = new Map<number, number>();
    let i = 0;
    for (const w of level.walls) {
        for (let c = 0; c < w.cells; c++, i++) {
            const ref = w.cellRefs[c];
            byKey.set(faceKey(ref.col, ref.row, Math.round(w.nx), Math.round(w.nz)), i);
        }
    }
    return { count: i, byKey };
}

export interface CastOptions {
    /** Кількість променів по ширині екрана. */
    rays: number;
    /** tan половини горизонтального кута огляду (для екрана 1280 і FOV 700: 640 / 700). */
    halfTan: number;
    /** Найбільша відстань променя, комірки. */
    maxDist: number;
    isDoorOpen?: (col: number, row: number) => boolean;
}

/** Список позначених граней (без повторів): `items[0..count)`; ємність = кількість граней. */
export interface FaceList {
    items: Int32Array;
    count: number;
}

/**
 * Позначає видимі грані: повертає `out` (довжина = кількість граней), де 1 = на промені.
 * `out` можна передати для повторного використання між кадрами; він очищається.
 */
export function castVisibleFaces(
    level: CompiledLevel,
    origin: { x: number; z: number },
    faces: FaceIndex,
    camX: number,
    camZ: number,
    yaw: number,
    opts: CastOptions,
    out?: Uint8Array,
    list?: FaceList
): Uint8Array {
    const res = out ?? new Uint8Array(faces.count);
    res.fill(0);
    if (list !== undefined) {
        list.count = 0;
    }
    const mark = (i: number): void => {
        if (res[i] === 0) {
            res[i] = 1;
            if (list !== undefined) {
                list.items[list.count++] = i;
            }
        }
    };
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const px = camX - origin.x; // у координатах сітки: x вправо, z вгору (рядок = rows - 1 - floor(z))
    const pz = camZ - origin.z;
    const startCol = Math.floor(px);
    const startZi = Math.floor(pz);
    // попередній промінь: куди влучив (для заповнення прогалин між променями вздовж однієї стіни)
    let pCol = -1e9;
    let pRow = -1e9;
    let pNx = 9;
    let pNz = 9;
    // чи стоїть площина зачинених дверей між двома сусідніми прохідними комірками (a -> b)
    const planeBetween = (ac: number, ar: number, bc: number, br: number): boolean => {
        const vx = bc - ac; // напрямок від a до b у світових (x, z): рядок росте на південь
        const vz = ar - br;
        if (isClosedDoor(level, ac, ar, opts.isDoorOpen)) {
            const e = (level.cells[ar][ac] as { edge: DoorEdge }).edge;
            if (EDGE_X[e] === vx && EDGE_Z[e] === vz) {
                return true;
            }
        }
        if (isClosedDoor(level, bc, br, opts.isDoorOpen)) {
            const e = (level.cells[br][bc] as { edge: DoorEdge }).edge;
            if (EDGE_X[e] === -vx && EDGE_Z[e] === -vz) {
                return true;
            }
        }
        return false;
    };
    // позначає грань комірки (c, r) з нормаллю (fnx, fnz), якщо комірка суцільна й камера з боку нормалі
    const tryMark = (c: number, r: number, fnx: number, fnz: number): void => {
        const zc = level.rows - 1 - r; // нижня межа комірки по z у координатах сітки
        const cameraSide = fnz !== 0 ? (fnz > 0 ? pz >= zc + 1 : pz <= zc) : fnx > 0 ? px >= c + 1 : px <= c;
        if (cameraSide && isSolidCell(level, c, r)) {
            const f = faces.byKey.get(faceKey(c, r, fnx, fnz));
            if (f !== undefined) {
                mark(f);
            }
        }
    };
    // влучання променя в грань (c, r) з нормаллю (hnx, hnz): позначає її, сусідів по лінії й бічні стіни,
    // заповнює прогалину між сусідніми променями на одній лінії стіни
    const hit = (c: number, r: number, hnx: number, hnz: number, door: boolean): void => {
        const idx = faces.byKey.get(faceKey(c, r, hnx, hnz));
        if (idx === undefined) {
            pNx = 9;
            return;
        }
        mark(idx);
        // бічні стінки проєму позначаємо лише коли гравець по той бік площини, де ніша (нормаль влучення = всередину проєму);
        // ззовні (врівень зі стіною) ніша за площиною, її стінки не видно
        let niche = false;
        if (door) {
            const e = (level.cells[r][c] as { edge: DoorEdge }).edge;
            niche = hnx === -EDGE_X[e] && hnz === -EDGE_Z[e];
        }
        // сусіди по лінії стіни (±1) і бічні стіни в кутах біля цієї грані теж позначаємо, якщо камера з видимого боку:
        // на відстані промені можуть не влучити в крайню грань (кут між стіною й торцем)
        // прохідна комірка перед гранню; сусід по лінії не позначається, якщо між їхніми комірками площина зачинених дверей
        // (інакше з'являється грань за дверима, якої не видно)
        const fc = hnz !== 0 ? c : c + hnx;
        const fr = hnz !== 0 ? r - hnz : r;
        if (hnz !== 0) {
            if (!planeBetween(fc, fr, fc - 1, fr)) {
                tryMark(c - 1, r, hnx, hnz);
            }
            if (!planeBetween(fc, fr, fc + 1, fr)) {
                tryMark(c + 1, r, hnx, hnz);
            }
            if (door) {
                if (niche) {
                    tryMark(c - 1, r, 1, 0); // бічні стінки проєму
                    tryMark(c + 1, r, -1, 0);
                }
            } else {
                tryMark(c - 1, r - hnz, 1, 0);
                tryMark(c + 1, r - hnz, -1, 0);
            }
        } else {
            if (!planeBetween(fc, fr, fc, fr - 1)) {
                tryMark(c, r - 1, hnx, hnz);
            }
            if (!planeBetween(fc, fr, fc, fr + 1)) {
                tryMark(c, r + 1, hnx, hnz);
            }
            if (door) {
                if (niche) {
                    tryMark(c, r - 1, 0, -1);
                    tryMark(c, r + 1, 0, 1);
                }
            } else {
                tryMark(c + hnx, r - 1, 0, -1);
                tryMark(c + hnx, r + 1, 0, 1);
            }
        }
        // на відстані грань менша за крок між променями: якщо сусідні промені влучили в одну лінію стіни
        // з однаковою нормаллю, усі грані між ними теж видимі
        if (hnx === pNx && hnz === pNz) {
            if (hnz !== 0 && r === pRow && Math.abs(c - pCol) > 1) {
                fillBetween(c, pCol, cc => faces.byKey.get(faceKey(cc, r, hnx, hnz)), mark);
            } else if (hnx !== 0 && c === pCol && Math.abs(r - pRow) > 1) {
                fillBetween(r, pRow, rr => faces.byKey.get(faceKey(c, rr, hnx, hnz)), mark);
            }
        }
        pCol = c;
        pRow = r;
        pNx = hnx;
        pNz = hnz;
    };
    const startRow = level.rows - 1 - startZi;
    for (let i = 0; i < opts.rays; i++) {
        const s = ((i + 0.5) / opts.rays) * 2 - 1; // -1..1 по екрану
        const dx = fx + rx * s * opts.halfTan;
        const dz = fz + rz * s * opts.halfTan;
        const stepX = dx > 0 ? 1 : -1;
        const stepZ = dz > 0 ? 1 : -1;
        const tDeltaX = dx === 0 ? Infinity : Math.abs(1 / dx);
        const tDeltaZ = dz === 0 ? Infinity : Math.abs(1 / dz);
        let tMaxX = dx === 0 ? Infinity : ((dx > 0 ? startCol + 1 - px : px - startCol) * tDeltaX);
        let tMaxZ = dz === 0 ? Infinity : ((dz > 0 ? startZi + 1 - pz : pz - startZi) * tDeltaZ);
        let col = startCol;
        let zi = startZi;
        let pc = startCol; // попередня комірка променя
        let pr = startRow;
        const dirLen = Math.hypot(dx, dz);
        for (;;) {
            let t: number;
            let nx = 0;
            let nz = 0;
            if (tMaxX < tMaxZ) {
                t = tMaxX;
                col += stepX;
                tMaxX += tDeltaX;
                nx = -stepX;
            } else {
                t = tMaxZ;
                zi += stepZ;
                tMaxZ += tDeltaZ;
                nz = -stepZ;
            }
            if (t * dirLen > opts.maxDist) {
                break;
            }
            const row = level.rows - 1 - zi;
            // зачинені двері: площина на межі комірки, промінь перетинає її, виходячи з комірки дверей або входячи в неї
            const mx = -nx; // напрямок руху променя через межу
            const mz = -nz;
            if (isClosedDoor(level, pc, pr, opts.isDoorOpen)) {
                const e = (level.cells[pr][pc] as { edge: DoorEdge }).edge;
                if (EDGE_X[e] === mx && EDGE_Z[e] === mz) {
                    hit(pc, pr, nx, nz, true); // дивимось зсередини проєму: нормаль проти руху
                    break;
                }
            }
            if (isClosedDoor(level, col, row, opts.isDoorOpen)) {
                const e = (level.cells[row][col] as { edge: DoorEdge }).edge;
                if (EDGE_X[e] === -mx && EDGE_Z[e] === -mz) {
                    hit(col, row, nx, nz, true); // ззовні: входимо через межу дверей
                    break;
                }
            }
            if (isSolidCell(level, col, row)) {
                hit(col, row, nx, nz, false);
                break;
            }
            pc = col;
            pr = row;
        }
    }
    return res;
}

/** Позначає грані між a і b (виключно), якщо вони всі існують; інакше нічого. */
function fillBetween(a: number, b: number, get: (i: number) => number | undefined, mark: (face: number) => void): void {
    const lo = Math.min(a, b) + 1;
    const hi = Math.max(a, b) - 1;
    for (let i = lo; i <= hi; i++) {
        if (get(i) === undefined) {
            return;
        }
    }
    for (let i = lo; i <= hi; i++) {
        mark(get(i) as number);
    }
}
