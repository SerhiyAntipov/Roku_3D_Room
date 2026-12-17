// Видимість граней стін через промені по сітці (DDA). Чистий TypeScript, без залежності від SDK.
// Із позиції камери пускається набір променів по ширині екрана; кожен іде сіткою до першої суцільної комірки
// (стіна або зачинені двері) і позначає видиму грань. Усе, що за стіною, у відповідь не потрапляє, тож
// кількість граней для малювання залежить від того, що видно, а не від розміру карти.

import type { CompiledLevel } from "./types";
import { isClosedDoor, isSolidCell } from "./collision";
import type { DoorEdge } from "./types";

// Плоска сітка кодів комірок для швидкого циклу променів: 0 підлога, 1 стіна, 2..5 двері з межею N, S, E, W
const gridCache = new WeakMap<CompiledLevel, Uint8Array>();
const DOOR_CODE: Record<DoorEdge, number> = { N: 2, S: 3, E: 4, W: 5 };
const CODE_EX = [0, 0, 0, 0, 1, -1];
const CODE_EZ = [0, 0, 1, -1, 0, 0];
function gridOf(level: CompiledLevel): Uint8Array {
    let g = gridCache.get(level);
    if (g === undefined) {
        g = new Uint8Array(level.rows * level.cols);
        for (let r = 0; r < level.rows; r++) {
            for (let c = 0; c < level.cols; c++) {
                const cell = level.cells[r][c];
                g[r * level.cols + c] = cell.type === "wall" ? 1 : cell.type === "door" ? DOOR_CODE[cell.edge] : 0;
            }
        }
        gridCache.set(level, g);
    }
    return g;
}

