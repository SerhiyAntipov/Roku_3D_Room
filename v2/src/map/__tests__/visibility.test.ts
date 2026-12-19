/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import corridor1 from "./fixtures/corridor1.json";
import { compileMap } from "../compile";
import { buildFaceIndex, castVisibleFaces } from "../visibility";
import type { CompiledMap, MapJson } from "../types";

const KNOWN = ["brick", "testBL", "testTR", "door", "stone", "wood"];
const corridor = compileMap(corridor1 as MapJson, { knownTextures: KNOWN }).map as CompiledMap;
const bunker = compileMap(bunker1 as MapJson, { knownTextures: KNOWN }).map as CompiledMap;
const OPTS = { rays: 120, halfTan: 640 / 700, maxDist: 80 };

const count = (a: Uint8Array): number => a.reduce((s, v) => s + v, 0);

describe("індекс граней", () => {
    test("кількість граней збігається з сумою комірок стін", () => {
        const lv = bunker.levels[0];
        expect(buildFaceIndex(lv).count).toBe(lv.walls.reduce((a, w) => a + w.cells, 0));
    });
});

describe("коридор: що видно", () => {
    const lv = corridor.levels[0];
    const idx = buildFaceIndex(lv);
    const cast = (x: number, z: number, yaw: number, open?: (c: number, r: number) => boolean): Uint8Array =>
        castVisibleFaces(lv, corridor.origin, idx, x, z, yaw, { ...OPTS, isDoorOpen: open });

    test("із початку вперед видно торцеву стіну й бічні, не стіну за спиною", () => {
        const v = cast(-0.5, 2, 0);
        expect(count(v)).toBeGreaterThan(10);
        expect(count(v)).toBeLessThan(idx.count);
        // кожна позначена грань лежить попереду камери
        let ci = 0;
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++, ci++) {
                if (v[ci] === 1) {
                    const mz = w.az + ((w.bz - w.az) * (c + 0.5)) / w.cells;
                    expect(mz).toBeGreaterThanOrEqual(2 - 1 - 1e-6); // сусідня грань на комірку позаду допускається
                }
            }
        }
    });

    test("повнота: усі грані попереду, звернені до камери, видно (немає дірок на відстані)", () => {
        for (const [cx, cz] of [[-0.5, 1.2], [0.4, 1.2], [-0.5, 3]]) {
            const v = cast(cx, cz, 0);
            let ci = 0;
            let missing = 0;
            for (const w of lv.walls) {
                for (let c = 0; c < w.cells; c++, ci++) {
                    const t = (c + 0.5) / w.cells;
                    const mx = w.ax + (w.bx - w.ax) * t;
                    const mz = w.az + (w.bz - w.az) * t;
                    const facing = (cx - mx) * w.nx + (cz - mz) * w.nz > 0;
                    if (facing && mz > cz + 0.5 && mz <= 12 + 1e-9 && Math.abs(mx) <= 1 + 1e-9 && v[ci] === 0) { // лише коридор: ніші за площинами дверей приховані
                        missing++;
                        console.log(`пропущено з (${cx},${cz}): грань (${mx.toFixed(2)},${mz.toFixed(2)}) n=(${w.nx},${w.nz})`);
                    }
                }
            }
            expect(missing).toBe(0);
        }
    });

    test("позначені грані звернені нормаллю до камери", () => {
        const v = cast(-0.5, 6, 0);
        let ci = 0;
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++, ci++) {
                if (v[ci] === 1) {
                    const t = (c + 0.5) / w.cells;
                    const mx = w.ax + (w.bx - w.ax) * t;
                    const mz = w.az + (w.bz - w.az) * t;
                    expect((-0.5 - mx) * w.nx + (6 - mz) * w.nz).toBeGreaterThan(0);
                }
            }
        }
    });

    test("повернувшись спиною до торця, торцева стіна не видна", () => {
        const front = cast(-0.5, 6, 0);
        const back = cast(-0.5, 6, Math.PI);
        let ci = 0;
        let endFront = 0;
        let endBack = 0;
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++, ci++) {
                if (w.az > 11.9 && w.bz > 11.9) {
                    endFront += front[ci];
                    endBack += back[ci];
                }
            }
        }
        expect(endFront).toBeGreaterThan(0);
        expect(endBack).toBe(0);
    });

    test("відкриті двері в торці змінюють набір видимих граней (видно нішу)", () => {
        const closed = cast(-0.5, 6, 0);
        const doorCell = lv.doors.find(d => d.z > 12)!;
        const opened = cast(-0.5, 6, 0, (c, r) => c === doorCell.col && r === doorCell.row);
        expect(Array.from(opened)).not.toEqual(Array.from(closed));
    });
});

