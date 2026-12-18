// ПРОТОТИП: точна видимість стін одновимірним буфером перекриття (як solid-seg clipping у Doom).
// Грані (одинична довжина, вертикальні, однієї висоти) відсортовані від ближньої до дальньої; кожна проектується в інтервал
// екранних x, від нього віднімаються вже закриті ближчими гранями інтервали. Що лишилось видимим, те й малюється.
// Без променів, без евристик, без шарів: на екрані кожен x належить рівно одній грані, тож порядок малювання не потрібен.

import type { CompiledLevel } from "./types";

export interface FaceGeom {
    count: number;
    ax: Float64Array;
    az: Float64Array;
    bx: Float64Array;
    bz: Float64Array;
    mx: Float64Array; // центр грані
    mz: Float64Array;
    nx: Int8Array;
    nz: Int8Array;
}

/** Геометрія граней у тому ж порядку, що й buildFaceIndex (стіни за порядком, комірки від A до B). */
export function buildFaceGeom(level: CompiledLevel): FaceGeom {
    let n = 0;
    for (const w of level.walls) {
        n += w.cells;
    }
    const g: FaceGeom = {
        count: n,
        ax: new Float64Array(n),
        az: new Float64Array(n),
        bx: new Float64Array(n),
        bz: new Float64Array(n),
        mx: new Float64Array(n),
        mz: new Float64Array(n),
        nx: new Int8Array(n),
        nz: new Int8Array(n)
    };
    let i = 0;
    for (const w of level.walls) {
        for (let c = 0; c < w.cells; c++, i++) {
            const t0 = c / w.cells;
            const t1 = (c + 1) / w.cells;
            g.ax[i] = w.ax + (w.bx - w.ax) * t0;
            g.az[i] = w.az + (w.bz - w.az) * t0;
            g.bx[i] = w.ax + (w.bx - w.ax) * t1;
            g.bz[i] = w.az + (w.bz - w.az) * t1;
            g.mx[i] = (g.ax[i] + g.bx[i]) / 2;
            g.mz[i] = (g.az[i] + g.bz[i]) / 2;
            g.nx[i] = Math.round(w.nx);
            g.nz[i] = Math.round(w.nz);
        }
    }
    return g;
}

export interface SpanOptions {
    /** Півширина екрана у пікселях і фокус (px), як у рендері: sx = CX + x / z * fov. */
    cx: number;
    fov: number;
    width: number;
    near: number;
    maxDist: number;
    /** Мінімальна видима ширина, px, щоб грань вважалась видимою. */
    minPx?: number;
    /** Грані, які не існують зараз (відкриті двері). */
    hidden?: (face: number) => boolean;
    /** Предмети: півширина у світових одиницях і ознака «лежить» (1) чи підібраний (0); індекс = індекс предмета в рівні. */
    itemHalf?: Float64Array;
    itemActive?: Uint8Array;
    /** Вороги (рухомі спрайти): положення, півширина, ознака «існує»; індекс спрайта в результаті = кількість предметів + індекс ворога. */
    actorX?: Float64Array;
    actorZ?: Float64Array;
    actorHalf?: Float64Array;
    actorActive?: Uint8Array;
}

export interface SpanResult {
    /** Видимі грані від ближньої до дальньої. */
    faces: Int32Array;
    count: number;
    /** Екранний інтервал грані (повний, до обрізання екраном) і видима ширина. */
    sx0: Float32Array;
    sx1: Float32Array;
    visPx: Float32Array;
    /** Видимі підінтервали екранних x грані r: ivS/ivE[r * MAX_IV .. r * MAX_IV + ivCount[r]). Інтервали різних граней не перетинаються. */
    ivCount: Uint8Array;
    ivS: Float32Array;
    ivE: Float32Array;
    /** Видимі предмети (спрайти) від ближнього до дальнього: індекс предмета, екранний інтервал, видимі підінтервали (не закриті ближчими гранями). */
    spriteCount: number;
    spriteIds: Int32Array;
    spriteSx0: Float32Array;
    spriteSx1: Float32Array;
    spriteIvCount: Uint8Array;
    spriteIvS: Float32Array;
    spriteIvE: Float32Array;
}

