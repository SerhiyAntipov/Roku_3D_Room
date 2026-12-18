// Видимість через простори й портали: той самий точний буфер перекриття, але кандидати лише з простору камери та з просторів,
// видимих крізь портали (у вікні, що лишилось після ближчих граней). Закрита кімната обробляє лише себе; за зачиненими дверима
// (їх площина це грань, що закриває вікно порталу) нічого не обробляється.

import type { Spaces } from "./spaces";
import type { FaceGeom, SpanOptions, SpanResult } from "./spans";
import { MAX_IV } from "./spans";

const MAX_DEPTH = 8;
const PORTAL_NEAR = 1e-5;
const COV_MAX = 256;
const cov = new Float64Array(COV_MAX * 2);
const covTmp = new Float64Array(COV_MAX * 2);
let nk = 0;
let covered = 0;
const tmpS = new Float64Array(MAX_IV + 1);
const tmpE = new Float64Array(MAX_IV + 1);

let itId = new Int32Array(0);
let itKey = new Float64Array(0);
let itA = new Float64Array(0);
let itB = new Float64Array(0);
let itOrd = new Int32Array(0);
let itBucket = new Int32Array(0);
const bucketCount = new Int32Array(130);
let slotStamp = new Int32Array(0);
let slotIdx = new Int32Array(0);
let stamp = 0;
let top = 0;

/** Скільки елементів (граней і порталів) пройшло відбір за останній виклик: для вимірювань. */
export const portalStats = { items: 0, spaces: 0 };

let pLo = 0;
let pHi = 0;

/** Проєкція відрізка (ax, az)-(bx, bz) на екран; true, якщо є видима ширина. Результат у pLo, pHi. */
function project(ax: number, az: number, bx: number, bz: number, camX: number, camZ: number, cy: number, sy: number, o: SpanOptions, near: number): boolean {
    const dax = ax - camX;
    const daz = az - camZ;
    const dbx = bx - camX;
    const dbz = bz - camZ;
    let xa = dax * cy - daz * sy;
    let za = dax * sy + daz * cy;
    let xb = dbx * cy - dbz * sy;
    let zb = dbx * sy + dbz * cy;
    if (za < near && zb < near) {
        return false;
    }
    if (za < near) {
        const t = (near - za) / (zb - za);
        xa += (xb - xa) * t;
        za = near;
    } else if (zb < near) {
        const t = (near - zb) / (za - zb);
        xb = xb + (xa - xb) * t;
        zb = near;
    }
    const sa = o.cx + (xa / za) * o.fov;
    const sb = o.cx + (xb / zb) * o.fov;
    pLo = Math.min(sa, sb);
    pHi = Math.max(sa, sb);
    return pHi - pLo >= 1e-6 && pHi > 0 && pLo < o.width;
}

/** Підінтервали [a, b] без закритого → tmpS/tmpE; повертає (m, vis) через змінні нижче. */
let uM = 0;
let uVis = 0;
function uncovered(a: number, b: number): void {
    uM = 0;
    uVis = 0;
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
        if (cs > cur && uM < MAX_IV) {
            tmpS[uM] = cur;
            tmpE[uM] = cs;
            uM++;
            uVis += cs - cur;
        }
        cur = Math.max(cur, ce);
    }
    if (cur < b && uM < MAX_IV) {
        tmpS[uM] = cur;
        tmpE[uM] = b;
        uM++;
        uVis += b - cur;
    }
}

