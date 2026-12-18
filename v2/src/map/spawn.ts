// Випадкова поява ворогів (режим trickle), див. doc/enemy-spawning.md. Чиста логіка вибору точки, без залежності від SDK.
// Кандидат: клітинка підлоги з відстанню по шляху від гравця в межах [minDistCells, maxDistCells], не в просторі камери,
// не видима гравцеві по сітці (зачинені двері закривають) і без іншого ворога поблизу.

import { lineOfSight } from "./ai";
import type { CompiledLevel } from "./types";

export interface SpawnPick {
    x: number;
    z: number;
    col: number;
    row: number;
}

export interface SpawnLimits {
    minDistCells: number;
    maxDistCells: number;
    /** Найменша відстань до іншого живого ворога, клітинки. */
    minGapCells: number;
    /** Скільки випадкових кандидатів перевіряти за один виклик. */
    attempts: number;
}

export interface SpawnContext {
    level: CompiledLevel;
    origin: { x: number; z: number };
    playerX: number;
    playerZ: number;
    /** Простір клітинки [row * cols + col] і простір гравця. */
    cellSpace: Int16Array;
    playerSpace: number;
    isDoorOpen: (col: number, row: number) => boolean;
    /** Позиції живих ворогів. */
    others: { x: number; z: number }[];
    rand: () => number;
}

/** Детермінований ГВЧ (mulberry32); seed 0 це Math.random. */
export function makeRng(seed: number): () => number {
    if (seed === 0) {
        return Math.random;
    }
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Відстань по шляху (4 сусіди, двері прохідні) від клітинки (c0, r0), до maxD; -1 недосяжні. Індекс row * cols + col. */
export function distanceField(level: CompiledLevel, c0: number, r0: number, maxD: number): Int16Array {
    const { cols, rows } = level;
    const dist = new Int16Array(cols * rows).fill(-1);
    if (c0 < 0 || r0 < 0 || c0 >= cols || r0 >= rows || level.cells[r0][c0].type === "wall") {
        return dist;
    }
    const queue: number[] = [r0 * cols + c0];
    dist[r0 * cols + c0] = 0;
    for (let head = 0; head < queue.length; head++) {
        const cur = queue[head];
        const d = dist[cur];
        if (d >= maxD) {
            continue;
        }
        const c = cur % cols;
        const r = (cur - c) / cols;
        for (let k = 0; k < 4; k++) {
            const nc = c + (k === 0 ? 1 : k === 1 ? -1 : 0);
            const nr = r + (k === 2 ? 1 : k === 3 ? -1 : 0);
            if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || level.cells[nr][nc].type === "wall") {
                continue;
            }
            const n = nr * cols + nc;
            if (dist[n] === -1) {
                dist[n] = d + 1;
                queue.push(n);
            }
        }
    }
    return dist;
}

/** Вибирає клітинку для появи або null. */
export function pickSpawnCell(ctx: SpawnContext, lim: SpawnLimits): SpawnPick | null {
    const { level, origin } = ctx;
    const { cols, rows } = level;
    const pc = Math.floor(ctx.playerX - origin.x);
    const pr = rows - 1 - Math.floor(ctx.playerZ - origin.z);
    const field = distanceField(level, pc, pr, lim.maxDistCells);
    const cands: number[] = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const i = r * cols + c;
            const d = field[i];
            if (d >= lim.minDistCells && d <= lim.maxDistCells && level.cells[r][c].type === "floor" && ctx.cellSpace[i] !== ctx.playerSpace) {
                cands.push(i);
            }
        }
    }
    const gap2 = lim.minGapCells * lim.minGapCells;
    for (let a = 0; a < lim.attempts && cands.length > 0; a++) {
        const k = Math.floor(ctx.rand() * cands.length);
        const i = cands[k];
        cands[k] = cands[cands.length - 1];
        cands.pop();
        const c = i % cols;
        const r = (i - c) / cols;
        const x = origin.x + c + 0.5;
        const z = origin.z + (rows - 1 - r) + 0.5;
        if (ctx.others.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < gap2)) {
            continue;
        }
        if (lineOfSight(level, origin, ctx.playerX, ctx.playerZ, x, z, ctx.isDoorOpen)) {
            continue; // гравець бачив би появу
        }
        return { x, z, col: c, row: r };
    }
    return null;
}
