// ШІ ворога (етап 2): бачить гравця по прямій видимості по сітці, іде за ним (по прямій або шляхом через комірки, відчиняючи двері),
// зупиняється й стріляє серією пострілів з імовірністю влучання, що спадає з відстанню. Чистий TypeScript, без залежності від SDK.
// Стани: "idle" (стоїть, нічого не бачив), "chase" (йде), "attack" (серія пострілів), "pain" (кадр болю після влучання),
// "dead" (анімація падіння за t, далі лежить).

import { moveWithCollision } from "./collision";
import type { CompiledLevel } from "./types";

export interface AiConfig {
    /** Відстань, з якої ворог помічає гравця (комірки). */
    sightRange: number;
    /** Відстань, з якої ворог зупиняється й стріляє. */
    attackRange: number;
    speed: number;
    radius: number;
    /** Пауза між помітити гравця й діяти, с. */
    reactionS: number;
    /** Тривалість серії стрільби, с, і моменти пострілів від її початку. */
    attackDurS: number;
    shotTimesS: number[];
    /** Пауза між серіями, с. */
    cooldownS: number;
    damage: number;
    /** Імовірність влучання на відстані 0 і зменшення на комірку, нижня межа. */
    hitBase: number;
    hitFalloff: number;
    hitMin: number;
    /** Як часто перераховувати шлях, с. */
    pathEveryS: number;
    /** Тривалість кадру «болю» після влучання, с (ворог у цей час не діє). */
    painS: number;
    /** Звук пострілу стартує раніше за постріл на цей час, с (затримка запуску звуку на пристрої); немає = без випередження. */
    shotSoundLeadS?: number;
}

export type EnemyMode = "idle" | "chase" | "attack" | "pain" | "dead";

export interface EnemyState {
    x: number;
    z: number;
    hp: number;
    mode: EnemyMode;
    /** Час у поточному режимі, с. */
    t: number;
    /** Помітив гравця хоч раз: далі переслідує навіть без прямої видимості. */
    alerted: boolean;
    /** Скільки пострілів серії вже зроблено. */
    shots: number;
    /** Для скількох пострілів серії вже програно звук (він стартує раніше за постріл на shotSoundLeadS). */
    sfxShots: number;
    cooldown: number;
    path: number[]; // комірки шляху (індекс row * cols + col), від найближчої
    pathAge: number;
    /** Рухається цього кроку (для анімації ходьби) і накопичений час ходьби, с. */
    moving: boolean;
    walkT: number;
}

export interface AiContext {
    level: CompiledLevel;
    origin: { x: number; z: number };
    playerX: number;
    playerZ: number;
    isDoorOpen: (col: number, row: number) => boolean;
    /** Відчинити двері в комірці (ворог підійшов до зачинених на шляху). */
    openDoor: (col: number, row: number) => void;
    rand: () => number;
    /** Радіус кола гравця як перешкоди для руху ворога (ворог не заходить в гравця); undefined = без блокування. */
    playerBlockR?: number;
    /** Ворог вистрілив і влучив у гравця. */
    onPlayerHit: (damage: number) => void;
}

export const createEnemyState = (x: number, z: number, hp: number): EnemyState => ({ x, z, hp, mode: "idle", t: 0, alerted: false, shots: 0, sfxShots: 0, cooldown: 0, path: [], pathAge: 99, moving: false, walkT: 0 });

const colOf = (level: CompiledLevel, origin: { x: number }, x: number): number => Math.floor(x - origin.x);
const rowOf = (level: CompiledLevel, origin: { z: number }, z: number): number => level.rows - 1 - Math.floor(z - origin.z);

