// Колізії гравця (коло) з комірками сітки карти. Чистий TypeScript, без залежності від SDK.
// Суцільні: стіни, закриті двері, усе поза картою. Прохідні: підлога, сходи, відкриті двері.
// Рух розбивається на малі кроки й виштовхується з комірок: слизання вздовж стіни, плавні кути, без «тунелювання».

import type { CompiledLevel } from "./types";

export interface CollisionOptions {
    /** Радіус гравця, комірки. */
    radius: number;
    /** Чи відкриті двері в комірці (col, row); за замовчуванням усі зачинені. */
    isDoorOpen?: (col: number, row: number) => boolean;
    /** Найбільший крок руху між виштовхуваннями, комірки (за замовчуванням 0.1). */
    maxStep?: number;
}

export interface Pos {
    x: number;
    z: number;
}

/** Чи комірка (col, row) суцільна для гравця. Поза картою суцільно. */
export function isSolidCell(level: CompiledLevel, col: number, row: number, isDoorOpen?: (c: number, r: number) => boolean): boolean {
    if (col < 0 || row < 0 || col >= level.cols || row >= level.rows) {
        return true;
    }
    const cell = level.cells[row][col];
    if (cell.type === "wall") {
        return true;
    }
    if (cell.type === "door") {
        return !(isDoorOpen?.(col, row) ?? false);
    }
    return false;
}

/** Виштовхує коло з суцільних комірок поблизу; повертає нову позицію та чи були перетини. */
function pushOut(level: CompiledLevel, origin: Pos, p: Pos, prev: Pos, r: number, isDoorOpen?: (c: number, r: number) => boolean): { pos: Pos; hit: boolean; clear: boolean } {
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
                if (!isSolidCell(level, col, row, isDoorOpen)) {
                    continue;
                }
                const x0 = origin.x + col;
                const x1 = x0 + 1;
                const z0 = origin.z + (level.rows - 1 - row);
                const z1 = z0 + 1;
                const cx = Math.min(Math.max(x, x0), x1);
                const cz = Math.min(Math.max(z, z0), z1);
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
                    // центр на межі або всередині комірки (крайній випадок): виштовхнути через край, з якого прийшов гравець,
                    // інакше через найближчий
                    const cand: { cost: number; apply: () => void }[] = [
                        { cost: x - x0 - (prev.x <= x0 ? 1e6 : 0), apply: () => { x = x0 - r; } },
                        { cost: x1 - x - (prev.x >= x1 ? 1e6 : 0), apply: () => { x = x1 + r; } },
                        { cost: z - z0 - (prev.z <= z0 ? 1e6 : 0), apply: () => { z = z0 - r; } },
                        { cost: z1 - z - (prev.z >= z1 ? 1e6 : 0), apply: () => { z = z1 + r; } }
                    ];
                    cand.sort((a, b) => a.cost - b.cost);
                    cand[0].apply();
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
    const { radius, isDoorOpen } = options;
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
        const r = pushOut(level, origin, next, pos, radius, isDoorOpen);
        if (!r.clear) {
            return { x: pos.x, z: pos.z, hit: true };
        }
        pos = r.pos;
        hit = hit || r.hit;
    }
    return { x: pos.x, z: pos.z, hit };
}