/** Найбільше видимих підінтервалів на грань (колони перед стіною дають кілька). */
export const MAX_IV = 6;

export function makeSpanResult(n: number, nSprites = 0): SpanResult {
    return {
        faces: new Int32Array(n),
        count: 0,
        sx0: new Float32Array(n),
        sx1: new Float32Array(n),
        visPx: new Float32Array(n),
        ivCount: new Uint8Array(n),
        ivS: new Float32Array(n * MAX_IV),
        ivE: new Float32Array(n * MAX_IV),
        spriteCount: 0,
        spriteIds: new Int32Array(nSprites),
        spriteSx0: new Float32Array(nSprites),
        spriteSx1: new Float32Array(nSprites),
        spriteIvCount: new Uint8Array(nSprites),
        spriteIvS: new Float32Array(nSprites * MAX_IV),
        spriteIvE: new Float32Array(nSprites * MAX_IV)
    };
}

// робочі буфери (без виділення пам'яті щокадру)
let candIdx = new Int32Array(0);
let candDist = new Float64Array(0);
let candA = new Float64Array(0);
let candB = new Float64Array(0);
let candBucket = new Int32Array(0);
let order = new Int32Array(0);
const bucketCount = new Int32Array(130);
const COV_MAX = 256;
const cov = new Float64Array(COV_MAX * 2);
const covTmp = new Float64Array(COV_MAX * 2);
const tmpS = new Float64Array(MAX_IV + 1);
const tmpE = new Float64Array(MAX_IV + 1);

