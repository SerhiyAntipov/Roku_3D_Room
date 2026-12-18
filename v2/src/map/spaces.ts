// Простори й портали: розріз прохідної карти на кімнати, коридори й вузли-перехрестя; двері приєднані до коридору.
// Граф використовується для відсікання: від простору камери обробляються лише його грані й грані сусідів, видимих крізь портали.
// Чистий TypeScript. Правила розрізу (автоматичні), див. tools/map_regions.py:
//  - кімната: підлога, що входить у суцільний блок 2x2 підлоги; зв'язні групи (4-сусідство) це кімнати;
//  - перехрестя: коридорна клітинка з 3 і більше прохідними сусідами, окремий простір (hub);
//  - коридор: решта підлоги, зв'язні групи без перехресть;
//  - двері: приєднуються до сусіднього коридору чи перехрестя; якщо такого нема, стають окремим коридором.

import type { FaceGeom } from "./spans";
import type { CompiledLevel } from "./types";

export type SpaceKind = "room" | "corridor" | "hub";

/** Відкритий прохід між двома просторами: одинична межа між сусідніми клітинками, світові координати. */
export interface Portal {
    to: number;
    ax: number;
    az: number;
    bx: number;
    bz: number;
    mx: number;
    mz: number;
}

export interface Spaces {
    count: number;
    kind: SpaceKind[];
    /** Простір клітинки [row * cols + col], -1 для стін. */
    cellSpace: Int16Array;
    /** Простір, якому належить грань (клітинка перед нею). */
    faceSpace: Int16Array;
    faceLists: Int32Array[];
    portals: Portal[][];
    /** Предмети: координати, простір і списки за просторами (індекси в level.items). */
    itemX: Float64Array;
    itemZ: Float64Array;
    itemSpace: Int16Array;
    itemLists: Int32Array[];
    /** Вороги (рухомі): простір кожного й динамічні списки за просторами (індекси ворогів у level.enemies); міняються через setActorSpace. */
    actorSpace: Int16Array;
    actorLists: number[][];
    cols: number;
    rows: number;
    originX: number;
    originZ: number;
}