describe("двері на межі комірки: площина, ніша", () => {
    const lv = corridor.levels[0];
    const idx = buildFaceIndex(lv);
    const doorCell = lv.doors.find(d => d.z > 12)!; // торцеві двері, площина на межі z = 12 (edge S)
    const faceOf = (nz: number): number => {
        let ci = 0;
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++, ci++) {
                if (w.cellRefs[c].col === doorCell.col && w.cellRefs[c].row === doorCell.row && w.doors[c] && w.nz === nz) {
                    return ci;
                }
            }
        }
        return -1;
    };
    const backWall = (): number => {
        let ci = 0;
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++, ci++) {
                if (w.nz === -1 && w.az === 13 && w.ax <= -0.5 && w.bx >= -0.5 && !w.doors[c]) {
                    return ci;
                }
            }
        }
        return -1;
    };
    const open = (c: number, r: number): boolean => c === doorCell.col && r === doorCell.row;

    test("із коридору зачинені двері видно, ніша за ними (задня стінка) ні", () => {
        const v = castVisibleFaces(lv, corridor.origin, idx, -0.5, 6, 0, OPTS);
        expect(faceOf(-1)).toBeGreaterThanOrEqual(0);
        expect(v[faceOf(-1)]).toBe(1);
        expect(v[backWall()]).toBe(0);
    });

    test("відкриті двері: площина зникає, видно задню стінку ніші", () => {
        const v = castVisibleFaces(lv, corridor.origin, idx, -0.5, 6, 0, { ...OPTS, isDoorOpen: open });
        expect(v[backWall()]).toBe(1);
    });

    test("зсередини ніші бачимо внутрішню грань площини, а коридор за нею ні", () => {
        const v = castVisibleFaces(lv, corridor.origin, idx, -0.5, 12.5, Math.PI, OPTS);
        expect(v[faceOf(1)]).toBe(1);
        expect(count(v)).toBeLessThan(10);
    });
});

describe("грані за зачиненими дверима не позначаються (знімок: x 7.0, z 6.4, yaw -48, двері 11)", () => {
    const lv = bunker.levels[0];
    const idx = buildFaceIndex(lv);
    // двері 11: клітинка x 5..6, z 10..11, edge N (площина z = 11); за ними коридор: стіни x = 5 і x = 6 при z 11..12
    test("стіна коридору за дверима (x = 5, z 11..12) невидима, стінка ніші (z 10..11) видима", () => {
        const v = castVisibleFaces(lv, bunker.origin, idx, 7.0, 6.4, (-48 * Math.PI) / 180, { rays: 120, halfTan: 640 / 700, maxDist: 60 });
        let behind = 0;
        let jamb = 0;
        let ci = 0;
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++, ci++) {
                const t = (c + 0.5) / w.cells;
                const mx = w.ax + (w.bx - w.ax) * t;
                const mz = w.az + (w.bz - w.az) * t;
                if (w.nx === 1 && Math.abs(mx - 5) < 1e-9 && mz > 11 && mz < 12 && v[ci] === 1) {
                    behind++;
                }
                if (w.nx === 1 && Math.abs(mx - 5) < 1e-9 && mz > 10 && mz < 11 && v[ci] === 1) {
                    jamb++;
                }
            }
        }
        expect(jamb).toBe(1);
        expect(behind).toBe(0);
    });
});