function insertCovered(a: number, b: number): void {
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

/** Видимість від простору камери: те саме, що spanVisible, але лише для граней досяжних просторів. */
export function spanVisibleSpaces(g: FaceGeom, sp: Spaces, camSpace: number, camX: number, camZ: number, yaw: number, o: SpanOptions, out: SpanResult): void {
    const nItems = sp.itemX.length;
    const nActors = sp.actorSpace.length;
    const cap = g.count * 3 + (nItems + nActors) * 2 + 64;
    if (itId.length < cap) {
        itId = new Int32Array(cap);
        itKey = new Float64Array(cap);
        itA = new Float64Array(cap);
        itB = new Float64Array(cap);
        itOrd = new Int32Array(cap);
        itBucket = new Int32Array(cap);
    }
    if (slotStamp.length < g.count) {
        slotStamp = new Int32Array(g.count);
        slotIdx = new Int32Array(g.count);
    }
    stamp++;
    out.spriteCount = 0;
    portalStats.items = 0;
    portalStats.spaces = 0;
    top = 0;
    nk = 0;
    covered = 0;
    out.count = 0;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const W = o.width;
    const maxD2 = o.maxDist * o.maxDist;
    const minPx = o.minPx ?? 1;

    const record = (f: number, a: number, b: number): void => {
        // додає підінтервали tmp (m штук) граней f до результату
        let r: number;
        if (slotStamp[f] === stamp) {
            r = slotIdx[f];
        } else {
            r = out.count++;
            slotStamp[f] = stamp;
            slotIdx[f] = r;
            out.faces[r] = f;
            out.sx0[r] = a;
            out.sx1[r] = b;
            out.visPx[r] = 0;
            out.ivCount[r] = 0;
        }
        for (let q = 0; q < uM && out.ivCount[r] < MAX_IV; q++) {
            const k = r * MAX_IV + out.ivCount[r];
            out.ivS[k] = tmpS[q];
            out.ivE[k] = tmpE[q];
            out.ivCount[r]++;
            out.visPx[r] += tmpE[q] - tmpS[q];
        }
    };

    const visit = (s: number, wa: number, wb: number, depth: number, from: number): void => {
        const base = top;
        let n = 0;
        const list = sp.faceLists[s];
        for (let q = 0; q < list.length; q++) {
            const f = list[q];
            const vx = camX - g.mx[f];
            const vz = camZ - g.mz[f];
            if (vx * g.nx[f] + vz * g.nz[f] <= 0) {
                continue;
            }
            const d2 = vx * vx + vz * vz;
            if (d2 > maxD2 || (o.hidden !== undefined && o.hidden(f))) {
                continue;
            }
            if (!project(g.ax[f], g.az[f], g.bx[f], g.bz[f], camX, camZ, cy, sy, o, o.near) || pHi <= wa || pLo >= wb) {
                continue;
            }
            const i = base + n++;
            itId[i] = f;
            itKey[i] = d2;
            itA[i] = pLo;
            itB[i] = pHi;
        }
        const ports = sp.portals[s];
        if (depth < MAX_DEPTH) {
            for (let j = 0; j < ports.length; j++) {
                const p = ports[j];
                if (p.to === from) {
                    continue;
                }
                // портал відсікаємо майже нульовою відстанню, не площиною near: біля самого проходу вікно має бути весь екран, інакше
                // на 2-3 кадри при вході в простір зникає сусідній простір (моргання)
                if (!project(p.ax, p.az, p.bx, p.bz, camX, camZ, cy, sy, o, PORTAL_NEAR) || pHi <= wa || pLo >= wb) {
                    const ex = p.bx - p.ax;
                    const ez = p.bz - p.az;
                    const t = Math.min(1, Math.max(0, ((camX - p.ax) * ex + (camZ - p.az) * ez) / (ex * ex + ez * ez)));
                    const qx = camX - (p.ax + ex * t);
                    const qz = camZ - (p.az + ez * t);
                    if (qx * qx + qz * qz > 1e-6) {
                        continue;
                    }
                    pLo = wa; // камера практично на самій межі порталу: вікно весь екран

                    pHi = wb;
                }
                const dx = camX - p.mx;
                const dz = camZ - p.mz;
                const i = base + n++;
                itId[i] = -(j + 1);
                itKey[i] = dx * dx + dz * dz;
                itA[i] = pLo;
                itB[i] = pHi;
            }
        }
        portalStats.items += n;
        portalStats.spaces++;
        // предмети цього простору: інтервал за проєкцією центру ± півширина; як і грані, відсортовані за відстанню, але закриття не додають
        // (спрайт прозорий по краях), лише обрізаються тим, що ближче
        const its = sp.itemLists[s];
        if (o.itemHalf !== undefined) {
            for (let q = 0; q < its.length; q++) {
                const it = its[q];
                if (o.itemActive !== undefined && o.itemActive[it] === 0) {
                    continue;
                }
                const dx = sp.itemX[it] - camX;
                const dz = sp.itemZ[it] - camZ;
                const zs = dx * sy + dz * cy;
                const d2 = dx * dx + dz * dz;
                if (zs < o.near || d2 > maxD2) {
                    continue;
                }
                const sxc = o.cx + ((dx * cy - dz * sy) / zs) * o.fov;
                const hw = (o.itemHalf[it] / zs) * o.fov;
                if (sxc + hw <= wa || sxc - hw >= wb) {
                    continue;
                }
                const i = base + n++;
                itId[i] = g.count + it;
                itKey[i] = d2;
                itA[i] = sxc - hw;
                itB[i] = sxc + hw;
            }
        }
        // вороги цього простору (динамічний список): так само спрайти, індекс = кількість предметів + індекс ворога
        const acts = sp.actorLists[s];
        if (o.actorX !== undefined && o.actorZ !== undefined && o.actorHalf !== undefined) {
            for (let q = 0; q < acts.length; q++) {
                const ac = acts[q];
                if (o.actorActive !== undefined && o.actorActive[ac] === 0) {
                    continue;
                }
                const dx = o.actorX[ac] - camX;
                const dz = o.actorZ[ac] - camZ;
                const zs = dx * sy + dz * cy;
                const d2 = dx * dx + dz * dz;
                if (zs < o.near || d2 > maxD2) {
                    continue;
                }
                const sxc = o.cx + ((dx * cy - dz * sy) / zs) * o.fov;
                const hw = (o.actorHalf[ac] / zs) * o.fov;
                if (sxc + hw <= wa || sxc - hw >= wb) {
                    continue;
                }
                const i = base + n++;
                itId[i] = g.count + nItems + ac;
                itKey[i] = d2;
                itA[i] = sxc - hw;
                itB[i] = sxc + hw;
            }
        }
        // сортування за відстанню: відра по 0.5 клітинки, потім догладка
        bucketCount.fill(0);
        for (let i = 0; i < n; i++) {
            const b = Math.min(127, Math.floor(Math.sqrt(itKey[base + i]) * 2));
            itBucket[base + i] = b;
            bucketCount[b + 1]++;
        }
        for (let b = 1; b <= 128; b++) {
            bucketCount[b] += bucketCount[b - 1];
        }
        for (let i = 0; i < n; i++) {
            itOrd[base + bucketCount[itBucket[base + i]]++] = i;
        }
        for (let i = 1; i < n; i++) {
            const oi = itOrd[base + i];
            const di = itKey[base + oi];
            let j = i - 1;
            while (j >= 0 && itKey[base + itOrd[base + j]] > di) {
                itOrd[base + j + 1] = itOrd[base + j];
                j--;
            }
            itOrd[base + j + 1] = oi;
        }
        top = base + n;
        for (let oi = 0; oi < n && covered < W - 1e-6; oi++) {
            const i = base + itOrd[base + oi];
            const a = Math.max(itA[i], wa, 0);
            const b = Math.min(itB[i], wb, W);
            if (a >= b) {
                continue;
            }
            uncovered(a, b);
            if (itId[i] >= g.count) {
                // спрайт: видимі підінтервали без додавання до закритого
                if (uVis > 1e-6 && out.spriteCount < out.spriteIds.length) {
                    const r = out.spriteCount++;
                    out.spriteIds[r] = itId[i] - g.count;
                    out.spriteSx0[r] = itA[i];
                    out.spriteSx1[r] = itB[i];
                    out.spriteIvCount[r] = uM;
                    for (let q = 0; q < uM; q++) {
                        out.spriteIvS[r * MAX_IV + q] = tmpS[q];
                        out.spriteIvE[r * MAX_IV + q] = tmpE[q];
                    }
                }
            } else if (itId[i] >= 0) {
                if (uVis > 1e-6) {
                    record(itId[i], a, b);
                    insertCovered(a, b);
                }
            } else if (uVis >= minPx * 0.05 && uM > 0) {
                const hs = tmpS[0];
                const he = tmpE[uM - 1];
                const j = -itId[i] - 1;
                visit(ports[j].to, hs, he, depth + 1, s);
            }
        }
        top = base;
    };

    if (camSpace >= 0) {
        visit(camSpace, 0, W, 0, -1);
    }
    // залишаємо грані з видимою шириною не менше minPx (зберігаючи порядок)
    let w = 0;
    for (let r = 0; r < out.count; r++) {
        if (out.visPx[r] >= minPx) {
            if (w !== r) {
                out.faces[w] = out.faces[r];
                out.sx0[w] = out.sx0[r];
                out.sx1[w] = out.sx1[r];
                out.visPx[w] = out.visPx[r];
                out.ivCount[w] = out.ivCount[r];
                for (let q = 0; q < out.ivCount[r]; q++) {
                    out.ivS[w * MAX_IV + q] = out.ivS[r * MAX_IV + q];
                    out.ivE[w * MAX_IV + q] = out.ivE[r * MAX_IV + q];
                }
            }
            w++;
        }
    }
    out.count = w;
}
