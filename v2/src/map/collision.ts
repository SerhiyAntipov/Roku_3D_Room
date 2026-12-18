// Колізії гравця (коло) з комірками сітки карти. Чистий TypeScript, без залежності від SDK.
// Суцільні: стіни й усе поза картою. Комірка дверей прохідна (проєм), а закриті двері тонка площина на межі комірки:
// коло упирається в неї як у відрізок. Відкриті двері не перешкода.
// Рух розбивається на малі кроки й виштовхується з комірок: слизання вздовж стіни, плавні кути, без «тунелювання».

import type { CompiledLevel } from "./types";

export interface CollisionOptions {
    /** Радіус гравця, комірки. */
    radius: number;
    /** Чи відкриті двері в комірці (col, row); за замовчуванням усі зачинені. */
    isDoorOpen?: (col: number, row: number) => boolean;
    /** Найбільший крок руху між виштовхуваннями, комірки (за замовчуванням 0.1). */
    maxStep?: number;
    /** Рухомі перешкоди-кола (вороги для гравця, гравець для ворога): коло не може ближче за radius + circle.r до центра перешкоди. */
    circles?: { x: number; z: number; r: number }[];
}

/** Кола-перешкоди для руху: типи в одному місці. */
export interface Circle {
    x: number;
    z: number;
    r: number;
}

export interface Pos {
    x: number;
    z: number;
}

/** Чи комірка (col, row) суцільна для гравця (стіна або поза картою). Двері не суцільні: це проєм із тонкою площиною. */
export function isSolidCell(level: CompiledLevel, col: number, row: number): boolean {
    if (col < 0 || row < 0 || col >= level.cols || row >= level.rows) {
        return true;
    }
    return level.cells[row][col].type === "wall";
}

/** Чи зачинені двері в комірці (col, row): комірка дверей і не відкрита. */
export function isClosedDoor(level: CompiledLevel, col: number, row: number, isDoorOpen?: (c: number, r: number) => boolean): boolean {
    if (col < 0 || row < 0 || col >= level.cols || row >= level.rows) {
        return false;
    }
    return level.cells[row][col].type === "door" && !(isDoorOpen?.(col, row) ?? false);
}