/** Пряма видимість між двома точками: перетин сітки (DDA); стіни й зачинені двері (крім комірок кінців) закривають. */
export function lineOfSight(level: CompiledLevel, origin: { x: number; z: number }, ax: number, az: number, bx: number, bz: number, isDoorOpen: (c: number, r: number) => boolean): boolean {
    const x0 = ax - origin.x;
    const z0 = az - origin.z;
    const dx = bx - ax;
    const dz = bz - az;
    let cx = Math.floor(x0);
    let cz = Math.floor(z0);
    const ex = Math.floor(bx - origin.x);
    const ez = Math.floor(bz - origin.z);
    const stepX = dx > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const tDx = dx === 0 ? Infinity : Math.abs(1 / dx);
    const tDz = dz === 0 ? Infinity : Math.abs(1 / dz);
    let tx = dx === 0 ? Infinity : (dx > 0 ? cx + 1 - x0 : x0 - cx) * tDx;
    let tz = dz === 0 ? Infinity : (dz > 0 ? cz + 1 - z0 : z0 - cz) * tDz;
    for (let guard = 0; guard < 512; guard++) {
        if (cx === ex && cz === ez) {
            return true;
        }
        if (tx < tz) {
            cx += stepX;
            tx += tDx;
        } else {
            cz += stepZ;
            tz += tDz;
        }
        const col = cx;
        const row = level.rows - 1 - cz;
        if (col < 0 || row < 0 || col >= level.cols || row >= level.rows) {
            return false;
        }
        if (cx === ex && cz === ez) {
            return true;
        }
        const cell = level.cells[row][col];
        if (cell.type === "wall" || (cell.type === "door" && !isDoorOpen(col, row))) {
            return false;
        }
    }
    return false;
}

/** Шлях по комірках (4 сусіди) від (c0, r0) до (c1, r1); двері прохідні (ворог їх відчиняє). Пусто, якщо шляху немає. Без початкової комірки. */
export function findPath(level: CompiledLevel, c0: number, r0: number, c1: number, r1: number, maxNodes = 6000): number[] {
    const { cols, rows } = level;
    const start = r0 * cols + c0;
    const goal = r1 * cols + c1;
    if (start === goal) {
        return [];
    }
    const prev = new Int32Array(cols * rows).fill(-2);
    const queue: number[] = [start];
    prev[start] = -1;
    let head = 0;
    while (head < queue.length && head < maxNodes) {
        const cur = queue[head++];
        const c = cur % cols;
        const r = (cur - c) / cols;
        for (let k = 0; k < 4; k++) {
            const nc = c + (k === 0 ? 1 : k === 1 ? -1 : 0);
            const nr = r + (k === 2 ? 1 : k === 3 ? -1 : 0);
            if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) {
                continue;
            }
            const n = nr * cols + nc;
            if (prev[n] !== -2 || level.cells[nr][nc].type === "wall") {
                continue;
            }
            prev[n] = cur;
            if (n === goal) {
                const path: number[] = [];
                for (let p = n; p !== start; p = prev[p]) {
                    path.push(p);
                }
                return path.reverse();
            }
            queue.push(n);
        }
    }
    return [];
}

/** Влучання по ворогу: зменшує hp, будить; при hp <= 0 вмирає (t = 0 запускає анімацію падіння), інакше короткий біль. Повертає true, якщо вбито. */
export function hurtEnemy(es: EnemyState, damage: number): boolean {
    if (es.mode === "dead") {
        return false;
    }
    es.hp -= damage;
    es.alerted = true;
    es.shots = 0;
    es.sfxShots = 0;
    es.path = [];
    es.t = 0;
    es.mode = es.hp <= 0 ? "dead" : "pain";
    return es.mode === "dead";
}

/** Імовірність влучання ворога з відстані d. */
export const hitChance = (cfg: AiConfig, d: number): number => Math.max(cfg.hitMin, cfg.hitBase - cfg.hitFalloff * d);

const setMode = (es: EnemyState, m: EnemyMode): void => {
    es.mode = m;
    es.t = 0;
    es.shots = 0;
    es.sfxShots = 0;
};

