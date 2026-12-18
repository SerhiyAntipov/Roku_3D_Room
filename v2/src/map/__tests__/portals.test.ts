/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { compileMap } from "../compile";
import { portalStats, spanVisibleSpaces } from "../portals";
import { buildSpaces, spaceAt } from "../spaces";
import { buildFaceGeom, makeSpanResult, MAX_IV, spanVisible } from "../spans";
import type { CompiledMap, MapJson } from "../types";

const map = compileMap(bunker1 as MapJson, { knownTextures: ["brick", "testBL", "testTR", "door", "stone", "wood"] }).map as CompiledMap;
const lv = map.levels[0];
const geom = buildFaceGeom(lv);
const sp = buildSpaces(lv, map.origin, geom);
const full = makeSpanResult(geom.count);
const part = makeSpanResult(geom.count);
const OPT = { cx: 640, fov: 700, width: 1280, near: 0.1, maxDist: 60, minPx: 0.05 };

const toMap = (r: typeof full): Map<number, number> => {
    const m = new Map<number, number>();
    for (let i = 0; i < r.count; i++) {
        m.set(r.faces[i], r.visPx[i]);
    }
    return m;
};

describe("простори й портали: той самий результат, менше роботи", () => {
    test("збігається з повним буфером перекриття (набір граней і видима ширина) на всіх прохідних клітинках", () => {
        let frames = 0;
        let setDiff = 0;
        let widthDiff = 0;
        let itemsSum = 0;
        let n = 0;
        for (let r = 0; r < lv.rows; r++) {
            for (let c = 0; c < lv.cols; c++) {
                if (lv.cells[r][c].type === "wall" || n++ % 2 !== 0) {
                    continue;
                }
                const cx = map.origin.x + c + 0.4;
                const cz = map.origin.z + (lv.rows - 1 - r) + 0.55;
                const s = spaceAt(sp, cx, cz);
                for (let deg = 0; deg < 360; deg += 9) {
                    const yaw = (deg * Math.PI) / 180;
                    spanVisible(geom, cx, cz, yaw, OPT, full);
                    spanVisibleSpaces(geom, sp, s, cx, cz, yaw, OPT, part);
                    itemsSum += portalStats.items;
                    const a = toMap(full);
                    const b = toMap(part);
                    frames++;
                    for (const [f, w] of a) {
                        const w2 = b.get(f);
                        if (w2 === undefined) {
                            setDiff++;
                        } else if (Math.abs(w - w2) > 0.5) {
                            widthDiff++;
                        }
                    }
                    for (const f of b.keys()) {
                        if (!a.has(f)) {
                            setDiff++;
                        }
                    }
                }
            }
        }
        console.log(`кадрів ${frames}: різниця наборів ${setDiff}, різниця ширини ${widthDiff}, елементів на кадр ${(itemsSum / frames).toFixed(1)}`);
        expect(frames).toBeGreaterThan(1000);
        expect(setDiff).toBe(0);
        expect(widthDiff).toBe(0);
    });

    test("видимі підінтервали не перетинаються й у межах екрана", () => {
        const cx = 23.4;
        const cz = 11.6;
        spanVisibleSpaces(geom, sp, spaceAt(sp, cx, cz), cx, cz, 0, OPT, part);
        const all: [number, number][] = [];
        for (let r = 0; r < part.count; r++) {
            for (let q = 0; q < part.ivCount[r]; q++) {
                all.push([part.ivS[r * MAX_IV + q], part.ivE[r * MAX_IV + q]]);
            }
        }
        all.sort((p, q) => p[0] - q[0]);
        for (let i = 1; i < all.length; i++) {
            expect(all[i][0]).toBeGreaterThanOrEqual(all[i - 1][1] - 1e-3);
        }
        expect(all[0][0]).toBeGreaterThanOrEqual(0);
        expect(all[all.length - 1][1]).toBeLessThanOrEqual(1280 + 1e-3);
    });
});