const N4: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function buildSpaces(level: CompiledLevel, origin: { x: number; z: number }, geom: FaceGeom, nActors = 0): Spaces {
    const { cols, rows } = level;
    const type = (c: number, r: number): string => (c < 0 || r < 0 || c >= cols || r >= rows ? "wall" : level.cells[r][c].type);
    const passable = (c: number, r: number): boolean => type(c, r) !== "wall";
    const isFloor = (c: number, r: number): boolean => type(c, r) === "floor";

    const roomCell = new Uint8Array(rows * cols);
    for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
            if (isFloor(c, r) && isFloor(c + 1, r) && isFloor(c, r + 1) && isFloor(c + 1, r + 1)) {
                roomCell[r * cols + c] = roomCell[r * cols + c + 1] = roomCell[(r + 1) * cols + c] = roomCell[(r + 1) * cols + c + 1] = 1;
            }
        }
    }
    const cellSpace = new Int16Array(rows * cols).fill(-1);
    const kind: SpaceKind[] = [];
    const isHub = (c: number, r: number): boolean => isFloor(c, r) && roomCell[r * cols + c] === 0 && N4.filter(([dc, dr]) => passable(c + dc, r + dr)).length >= 3;
    const flood = (c0: number, r0: number, ok: (c: number, r: number) => boolean, id: number): void => {
        const stack: [number, number][] = [[c0, r0]];
        cellSpace[r0 * cols + c0] = id;
        while (stack.length > 0) {
            const [c, r] = stack.pop() as [number, number];
            for (const [dc, dr] of N4) {
                const cc = c + dc;
                const rr = r + dr;
                if (cc >= 0 && rr >= 0 && cc < cols && rr < rows && cellSpace[rr * cols + cc] === -1 && ok(cc, rr)) {
                    cellSpace[rr * cols + cc] = id;
                    stack.push([cc, rr]);
                }
            }
        }
    };
    // кімнати, перехрестя, коридори
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (cellSpace[r * cols + c] === -1 && roomCell[r * cols + c] === 1) {
                kind.push("room");
                flood(c, r, (cc, rr) => roomCell[rr * cols + cc] === 1, kind.length - 1);
            }
        }
    }
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (cellSpace[r * cols + c] === -1 && isHub(c, r)) {
                kind.push("hub");
                cellSpace[r * cols + c] = kind.length - 1;
            }
        }
    }
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (cellSpace[r * cols + c] === -1 && isFloor(c, r) && roomCell[r * cols + c] === 0) {
                kind.push("corridor");
                flood(c, r, (cc, rr) => isFloor(cc, rr) && roomCell[rr * cols + cc] === 0 && !isHub(cc, rr), kind.length - 1);
            }
        }
    }
    // двері: приєднуємо до сусіднього коридору чи перехрестя (кілька проходів для ланцюжків дверей)
    for (let pass = 0; pass < 3; pass++) {
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (type(c, r) !== "door" || cellSpace[r * cols + c] !== -1) {
                    continue;
                }
                for (const [dc, dr] of N4) {
                    const cc = c + dc;
                    const rr = r + dr;
                    if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) {
                        continue;
                    }
                    const s = cellSpace[rr * cols + cc];
                    if (s >= 0 && kind[s] !== "room") {
                        cellSpace[r * cols + c] = s;
                        break;
                    }
                }
            }
        }
    }
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (type(c, r) === "door" && cellSpace[r * cols + c] === -1) {
                kind.push("corridor");
                cellSpace[r * cols + c] = kind.length - 1;
            }
        }
    }
    const count = kind.length;
    const cellOf = (x: number, z: number): number => {
        const c = Math.floor(x - origin.x);
        const r = rows - 1 - Math.floor(z - origin.z);
        return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : cellSpace[r * cols + c];
    };
    // грані: простір клітинки перед гранню
    const faceSpace = new Int16Array(geom.count).fill(-1);
    const lists: number[][] = Array.from({ length: count }, () => []);
    for (let f = 0; f < geom.count; f++) {
        const s = cellOf(geom.mx[f] + geom.nx[f] * 0.05, geom.mz[f] + geom.nz[f] * 0.05);
        faceSpace[f] = s;
        if (s >= 0) {
            lists[s].push(f);
        }
    }
    // портали: межі між сусідніми прохідними клітинками різних просторів, в обидва боки
    const portals: Portal[][] = Array.from({ length: count }, () => []);
    const addPortal = (sa: number, sb: number, ax: number, az: number, bx: number, bz: number): void => {
        portals[sa].push({ to: sb, ax, az, bx, bz, mx: (ax + bx) / 2, mz: (az + bz) / 2 });
        portals[sb].push({ to: sa, ax, az, bx, bz, mx: (ax + bx) / 2, mz: (az + bz) / 2 });
    };
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const s = cellSpace[r * cols + c];
            if (s < 0) {
                continue;
            }
            const x0 = origin.x + c;
            const zb = origin.z + (rows - 1 - r);
            if (c + 1 < cols) {
                const t = cellSpace[r * cols + c + 1];
                if (t >= 0 && t !== s) {
                    addPortal(s, t, x0 + 1, zb, x0 + 1, zb + 1);
                }
            }
            if (r - 1 >= 0) {
                const t = cellSpace[(r - 1) * cols + c];
                if (t >= 0 && t !== s) {
                    addPortal(s, t, x0, zb + 1, x0 + 1, zb + 1);
                }
            }
        }
    }
    // предмети: простір клітинки, на якій лежать
    const nItems = level.items.length;
    const itemX = new Float64Array(nItems);
    const itemZ = new Float64Array(nItems);
    const itemSpace = new Int16Array(nItems).fill(-1);
    const itemLists: number[][] = Array.from({ length: count }, () => []);
    level.items.forEach((it, i) => {
        itemX[i] = it.x;
        itemZ[i] = it.z;
        const s = cellSpace[it.row * cols + it.col];
        itemSpace[i] = s;
        if (s >= 0) {
            itemLists[s].push(i);
        }
    });
    // вороги: стартовий простір за стартовою клітинкою
    const nAct = Math.max(level.enemies.length, nActors); // пул акторів для появи ворогів: слоти за межами карти без простору (-1)
    const actorSpace = new Int16Array(nAct).fill(-1);
    const actorLists: number[][] = Array.from({ length: count }, () => []);
    level.enemies.forEach((en, a) => {
        const s = cellSpace[en.row * cols + en.col];
        actorSpace[a] = s;
        if (s >= 0) {
            actorLists[s].push(a);
        }
    });
    return {
        count,
        kind,
        cellSpace,
        faceSpace,
        faceLists: lists.map(l => Int32Array.from(l)),
        portals,
        itemX,
        itemZ,
        itemSpace,
        itemLists: itemLists.map(l => Int32Array.from(l)),
        actorSpace,
        actorLists,
        cols,
        rows,
        originX: origin.x,
        originZ: origin.z
    };
}

/** Простір, в якому стоїть точка (x, z); -1 якщо поза прохідною коміркою. */
export function spaceAt(sp: Spaces, x: number, z: number): number {
    const c = Math.floor(x - sp.originX);
    const r = sp.rows - 1 - Math.floor(z - sp.originZ);
    return c < 0 || r < 0 || c >= sp.cols || r >= sp.rows ? -1 : sp.cellSpace[r * sp.cols + c];
}

/** Переносить ворога a в простір `to` (коли він перетнув межу простору). */
export function setActorSpace(sp: Spaces, a: number, to: number): void {
    const from = sp.actorSpace[a];
    if (from === to) {
        return;
    }
    if (from >= 0) {
        const l = sp.actorLists[from];
        const i = l.indexOf(a);
        if (i >= 0) {
            l.splice(i, 1);
        }
    }
    if (to >= 0) {
        sp.actorLists[to].push(a);
    }
    sp.actorSpace[a] = to;
}
