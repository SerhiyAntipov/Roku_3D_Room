/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { compileMap } from "../compile";
import { buildFaceIndex, castVisibleFaces } from "../visibility";
import { buildFaceGeom, makeSpanResult, MAX_IV, spanVisible } from "../spans";
import type { CompiledMap, MapJson } from "../types";

const map = compileMap(bunker1 as MapJson, { knownTextures: ["brick", "testBL", "testTR", "door", "stone", "wood"] }).map as CompiledMap;
const lv = map.levels[0];
const idx = buildFaceIndex(lv);
const geom = buildFaceGeom(lv);
const res = makeSpanResult(geom.count);

describe("буфер перекриття (spans): точна видимість", () => {
    test("збігається з еталоном (промінь на піксель ×2, без евристик) у кожній 3-й прохідній клітинці й кожних 7°", () => {
        let frames = 0;
        let missed = 0; // видима еталоном грань, якої немає в spans
        let extra = 0; // грань шириною від 1.5 px у spans, якої немає в еталоні
        let n = 0;
        for (let r = 0; r < lv.rows; r++) {
            for (let c = 0; c < lv.cols; c++) {
                if (lv.cells[r][c].type === "wall" || (n++ % 3) !== 0) {
                    continue;
                }
                const cx = map.origin.x + c + 0.3;
                const cz = map.origin.z + (lv.rows - 1 - r) + 0.6;
                for (let deg = 0; deg < 360; deg += 7) {
                    const yaw = (deg * Math.PI) / 180;
                    const truth = castVisibleFaces(lv, map.origin, idx, cx, cz, yaw, { rays: 2560, halfTan: 640 / 700, maxDist: 60, heuristics: false });
                    spanVisible(geom, cx, cz, yaw, { cx: 640, fov: 700, width: 1280, near: 0.1, maxDist: 60, minPx: 0.05 }, res);
                    const span = new Uint8Array(geom.count);
                    const wide = new Uint8Array(geom.count);
                    for (let i = 0; i < res.count; i++) {
                        span[res.faces[i]] = 1;
                        wide[res.faces[i]] = res.visPx[i] >= 1.5 ? 1 : 0;
                    }
                    frames++;
                    for (let i = 0; i < geom.count; i++) {
                        if (truth[i] === 1 && span[i] === 0) {
                            missed++;
                        }
                        if (wide[i] === 1 && truth[i] === 0) {
                            extra++;
                        }
                    }
                }
            }
        }
        expect(frames).toBeGreaterThan(1000);
        expect(missed).toBe(0);
        expect(extra).toBe(0);
    });

    test("видимі грані йдуть від ближньої до дальньої, видима ширина не більша за екранну", () => {
        spanVisible(geom, 23.11, 11.69, (-1.9 * Math.PI) / 180, { cx: 640, fov: 700, width: 1280, near: 0.1, maxDist: 60 }, res);
        expect(res.count).toBeGreaterThan(5);
        let total = 0;
        for (let i = 0; i < res.count; i++) {
            total += res.visPx[i];
            expect(res.visPx[i]).toBeGreaterThanOrEqual(1);
            if (i > 0) {
                const a = res.faces[i - 1];
                const b = res.faces[i];
                const da = (geom.mx[a] - 23.11) ** 2 + (geom.mz[a] - 11.69) ** 2;
                const db = (geom.mx[b] - 23.11) ** 2 + (geom.mz[b] - 11.69) ** 2;
                expect(db).toBeGreaterThanOrEqual(da);
            }
        }
        expect(total).toBeLessThanOrEqual(1280 + 1e-3);
    });

    test("видимі підінтервали: сума = видима ширина, у межах грані, між гранями не перетинаються", () => {
        for (const [x, z, deg] of [[23.11, 11.69, -1.9], [23.51, 11.39, -13.8], [5.2, 7.01, -97.5], [40.5, 20.1, -145]]) {
            spanVisible(geom, x, z, (deg * Math.PI) / 180, { cx: 640, fov: 700, width: 1280, near: 0.1, maxDist: 60 }, res);
            const all: [number, number][] = [];
            for (let r = 0; r < res.count; r++) {
                let sum = 0;
                for (let q = 0; q < res.ivCount[r]; q++) {
                    const a = res.ivS[r * MAX_IV + q];
                    const b = res.ivE[r * MAX_IV + q];
                    expect(b).toBeGreaterThan(a);
                    expect(a).toBeGreaterThanOrEqual(Math.max(0, res.sx0[r]) - 1e-3);
                    expect(b).toBeLessThanOrEqual(Math.min(1280, res.sx1[r]) + 1e-3);
                    sum += b - a;
                    all.push([a, b]);
                }
                expect(sum).toBeCloseTo(res.visPx[r], 3);
            }
            all.sort((p, q) => p[0] - q[0]);
            for (let i = 1; i < all.length; i++) {
                expect(all[i][0]).toBeGreaterThanOrEqual(all[i - 1][1] - 1e-3);
            }
        }
    });

    test("колона закриває стіну за собою: лівий орієнтир (19,10) не серед видимих, закритий-за-колоною блок не потрапляє", () => {
        spanVisible(geom, 23.11, 11.69, (-1.9 * Math.PI) / 180, { cx: 640, fov: 700, width: 1280, near: 0.1, maxDist: 60 }, res);
        const visible = new Set<number>();
        for (let i = 0; i < res.count; i++) {
            visible.add(res.faces[i]);
        }
        let landmark = -1;
        let ci = 0;
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++, ci++) {
                if (w.cellRefs[c].col === 19 && w.cellRefs[c].row === 10 && w.nz === -1) {
                    landmark = ci;
                }
            }
        }
        expect(landmark).toBeGreaterThanOrEqual(0);
        expect(visible.has(landmark)).toBe(false);
    });
});