/** Глибина рекурсії адаптивного ущільнення променів і загальний ліміт додаткових променів на кадр. */
const REFINE_DEPTH = 3;
const REFINE_BUDGET = 120;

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
    /** Глибина адаптивного ущільнення променів (за замовчуванням REFINE_DEPTH, 0 = вимкнено). */
    refineDepth?: number;
    /** Евристики додаткових граней (сусіди, кути, заповнення прогалин); false лише для еталонних вимірів у тестах. */
    heuristics?: boolean;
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
    // пряма видимість від камери до середини грані (c, r, нормаль fnx/fnz): без стін і зачинених дверей на шляху.
    // Потрібна лише для «додаткових» граней (сусіди, кути, заповнення прогалин): вони мають бути видимі насправді, а не просто поруч.
    const visibleFrom = (c: number, r: number, fnx: number, fnz: number): boolean => {
        const zc = level.rows - 1 - r;
        let tx: number;
        let tz: number;
        let tcol: number;
        let trow: number;
        if (fnx !== 0) {
            tx = (fnx > 0 ? c + 1 : c) + fnx * 0.05;
            tz = zc + 0.5;
            tcol = c + fnx;
            trow = r;
        } else {
            tx = c + 0.5;
            tz = (fnz > 0 ? zc + 1 : zc) + fnz * 0.05;
            tcol = c;
            trow = r - fnz;
        }
        let col = startCol;
        let zi = startZi;
        const tzi = level.rows - 1 - trow;
        if (col === tcol && zi === tzi) {
            return true;
        }
        const dx = tx - px;
        const dz = tz - pz;
        const sX = dx > 0 ? 1 : -1;
        const sZ = dz > 0 ? 1 : -1;
        const tdX = dx === 0 ? Infinity : Math.abs(1 / dx);
        const tdZ = dz === 0 ? Infinity : Math.abs(1 / dz);
        let tmX = dx === 0 ? Infinity : (dx > 0 ? startCol + 1 - px : px - startCol) * tdX;
        let tmZ = dz === 0 ? Infinity : (dz > 0 ? startZi + 1 - pz : pz - startZi) * tdZ;
        let pcol = col;
        let prow = level.rows - 1 - zi;
        const limit = Math.abs(tcol - col) + Math.abs(tzi - zi) + 2;
        for (let i = 0; i < limit; i++) {
            if (tmX < tmZ) {
                col += sX;
                tmX += tdX;
            } else {
                zi += sZ;
                tmZ += tdZ;
            }
            const row = level.rows - 1 - zi;
            if (planeBetween(pcol, prow, col, row) || isSolidCell(level, col, row)) {
                return false;
            }
            if (col === tcol && zi === tzi) {
                return true;
            }
            pcol = col;
            prow = row;
        }
        return false;
    };
    // позначає додаткову грань, якщо вона ще не позначена й справді видима з камери (двері позначаються без перевірки)
    const markChecked = (f: number, c: number, r: number, fnx: number, fnz: number): void => {
        if (res[f] === 1) {
            return;
        }
        if (level.cells[r][c].type === "door" || visibleFrom(c, r, fnx, fnz)) {
            mark(f);
        }
    };
    // позначає грань комірки (c, r) з нормаллю (fnx, fnz), якщо комірка суцільна, камера з боку нормалі й грань видима
    const tryMark = (c: number, r: number, fnx: number, fnz: number): void => {
        const zc = level.rows - 1 - r; // нижня межа комірки по z у координатах сітки
        const cameraSide = fnz !== 0 ? (fnz > 0 ? pz >= zc + 1 : pz <= zc) : fnx > 0 ? px >= c + 1 : px <= c;
        if (cameraSide && isSolidCell(level, c, r)) {
            const f = faces.byKey.get(faceKey(c, r, fnx, fnz));
            if (f !== undefined) {
                markChecked(f, c, r, fnx, fnz);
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
        if (opts.heuristics === false) {
            return;
        }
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
                fillBetween(c, pCol, cc => faces.byKey.get(faceKey(cc, r, hnx, hnz)), (f, cc) => markChecked(f, cc, r, hnx, hnz));
            } else if (hnx !== 0 && c === pCol && Math.abs(r - pRow) > 1) {
                fillBetween(r, pRow, rr => faces.byKey.get(faceKey(c, rr, hnx, hnz)), (f, rr) => markChecked(f, c, rr, hnx, hnz));
            }
        }
        pCol = c;
        pRow = r;
        pNx = hnx;
        pNz = hnz;
    };
    const startRow = level.rows - 1 - startZi;
    // результат останнього променя: комірка й нормаль влучання (NONE, якщо ні в що не влучив)
    const NONE = -999999;
    let lc = NONE;
    let lr = 0;
    let lnx = 0;
    let lnz = 0;
    const hitRec = (c: number, r: number, hnx: number, hnz: number, door: boolean): void => {
        lc = c;
        lr = r;
        lnx = hnx;
        lnz = hnz;
        hit(c, r, hnx, hnz, door);
    };
    // один промінь за положенням на екрані s (-1..1): DDA по сітці до першої перешкоди
    const grid = gridOf(level);
    const cols = level.cols;
    const rows = level.rows;
    const castRay = (s: number): void => {
        lc = NONE;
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
        let pcode = startRow >= 0 && startRow < rows && startCol >= 0 && startCol < cols ? grid[startRow * cols + startCol] : 0;
        const dirLen = Math.hypot(dx, dz);
        const maxT = opts.maxDist / dirLen;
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
            if (t > maxT) {
                break;
            }
            const row = rows - 1 - zi;
            if (col < 0 || row < 0 || col >= cols || row >= rows) {
                hitRec(col, row, nx, nz, false); // поза картою суцільне, граней там немає
                break;
            }
            const code = grid[row * cols + col];
            if (code !== 0 || pcode !== 0) {
                // зачинені двері: площина на межі комірки, промінь перетинає її, виходячи з комірки дверей або входячи в неї
                if (pcode >= 2 && !(opts.isDoorOpen?.(pc, pr) ?? false) && CODE_EX[pcode] === -nx && CODE_EZ[pcode] === -nz) {
                    hitRec(pc, pr, nx, nz, true); // дивимось зсередини проєму: нормаль проти руху
                    break;
                }
                if (code >= 2 && !(opts.isDoorOpen?.(col, row) ?? false) && CODE_EX[code] === nx && CODE_EZ[code] === nz) {
                    hitRec(col, row, nx, nz, true); // ззовні: входимо через межу дверей
                    break;
                }
                if (code === 1) {
                    hitRec(col, row, nx, nz, false);
                    break;
                }
            }
            pc = col;
            pr = row;
            pcode = code;
        }
    };
    // основний прохід: рівномірні промені по ширині екрана; запам'ятовуємо, у що влучив кожен
    const n = opts.rays;
    const hc = new Int32Array(n);
    const hr = new Int32Array(n);
    const hx = new Int8Array(n);
    const hz = new Int8Array(n);
    for (let i = 0; i < n; i++) {
        castRay(((i + 0.5) / n) * 2 - 1);
        hc[i] = lc;
        hr[i] = lr;
        hx[i] = lnx;
        hz[i] = lnz;
    }
    // Адаптивне ущільнення: якщо два сусідні промені влучили далеко один від одного (між ними могла загубитись грань),
    // пускаємо проміжний промінь, рекурсивно до глибини REFINE_DEPTH. Заповнення прогалин між променями тут не діє (pNx = 9).
    const far = (c1: number, r1: number, c2: number, r2: number): boolean =>
        (c1 === NONE) !== (c2 === NONE) || (c1 !== NONE && Math.max(Math.abs(c1 - c2), Math.abs(r1 - r2)) >= 2);
    let budget = REFINE_BUDGET;
    const refine = (sa: number, sb: number, c1: number, r1: number, c2: number, r2: number, depth: number): void => {
        if (depth <= 0 || budget <= 0 || !far(c1, r1, c2, r2)) {
            return;
        }
        budget--;
        const sm = (sa + sb) / 2;
        pNx = 9;
        castRay(sm);
        const cm = lc;
        const rm = lr;
        refine(sa, sm, c1, r1, cm, rm, depth - 1);
        refine(sm, sb, cm, rm, c2, r2, depth - 1);
    };
    for (let i = 0; i + 1 < n; i++) {
        refine(((i + 0.5) / n) * 2 - 1, ((i + 1.5) / n) * 2 - 1, hc[i], hr[i], hc[i + 1], hr[i + 1], opts.refineDepth ?? REFINE_DEPTH);
    }
    return res;
}

/** Позначає грані між a і b (виключно), якщо вони всі існують; інакше нічого. */
function fillBetween(a: number, b: number, get: (i: number) => number | undefined, markAt: (face: number, i: number) => void): void {
    const lo = Math.min(a, b) + 1;
    const hi = Math.max(a, b) - 1;
    for (let i = lo; i <= hi; i++) {
        if (get(i) === undefined) {
            return;
        }
    }
    for (let i = lo; i <= hi; i++) {
        markAt(get(i) as number, i);
    }
}