/** Один крок ШІ ворога (dt, с). Рух: колізії з картою, двері з isDoorOpen. */
export function stepEnemy(es: EnemyState, ctx: AiContext, cfg: AiConfig, dt: number): void {
    es.moving = false;
    if (es.mode === "dead") {
        es.t += dt;
        return;
    }
    es.t += dt;
    es.pathAge += dt;
    es.cooldown = Math.max(0, es.cooldown - dt);
    if (es.mode === "pain") {
        if (es.t >= cfg.painS) {
            setMode(es, "chase");
            es.cooldown = Math.max(es.cooldown, 0.3);
        }
        return;
    }
    const dx = ctx.playerX - es.x;
    const dz = ctx.playerZ - es.z;
    const dist = Math.hypot(dx, dz);
    const sees = dist <= cfg.sightRange && lineOfSight(ctx.level, ctx.origin, es.x, es.z, ctx.playerX, ctx.playerZ, ctx.isDoorOpen);
    if (sees && !es.alerted) {
        es.alerted = true;
        setMode(es, "chase");
        es.t = -cfg.reactionS; // реакція: поки t < 0 стоїть
    }
    if (es.mode === "idle") {
        return;
    }
    if (es.mode === "attack") {
        for (let i = es.shots; i < cfg.shotTimesS.length; i++) {
            if (es.t >= cfg.shotTimesS[i]) {
                es.shots = i + 1;
                if (sees && ctx.rand() < hitChance(cfg, dist)) {
                    ctx.onPlayerHit(cfg.damage);
                }
            }
        }
        if (es.t >= cfg.attackDurS) {
            es.cooldown = cfg.cooldownS;
            setMode(es, "chase");
        }
        return;
    }
    // chase
    if (es.t < 0) {
        return;
    }
    if (sees && dist <= cfg.attackRange && es.cooldown <= 0) {
        setMode(es, "attack");
        return;
    }
    if (sees && dist <= cfg.attackRange) {
        return; // чекає закінчення паузи, стоячи
    }
    let tx = ctx.playerX;
    let tz = ctx.playerZ;
    if (!sees) {
        if (es.pathAge >= cfg.pathEveryS || es.path.length === 0) {
            const c0 = colOf(ctx.level, ctx.origin, es.x);
            const r0 = rowOf(ctx.level, ctx.origin, es.z);
            const c1 = colOf(ctx.level, ctx.origin, ctx.playerX);
            const r1 = rowOf(ctx.level, ctx.origin, ctx.playerZ);
            if (c0 >= 0 && r0 >= 0 && c0 < ctx.level.cols && r0 < ctx.level.rows) {
                es.path = findPath(ctx.level, c0, r0, c1, r1);
            }
            es.pathAge = 0;
        }
        while (es.path.length > 0) {
            const cell = es.path[0];
            const col = cell % ctx.level.cols;
            const row = (cell - col) / ctx.level.cols;
            const cx = ctx.origin.x + col + 0.5;
            const cz = ctx.origin.z + (ctx.level.rows - 1 - row) + 0.5;
            if (Math.hypot(cx - es.x, cz - es.z) < 0.3) {
                es.path.shift();
                continue;
            }
            tx = cx;
            tz = cz;
            if (ctx.level.cells[row][col].type === "door" && !ctx.isDoorOpen(col, row) && Math.hypot(cx - es.x, cz - es.z) < 1.4) {
                ctx.openDoor(col, row);
            }
            break;
        }
    }
    const vx = tx - es.x;
    const vz = tz - es.z;
    const vd = Math.hypot(vx, vz);
    if (vd < 1e-6) {
        return;
    }
    const step = Math.min(vd, cfg.speed * dt);
    const moved = moveWithCollision(ctx.level, ctx.origin, { x: es.x, z: es.z }, { x: es.x + (vx / vd) * step, z: es.z + (vz / vd) * step }, { radius: cfg.radius, isDoorOpen: ctx.isDoorOpen, circles: ctx.playerBlockR !== undefined ? [{ x: ctx.playerX, z: ctx.playerZ, r: ctx.playerBlockR }] : undefined });
    es.x = moved.x;
    es.z = moved.z;
    es.moving = step > 1e-6;
    es.walkT += es.moving ? dt : 0;
}

/** Настав час програти звук пострілу (спалах ще попереду на shotSoundLeadS): повертає true один раз на кожен постріл серії. */
export function shotSoundDue(es: EnemyState, cfg: AiConfig): boolean {
    if (es.mode !== "attack" || es.sfxShots >= cfg.shotTimesS.length) {
        return false;
    }
    if (es.t + (cfg.shotSoundLeadS ?? 0) >= cfg.shotTimesS[es.sfxShots]) {
        es.sfxShots++;
        return true;
    }
    return false;
}
