/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { compileMap } from "../compile";
import { spanVisibleSpaces } from "../portals";
import { buildSpaces, spaceAt } from "../spaces";
import { buildFaceGeom, makeSpanResult, MAX_IV } from "../spans";
import { KNOWN_ITEMS } from "../../config/items";
import type { CompiledMap, MapJson } from "../types";

const map = compileMap(bunker1 as MapJson, { knownTextures: ["brick", "testBL", "testTR", "door", "stone", "wood"], knownItems: KNOWN_ITEMS }).map as CompiledMap;
const lv = map.levels[0];
const geom = buildFaceGeom(lv);
const sp = buildSpaces(lv, map.origin, geom);
const N = lv.items.length;
const half = new Float64Array(N).fill(0.21);
const active = new Uint8Array(N).fill(1);
const OPT = { cx: 640, fov: 700, width: 1280, near: 0.1, maxDist: 60, minPx: 1 };
const res = makeSpanResult(geom.count, N);

const find = (type: string, x: number, z: number): number => lv.items.findIndex(i => i.type === type && Math.abs(i.x - x) < 0.01 && Math.abs(i.z - z) < 0.01);
const run = (x: number, z: number, deg: number, extra: Partial<typeof OPT & { hidden: (f: number) => boolean }> = {}): void => {
    spanVisibleSpaces(geom, sp, spaceAt(sp, x, z), x, z, (deg * Math.PI) / 180, { ...OPT, itemHalf: half, itemActive: active, ...extra }, res);
};
const visibleWidth = (idx: number): number => {
    for (let r = 0; r < res.spriteCount; r++) {
        if (res.spriteIds[r] === idx) {
            let w = 0;
            for (let q = 0; q < res.spriteIvCount[r]; q++) {
                w += res.spriteIvE[r * MAX_IV + q] - res.spriteIvS[r * MAX_IV + q];
            }
            return w;
        }
    }
    return 0;
};

describe("призи (спрайти) у буфері перекриття", () => {
    test("предмети карти завантажені й розкладені за просторами", () => {
        expect(N).toBe(20);
        const listed = sp.itemLists.reduce((a, l) => a + l.length, 0);
        expect(listed).toBe(N);
        for (let i = 0; i < N; i++) {
            expect(sp.itemSpace[i]).toBeGreaterThanOrEqual(0);
        }
    });

    test("приз не закриває стіни: набір видимих граней із предметами збігається з набором без них", () => {
        for (const [x, z, deg] of [[4.5, 5.5, 90], [23.5, 12.5, 0], [23.5, 5.5, 0], [38.5, 18.5, 180]]) {
            run(x, z, deg);
            const a = new Set<number>();
            for (let i = 0; i < res.count; i++) {
                a.add(res.faces[i]);
            }
            spanVisibleSpaces(geom, sp, spaceAt(sp, x, z), x, z, (deg * Math.PI) / 180, OPT, res);
            expect(res.count).toBe(a.size);
            for (let i = 0; i < res.count; i++) {
                expect(a.has(res.faces[i])).toBe(true);
            }
        }
    });

    test("приз перед камерою в тій самій кімнаті видимий на всю ширину ≈ 2·0.21·700/3", () => {
        const idx = find("coin", 7.5, 5.5);
        run(4.5, 5.5, 90);
        expect(visibleWidth(idx)).toBeCloseTo((2 * 0.21 * 700) / 3, 0);
    });

    test("приз за колоною: спершу повністю закритий, при зсуві камери частково, потім видимий майже повністю", () => {
        const idx = find("coin", 20.5, 15.6); // за колоною (20,19), на лінії від (20.5, 12.5)
        run(20.5, 12.5, 0);
        expect(visibleWidth(idx)).toBe(0);
        const full = (2 * 0.21 * 700) / 3.1; // глибина 3.1 при погляді вздовж +z
        let hidden = 0;
        let partial = 0;
        let max = 0;
        for (let x = 20.5; x <= 23.3; x += 0.02) {
            run(x, 12.5, 0);
            const w = visibleWidth(idx);
            max = Math.max(max, w);
            if (w === 0) {
                hidden++;
            } else if (w > 1 && w < full * 0.9) {
                partial++;
            }
        }
        expect(hidden).toBeGreaterThan(10);
        expect(partial).toBeGreaterThan(5);
        expect(max).toBeGreaterThan(full * 0.5); // далі приз виходить за край екрана
    });

    test("за зачиненими дверима приз не видно, з відкритими крізь портал видно", () => {
        const idx = find("gem", 23.5, 9.5); // короткий коридор між K7 і центром, двері (23,25) і (23,23)
        run(23.5, 5.5, 0);
        expect(visibleWidth(idx)).toBe(0);
        const doorOf = new Map<number, string>();
        let ci = 0;
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++, ci++) {
                if (w.doors[c]) {
                    doorOf.set(ci, `${w.cellRefs[c].col},${w.cellRefs[c].row}`);
                }
            }
        }
        const open = new Set(["23,25", "23,23"]);
        run(23.5, 5.5, 0, { hidden: (f: number): boolean => open.has(doorOf.get(f) ?? "") });
        expect(visibleWidth(idx)).toBeGreaterThan(20);
    });

    test("підібраний приз (active = 0) не показується", () => {
        const idx = find("coin", 7.5, 5.5);
        active[idx] = 0;
        run(4.5, 5.5, 90);
        expect(visibleWidth(idx)).toBe(0);
        active[idx] = 1;
    });

    test("спрайти від ближнього до дальнього, інтервали в межах екрана", () => {
        run(23.5, 12.5, 0);
        let prev = -1;
        for (let r = 0; r < res.spriteCount; r++) {
            const i = res.spriteIds[r];
            const d = (lv.items[i].x - 23.5) ** 2 + (lv.items[i].z - 12.5) ** 2;
            expect(d).toBeGreaterThanOrEqual(prev - 1e-9);
            prev = d;
            for (let q = 0; q < res.spriteIvCount[r]; q++) {
                expect(res.spriteIvS[r * MAX_IV + q]).toBeGreaterThanOrEqual(0);
                expect(res.spriteIvE[r * MAX_IV + q]).toBeLessThanOrEqual(1280 + 1e-3);
            }
        }
    });
});