/** Виштовхує коло з суцільних комірок поблизу; повертає нову позицію та чи були перетини. */
function pushOut(level: CompiledLevel, origin: Pos, p: Pos, prev: Pos, r: number, isDoorOpen?: (c: number, r: number) => boolean, circles?: Circle[]): { pos: Pos; hit: boolean; clear: boolean } {
    let x = p.x;
    let z = p.z;
    let hit = false;
    for (let iter = 0; iter < 4; iter++) {
        let moved = false;
        const c0 = Math.floor(x - r - origin.x);
        const c1 = Math.floor(x + r - origin.x);
        // рядок r має z ∈ [origin.z + (rows - 1 - row), +1]
        const rowOf = (zz: number): number => level.rows - 1 - Math.floor(zz - origin.z);
        const rLo = rowOf(z + r);
        const rHi = rowOf(z - r);
        for (let row = rLo; row <= rHi; row++) {
            for (let col = c0; col <= c1; col++) {
                const x0 = origin.x + col;
                const x1 = x0 + 1;
                const z0 = origin.z + (level.rows - 1 - row);
                const z1 = z0 + 1;
                let sx0 = x0; // найближча точка перешкоди: прямокутник комірки або відрізок площини дверей
                let sx1 = x1;
                let sz0 = z0;
                let sz1 = z1;
                if (isClosedDoor(level, col, row, isDoorOpen)) {
                    const cell = level.cells[row][col];
                    const edge = cell.type === "door" ? cell.edge : "N";
                    if (edge === "N" || edge === "S") {
                        sz0 = sz1 = edge === "N" ? z1 : z0;
                    } else {
                        sx0 = sx1 = edge === "E" ? x1 : x0;
                    }
                } else if (!isSolidCell(level, col, row)) {
                    continue;
                }
                const cx = Math.min(Math.max(x, sx0), sx1);
                const cz = Math.min(Math.max(z, sz0), sz1);
                const dx = x - cx;
                const dz = z - cz;
                const d2 = dx * dx + dz * dz;
                if (d2 >= r * r - 1e-12) {
                    continue;
                }
                hit = true;
                moved = true;
                if (d2 > 1e-12) {
                    const d = Math.sqrt(d2);
                    x += (dx / d) * (r - d);
                    z += (dz / d) * (r - d);
                } else {
                    // центр на межі, усередині комірки або на площині дверей (крайній випадок): виштовхнути з боку, звідки прийшов
                    // гравець, інакше через найближчий край (для площини: через бік, де камера була раніше)
                    const thin = sx0 === sx1 || sz0 === sz1;
                    const big = 1e6;
                    const cand: { cost: number; apply: () => void }[] = thin
                        ? sz0 === sz1
                            ? [
                                { cost: prev.z >= sz0 ? 0 : big, apply: () => { z = sz0 + r; } },
                                { cost: prev.z < sz0 ? 0 : big, apply: () => { z = sz0 - r; } }
                            ]
                            : [
                                { cost: prev.x >= sx0 ? 0 : big, apply: () => { x = sx0 + r; } },
                                { cost: prev.x < sx0 ? 0 : big, apply: () => { x = sx0 - r; } }
                            ]
                        : [
                            { cost: x - x0 - (prev.x <= x0 ? big : 0), apply: () => { x = x0 - r; } },
                            { cost: x1 - x - (prev.x >= x1 ? big : 0), apply: () => { x = x1 + r; } },
                            { cost: z - z0 - (prev.z <= z0 ? big : 0), apply: () => { z = z0 - r; } },
                            { cost: z1 - z - (prev.z >= z1 ? big : 0), apply: () => { z = z1 + r; } }
                        ];
                    cand.sort((a, b) => a.cost - b.cost);
                    cand[0].apply();
                }
            }
        }
        if (circles !== undefined) {
            for (const c of circles) {
                const dx = x - c.x;
                const dz = z - c.z;
                const need = r + c.r;
                const d2 = dx * dx + dz * dz;
                if (d2 >= need * need - 1e-12) {
                    continue;
                }
                hit = true;
                moved = true;
                if (d2 > 1e-12) {
                    const d = Math.sqrt(d2);
                    x = c.x + (dx / d) * need;
                    z = c.z + (dz / d) * need;
                } else {
                    // центри збіглися: виштовхуємо в бік, звідки прийшов рух
                    const px = prev.x - c.x;
                    const pz = prev.z - c.z;
                    const pd = Math.hypot(px, pz);
                    x = c.x + (pd > 1e-9 ? px / pd : 1) * need;
                    z = c.z + (pd > 1e-9 ? pz / pd : 0) * need;
                }
            }
        }
        if (!moved) {
            return { pos: { x, z }, hit, clear: true };
        }
    }
    return { pos: { x, z }, hit, clear: false };
}

/**
 * Рух кола з `from` у `to` з колізіями: слизання вздовж стіни, кути, відкриті двері прохідні.
 * Якщо виштовхнути не вдалось (затиснуто), повертається остання коректна позиція.
 */
export function moveWithCollision(level: CompiledLevel, origin: Pos, from: Pos, to: Pos, options: CollisionOptions): { x: number; z: number; hit: boolean } {
    const { radius, isDoorOpen, circles } = options;
    const maxStep = options.maxStep ?? 0.1;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    const n = Math.max(1, Math.ceil(dist / maxStep));
    const sx = dx / n;
    const sz = dz / n;
    let pos: Pos = { x: from.x, z: from.z };
    let hit = false;
    for (let i = 0; i < n; i++) {
        // крок від УЖЕ виштовхнутої позиції (не від початкової прямої), інакше виштовхування може вивести крізь стіну
        const next: Pos = { x: pos.x + sx, z: pos.z + sz };
        const r = pushOut(level, origin, next, pos, radius, isDoorOpen, circles);
        if (!r.clear) {
            return { x: pos.x, z: pos.z, hit: true };
        }
        pos = r.pos;
        hit = hit || r.hit;
    }
    return { x: pos.x, z: pos.z, hit };
}