export function spanVisible(g: FaceGeom, camX: number, camZ: number, yaw: number, o: SpanOptions, out: SpanResult): void {
    if (candIdx.length < g.count) {
        candIdx = new Int32Array(g.count);
        candDist = new Float64Array(g.count);
        candA = new Float64Array(g.count);
        candB = new Float64Array(g.count);
        candBucket = new Int32Array(g.count);
        order = new Int32Array(g.count);
    }
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const minPx = o.minPx ?? 1;
    const maxD2 = o.maxDist * o.maxDist;
    const W = o.width;
    let nc = 0;
    // 1. кандидати: звернені до камери, у межах відстані, проєкція перетинає екран
    for (let f = 0; f < g.count; f++) {
        const vx = camX - g.mx[f];
        const vz = camZ - g.mz[f];
        if (vx * g.nx[f] + vz * g.nz[f] <= 0) {
            continue; // задня сторона
        }
        const d2 = vx * vx + vz * vz;
        if (d2 > maxD2) {
            continue;
        }
        if (o.hidden !== undefined && o.hidden(f)) {
            continue;
        }
        let dax = g.ax[f] - camX;
        let daz = g.az[f] - camZ;
        let dbx = g.bx[f] - camX;
        let dbz = g.bz[f] - camZ;
        let xa = dax * cy - daz * sy;
        let za = dax * sy + daz * cy;
        let xb = dbx * cy - dbz * sy;
        let zb = dbx * sy + dbz * cy;
        if (za < o.near && zb < o.near) {
            continue;
        }
        if (za < o.near) {
            const t = (o.near - za) / (zb - za);
            xa += (xb - xa) * t;
            za = o.near;
        } else if (zb < o.near) {
            const t = (o.near - zb) / (za - zb);
            xb = xb + (xa - xb) * t;
            zb = o.near;
        }
        const sa = o.cx + (xa / za) * o.fov;
        const sb = o.cx + (xb / zb) * o.fov;
        const lo = Math.min(sa, sb);
        const hi = Math.max(sa, sb);
        if (hi <= 0 || lo >= W || hi - lo < 1e-6) {
            continue;
        }
        candIdx[nc] = f;
        candDist[nc] = d2;
        candA[nc] = lo;
        candB[nc] = hi;
        nc++;
    }
    // 2. сортування за відстанню: спершу відра по 0.5 клітинки (лінійно), потім догладка вставками (майже відсортовано)
    const B = 128;
    bucketCount.fill(0);
    for (let i = 0; i < nc; i++) {
        const b = Math.min(B - 1, Math.floor(Math.sqrt(candDist[i]) * 2));
        candBucket[i] = b;
        bucketCount[b + 1]++;
    }
    for (let b = 1; b <= B; b++) {
        bucketCount[b] += bucketCount[b - 1];
    }
    for (let i = 0; i < nc; i++) {
        order[bucketCount[candBucket[i]]++] = i;
    }
    for (let i = 1; i < nc; i++) {
        const oi = order[i];
        const di = candDist[oi];
        let j = i - 1;
        while (j >= 0 && candDist[order[j]] > di) {
            order[j + 1] = order[j];
            j--;
        }
        order[j + 1] = oi;
    }
    // 3. від ближньої до дальньої: віднімаємо закрите, додаємо до закритого
    let nk = 0; // кількість закритих інтервалів
    let covered = 0;
    out.count = 0;
    out.spriteCount = 0;
    for (let oi = 0; oi < nc && covered < W - 1e-6; oi++) {
        const i = order[oi];
        const a = Math.max(0, candA[i]);
        const b = Math.min(W, candB[i]);
        // видимі підінтервали [a, b] без уже закритих; vis їхня сумарна ширина
        let vis = 0;
        let m = 0;
        let cur = a;
        for (let k = 0; k < nk && cur < b; k++) {
            const cs = cov[2 * k];
            const ce = cov[2 * k + 1];
            if (ce <= cur) {
                continue;
            }
            if (cs >= b) {
                break;
            }
            if (cs > cur && m < MAX_IV) {
                tmpS[m] = cur;
                tmpE[m] = cs;
                m++;
                vis += cs - cur;
            }
            cur = Math.max(cur, ce);
        }
        if (cur < b && m < MAX_IV) {
            tmpS[m] = cur;
            tmpE[m] = b;
            m++;
            vis += b - cur;
        }
        if (vis >= minPx) {
            const r = out.count++;
            out.faces[r] = candIdx[i];
            out.sx0[r] = candA[i];
            out.sx1[r] = candB[i];
            out.visPx[r] = vis;
            out.ivCount[r] = m;
            for (let q = 0; q < m; q++) {
                out.ivS[r * MAX_IV + q] = tmpS[q];
                out.ivE[r * MAX_IV + q] = tmpE[q];
            }
        }
        if (vis > 1e-6) {
            // злиття [a, b] у закриті інтервали
            let m = 0;
            let ns = a;
            let ne = b;
            let placed = false;
            for (let k = 0; k < nk; k++) {
                const s = cov[2 * k];
                const e = cov[2 * k + 1];
                if (e < ns) {
                    covTmp[2 * m] = s;
                    covTmp[2 * m + 1] = e;
                    m++;
                } else if (s > ne) {
                    if (!placed) {
                        covTmp[2 * m] = ns;
                        covTmp[2 * m + 1] = ne;
                        m++;
                        placed = true;
                    }
                    covTmp[2 * m] = s;
                    covTmp[2 * m + 1] = e;
                    m++;
                } else {
                    ns = Math.min(ns, s);
                    ne = Math.max(ne, e);
                }
            }
            if (!placed) {
                covTmp[2 * m] = ns;
                covTmp[2 * m + 1] = ne;
                m++;
            }
            nk = Math.min(m, COV_MAX);
            covered = 0;
            for (let k = 0; k < nk; k++) {
                cov[2 * k] = covTmp[2 * k];
                cov[2 * k + 1] = covTmp[2 * k + 1];
                covered += cov[2 * k + 1] - cov[2 * k];
            }
        }
    }
}