describe("вороги (рухомі спрайти) у буфері перекриття", () => {
    const mapE = compileMap(bunker1 as MapJson, { knownTextures: ["brick", "testBL", "testTR", "door", "stone", "wood"], knownItems: KNOWN_ITEMS, knownEnemies: ["soldier"] }).map as CompiledMap;
    const lvE = mapE.levels[0];
    const geomE = buildFaceGeom(lvE);
    const spE = buildSpaces(lvE, mapE.origin, geomE);
    const nE = lvE.enemies.length;
    const nI = lvE.items.length;
    const resE = makeSpanResult(geomE.count, nI + nE);
    const ax = Float64Array.from(lvE.enemies.map(e => e.x));
    const az = Float64Array.from(lvE.enemies.map(e => e.z));
    const ah = new Float64Array(nE).fill(0.4);
    const aa = new Uint8Array(nE).fill(1);
    const runE = (x: number, z: number, deg: number): void => {
        spanVisibleSpaces(geomE, spE, spaceAt(spE, x, z), x, z, (deg * Math.PI) / 180, {
            ...OPT,
            itemHalf: new Float64Array(nI).fill(0.21),
            itemActive: new Uint8Array(nI).fill(1),
            actorX: ax,
            actorZ: az,
            actorHalf: ah,
            actorActive: aa
        }, resE);
    };
    test("ворогів у карті 4, розкладені за просторами", () => {
        expect(nE).toBe(4);
        expect(spE.actorLists.reduce((a, l) => a + l.length, 0)).toBe(4);
    });
    test("ворог видимий у своїй кімнаті, його індекс спрайта = предмети + номер ворога; предмети мають індекси менші", () => {
        // південна зала: ворог (14.5, 5.5); камера в залі біля нього
        runE(20.5, 5.5, -90);
        const ids = Array.from(resE.spriteIds.slice(0, resE.spriteCount));
        expect(ids.some(i => i >= nI)).toBe(true);
        for (const id of ids) {
            expect(id).toBeLessThan(nI + nE);
        }
    });
    test("ворог за зачиненими дверима не видимий; після закриття спрайта (active = 0) зникає", () => {
        runE(4.5, 5.5, 90); // з казарми дивимось на схід крізь зачинені двері
        expect(Array.from(resE.spriteIds.slice(0, resE.spriteCount)).some(i => i >= nI)).toBe(false);
        runE(20.5, 5.5, -90);
        const had = Array.from(resE.spriteIds.slice(0, resE.spriteCount)).filter(i => i >= nI);
        expect(had.length).toBeGreaterThan(0);
        aa[had[0] - nI] = 0;
        runE(20.5, 5.5, -90);
        expect(Array.from(resE.spriteIds.slice(0, resE.spriteCount)).includes(had[0])).toBe(false);
        aa[had[0] - nI] = 1;
    });
});