describe("двері врівень зі стіною: ніша за площиною не видна ззовні (знімок: x 23.1, z 29.1, yaw 530, двері 3)", () => {
    const lv = bunker.levels[0];
    const idx = buildFaceIndex(lv);
    const door = lv.doors.find(d => Math.abs(d.x - 23.5) < 1e-9 && d.z > 24 && d.z < 27)!; // клітинка x 23..24, z 25..26, edge N (площина z = 26)
    const jambs = (v: Uint8Array): number => {
        let n = 0;
        let ci = 0;
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++, ci++) {
                const ref = w.cellRefs[c];
                const t = (c + 0.5) / w.cells;
                const mz = w.az + (w.bz - w.az) * t;
                // стінки проєму: нормаль ±x на лініях x = 23 та x = 24 у проміжку z 25..26
                if (!w.doors[c] && w.nz === 0 && mz > door.z - 0.5 && mz < door.z + 0.5 && Math.abs(ref.row - door.row) <= 0 && Math.abs(ref.col - door.col) === 1 && v[ci] === 1) {
                    n++;
                }
            }
        }
        return n;
    };
    test("ззовні (з зали) бічні стінки проєму не позначаються", () => {
        expect(door).toBeDefined();
        const v = castVisibleFaces(lv, bunker.origin, idx, 23.1, 29.1, (530 * Math.PI) / 180, { rays: 120, halfTan: 640 / 700, maxDist: 60 });
        expect(jambs(v)).toBe(0);
    });
    test("зсередини проєму (з боку ніші) вони позначаються", () => {
        const v = castVisibleFaces(lv, bunker.origin, idx, 23.5, 25.2, (0 * Math.PI) / 180, { rays: 120, halfTan: 640 / 700, maxDist: 60 });
        expect(jambs(v)).toBeGreaterThan(0);
    });
});

describe("грані за колоною не позначаються (знімок: x 23.11, z 11.69, yaw -1.9, центральна зала)", () => {
    const lv = bunker.levels[0];
    const idx = buildFaceIndex(lv);
    // відкриті двері зі знімка: (23,25), (23,23), (10,28), (13,28)
    const open = (c: number, r: number): boolean => (c === 23 && (r === 25 || r === 23)) || (r === 28 && (c === 10 || c === 13));
    const marked = (v: Uint8Array, col: number, row: number, nz: number): boolean => {
        let ci = 0;
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++, ci++) {
                if (w.cellRefs[c].col === col && w.cellRefs[c].row === row && w.nz === nz && w.nx === 0 && v[ci] === 1) {
                    return true;
                }
            }
        }
        return false;
    };
    test("лівий орієнтир (19,10) повністю закритий колоною й не позначається, правий (28,10) частково видно збоку від колони", () => {
        for (const rays of [120, 3000]) {
            const v = castVisibleFaces(lv, bunker.origin, idx, 23.11, 11.69, (-1.9 * Math.PI) / 180, { rays, halfTan: 640 / 700, maxDist: 60, isDoorOpen: open });
            expect(marked(v, 19, 10, -1)).toBe(false);
            expect(marked(v, 28, 10, -1)).toBe(true); // просвіток ≈0.4 клітинки поруч із колоною
        }
    });
});

describe("bunker1: видимість обмежена тим, що видно", () => {
    const lv = bunker.levels[0];
    const idx = buildFaceIndex(lv);
    test("зі старту в казармі видно малу частку граней карти", () => {
        const v = castVisibleFaces(lv, bunker.origin, idx, lv.start!.x, lv.start!.z, (lv.start!.yawDeg * Math.PI) / 180, OPTS);
        console.log(`bunker1 зі старту: видимих граней ${count(v)} з ${idx.count}`);
        expect(count(v)).toBeGreaterThan(0);
        expect(count(v)).toBeLessThan(idx.count * 0.25);
    });
    test("кількість граней не залежить від поворотів: у будь-якому напрямку не більше за ліміт кадру", () => {
        let max = 0;
        for (let a = 0; a < 360; a += 15) {
            const v = castVisibleFaces(lv, bunker.origin, idx, lv.start!.x, lv.start!.z, (a * Math.PI) / 180, OPTS);
            max = Math.max(max, count(v));
        }
        console.log(`bunker1 зі старту, максимум за 24 напрямки: ${max} граней`);
        expect(max).toBeLessThan(idx.count * 0.25);
    });
});
