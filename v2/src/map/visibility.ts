// Видимість граней стін через промені по сітці (DDA). Чистий TypeScript, без залежності від SDK.
// Із позиції камери пускається набір променів по ширині екрана; кожен іде сіткою до першої суцільної комірки
// (стіна або зачинені двері) і позначає видиму грань. Усе, що за стіною, у відповідь не потрапляє, тож
// кількість граней для малювання залежить від того, що видно, а не від розміру карти.

import type { CompiledLevel } from "./types";
import { isSolidCell } from "./collision";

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
    out?: Uint8Array
): Uint8Array {
    const res = out ?? new Uint8Array(faces.count);
    res.fill(0);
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
            if (isSolidCell(level, col, row, opts.isDoorOpen)) {
                const idx = faces.byKey.get(faceKey(col, row, nx, nz));
                if (idx !== undefined) {
                    res[idx] = 1;
                    // сусіди по лінії стіни (±1) теж позначаємо, якщо камера з видимого боку: закриває кут між стіною й торцем,
                    // де промені не влучають у крайню грань (зайвих граней небагато)
                    const side = nz !== 0 ? (nz > 0 ? pz >= zi + 1 : pz <= zi) : nx > 0 ? px >= col + 1 : px <= col;
                    if (side) {
                        const c1 = nz !== 0 ? col - 1 : col;
                        const r1 = nz !== 0 ? row : row - 1;
                        const c2 = nz !== 0 ? col + 1 : col;
                        const r2 = nz !== 0 ? row : row + 1;
                        const a1 = isSolidCell(level, c1, r1, opts.isDoorOpen) ? faces.byKey.get(faceKey(c1, r1, nx, nz)) : undefined;
                        const a2 = isSolidCell(level, c2, r2, opts.isDoorOpen) ? faces.byKey.get(faceKey(c2, r2, nx, nz)) : undefined;
                        if (a1 !== undefined) {
                            res[a1] = 1;
                        }
                        if (a2 !== undefined) {
                            res[a2] = 1;
                        }
                    }
                    // на відстані грань менша за крок між променями: якщо сусідні промені влучили в одну лінію стіни
                    // з однаковою нормаллю, усі грані між ними теж видимі
                    if (nx === pNx && nz === pNz) {
                        if (nz !== 0 && row === pRow && Math.abs(col - pCol) > 1) {
                            fillBetween(col, pCol, c => faces.byKey.get(faceKey(c, row, nx, nz)), res);
                        } else if (nx !== 0 && col === pCol && Math.abs(row - pRow) > 1) {
                            fillBetween(row, pRow, r => faces.byKey.get(faceKey(col, r, nx, nz)), res);
                        }
                    }
                    pCol = col;
                    pRow = row;
                    pNx = nx;
                    pNz = nz;
                } else {
                    pNx = 9;
                }
                break;
            }
        }
    }
    return res;
}

/** Позначає грані між a і b (виключно), якщо вони всі існують; інакше нічого. */
function fillBetween(a: number, b: number, get: (i: number) => number | undefined, res: Uint8Array): void {
    const lo = Math.min(a, b) + 1;
    const hi = Math.max(a, b) - 1;
    for (let i = lo; i <= hi; i++) {
        if (get(i) === undefined) {
            return;
        }
    }
    for (let i = lo; i <= hi; i++) {
        res[get(i) as number] = 1;
    }
}
