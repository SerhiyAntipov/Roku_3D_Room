/// <reference types="jest" />
import corridor1 from "../data/corridor1.json";
import { cellAt, compileMap, isWalkableAt } from "../compile";
import type { CompiledLevel, MapJson } from "../types";

const KNOWN = ["brick", "testBL", "testTR", "door"];

const base = (rows: string[], extra: Partial<MapJson> = {}): MapJson => ({
    name: "t",
    version: 1,
    heightCells: 2,
    legend: {
        "#": { wall: "brick" },
        D: { door: "door" },
        ".": { floor: true },
        S: { start: true, yawDeg: 90 }
    },
    levels: [{ name: "l0", rows }],
    ...extra
});

describe("compileMap: коридор (перша карта)", () => {
    const res = compileMap(corridor1 as MapJson, { knownTextures: KNOWN });

    test("компілюється без помилок і попереджень", () => {
        expect(res.issues).toEqual([]);
        expect(res.map).toBeDefined();
    });

    const map = res.map!;
    const lv = map.levels[0];

    test("висота кімнати й межі збігаються зі старим жорстко заданим коридором", () => {
        expect(map.heightCells).toBe(2);
        expect(lv.bounds).toEqual({ minX: -1, maxX: 1, minZ: 0, maxZ: 12 });
    });

    test("старт у центрі першої комірки, погляд уздовж +z", () => {
        expect(lv.start).toEqual({ x: -0.5, z: 0.5, yawDeg: 0 });
    });

    test("чотири відрізки: ліва 12, права 12, торцева 2, вхідна 2 комірки", () => {
        expect(lv.walls).toHaveLength(4);
        const byNormal = (nx: number, nz: number) => lv.walls.find(w => w.nx === nx && w.nz === nz)!;
        const left = byNormal(1, 0); // стіна x = -1, видима з прохідної сторони (+x)
        const right = byNormal(-1, 0); // стіна x = 1
        const end = byNormal(0, -1); // стіна z = 12
        const entry = byNormal(0, 1); // стіна z = 0
        expect([left.cells, right.cells, end.cells, entry.cells]).toEqual([12, 12, 2, 2]);
        expect([left.ax, left.az, left.bx, left.bz]).toEqual([-1, 0, -1, 12]);
        expect([right.ax, right.az, right.bx, right.bz]).toEqual([1, 12, 1, 0]);
        expect([end.ax, end.az, end.bx, end.bz]).toEqual([-1, 12, 1, 12]);
        expect([entry.ax, entry.az, entry.bx, entry.bz]).toEqual([1, 0, -1, 0]);
    });

    test("текстури комірок збігаються зі старою лінійкою, дверима й торцевою стіною", () => {
        const left = lv.walls.find(w => w.nx === 1)!;
        const right = lv.walls.find(w => w.nx === -1)!;
        const end = lv.walls.find(w => w.nz === -1)!;
        const entry = lv.walls.find(w => w.nz === 1)!;
        // ліва: лінійка (testBL) кожна 4-та комірка, двері в комірці 5
        expect(left.kinds[0]).toBe("testBL");
        expect(left.kinds[4]).toBe("testBL");
        expect(left.kinds[8]).toBe("testBL");
        expect(left.kinds[5]).toBe("door");
        expect(left.doors[5]).toBe(true);
        expect(left.doors.filter(Boolean)).toHaveLength(1);
        // права від далекого кінця: лінійка 0, 4, 8, двері в комірці 9
        expect(right.kinds[0]).toBe("testBL");
        expect(right.kinds[4]).toBe("testBL");
        expect(right.kinds[8]).toBe("testBL");
        expect(right.kinds[9]).toBe("door");
        // торцева: двері і testTR
        expect(end.kinds).toEqual(["door", "testTR"]);
        // вхідна: цегла
        expect(entry.kinds).toEqual(["brick", "brick"]);
    });

    test("три двері на карті, центри комірок у світових координатах", () => {
        expect(lv.doors).toHaveLength(3);
        const centers = lv.doors.map(d => [d.x, d.z]).sort();
        expect(centers).toEqual([
            [-1.5, 6.5 - 1], // ліва стіна, комірка 5: z ∈ [5, 6] (стінова комірка зі центром x = -1.5)
            [-0.5, 12.5], // торцева: комірка x ∈ [-1, 0], стінова комірка за лінією z = 12
            [1.5, 2.5] // права стіна, комірка 9: z ∈ [2, 3]
        ].sort());
    });
});

describe("compileMap: нормаль відрізка завжди дивиться в прохідну сторону", () => {
    const check = (lv: CompiledLevel, origin: { x: number; z: number }): void => {
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++) {
                // середина комірки c уздовж A → B
                const t = (c + 0.5) / w.cells;
                const mx = w.ax + (w.bx - w.ax) * t;
                const mz = w.az + (w.bz - w.az) * t;
                // трохи в бік нормалі: прохідна комірка; трохи проти нормалі: стіна
                expect(isWalkableAt(lv, origin, mx + w.nx * 0.1, mz + w.nz * 0.1)).toBe(true);
                expect(isWalkableAt(lv, origin, mx - w.nx * 0.1, mz - w.nz * 0.1)).toBe(false);
                // напрямок A → B відповідає правилу n = (dz, −dx)
                const dx = (w.bx - w.ax) / Math.hypot(w.bx - w.ax, w.bz - w.az);
                const dz = (w.bz - w.az) / Math.hypot(w.bx - w.ax, w.bz - w.az);
                expect(dz).toBeCloseTo(w.nx);
                expect(-dx).toBeCloseTo(w.nz);
            }
        }
    };

    test("коридор", () => {
        const r = compileMap(corridor1 as MapJson, { knownTextures: KNOWN });
        check(r.map!.levels[0], r.map!.origin);
    });

    test("L-подібна кімната зі стовпом", () => {
        const r = compileMap(
            base([
                "########",
                "#S.....#",
                "#.##...#",
                "#.#....#",
                "#......#",
                "########"
            ])
        );
        expect(r.issues).toEqual([]);
        check(r.map!.levels[0], r.map!.origin);
    });
});

describe("compileMap: злиття граней", () => {
    test("порожня прямокутна кімната дає 4 відрізки", () => {
        const r = compileMap(base(["#####", "#S..#", "#...#", "#####"]));
        expect(r.issues).toEqual([]);
        const lv = r.map!.levels[0];
        expect(lv.walls).toHaveLength(4);
        // інтер'єр 3 × 2: верх і низ по 3 комірки, ліва й права по 2
        expect(lv.walls.map(w => w.cells).sort()).toEqual([2, 2, 3, 3]);
    });

    test("колона посередині дає чотири додаткові відрізки по одній комірці", () => {
        const r = compileMap(base(["#####", "#S..#", "#.#.#", "#...#", "#####"]));
        expect(r.issues).toEqual([]);
        const lv = r.map!.levels[0];
        // зовнішні 4 + колона 4
        expect(lv.walls).toHaveLength(8);
        expect(lv.walls.filter(w => w.cells === 1)).toHaveLength(4);
    });

    test("двері всередині стіни не розривають відрізок і позначаються у doors", () => {
        // двері в правій стіні (останній стовпець), посередині
        const r = compileMap(base(["#####", "#S..#", "#...D", "#...#", "#####"]));
        expect(r.issues).toEqual([]);
        const lv = r.map!.levels[0];
        const east = lv.walls.find(w => w.nx === -1)!; // права стіна, видима з прохідної сторони (-x)
        expect(east.cells).toBe(3);
        expect(east.doors).toEqual([false, true, false]);
        expect(east.kinds).toEqual(["brick", "door", "brick"]);
        expect(lv.doors).toHaveLength(1);
    });
});

describe("compileMap: помилки і попередження", () => {
    const errors = (rows: string[], extra: Partial<MapJson> = {}, known?: string[]) =>
        compileMap(base(rows, extra), { knownTextures: known }).issues.filter(i => i.severity === "error").map(i => i.message);

    test("рядки різної довжини", () => {
        expect(errors(["####", "#S.", "####"]).join("|")).toMatch(/довжина/);
    });

    test("невідомий символ", () => {
        expect(errors(["####", "#SX#", "####"]).join("|")).toMatch(/Невідомий символ «X»/);
    });

    test("відкрита межа: підлога на краю сітки", () => {
        expect(errors(["#S..", "#..#", "####"]).join("|")).toMatch(/Відкрита межа/);
    });

    test("немає старту на першому поверсі", () => {
        expect(errors(["####", "#..#", "####"]).join("|")).toMatch(/немає стартової точки/);
    });

    test("кілька стартів на одному поверсі", () => {
        expect(errors(["#####", "#S.S#", "#####"]).join("|")).toMatch(/кілька стартових/);
    });

    test("невідома текстура", () => {
        expect(errors(["###", "#S#", "###"], {}, ["door"]).join("|")).toMatch(/Невідома текстура «brick»/);
    });

    test("запис легенди з двома ознаками", () => {
        const m = base(["###", "#S#", "###"]);
        m.legend["X"] = { wall: "brick", floor: true };
        expect(compileMap(m).issues.map(i => i.message).join("|")).toMatch(/рівно одне з/);
    });

    test("висота кімнати не ціла", () => {
        expect(errors(["###", "#S#", "###"], { heightCells: 1.5 }).join("|")).toMatch(/heightCells/);
    });

    test("двері без прохідного сусіда дають попередження, не помилку", () => {
        const r = compileMap(base(["#####", "#S.##", "###D#", "#####"]));
        expect(r.issues.filter(i => i.severity === "error")).toEqual([]);
        expect(r.issues.some(i => i.severity === "warning" && /Двері не межують/.test(i.message))).toBe(true);
        expect(r.map).toBeDefined();
    });
});

describe("compileMap: поверхи (шари) і сходи", () => {
    const twoLevels = (toLevel: number): MapJson => ({
        name: "two",
        version: 1,
        heightCells: 2,
        legend: {
            "#": { wall: "brick" },
            ".": { floor: true },
            S: { start: true },
            U: { stairs: { toLevel } }
        },
        levels: [
            { name: "ground", rows: ["####", "#SU#", "####"] },
            { name: "first", rows: ["####", "#U.#", "####"] }
        ]
    });

    test("сходи між двома поверхами записуються з індексом цільового поверху", () => {
        const r = compileMap(twoLevels(1));
        // на поверсі 1 сходи ведуть на 1 (на самого себе): помилка
        expect(r.issues.some(i => /той самий поверх/.test(i.message))).toBe(true);
    });

    test("сходи на неіснуючий поверх", () => {
        const r = compileMap(twoLevels(5));
        expect(r.issues.some(i => /існуючого поверху/.test(i.message))).toBe(true);
    });

    test("коректні сходи: один запис легенди для кожного поверху", () => {
        const m = twoLevels(1);
        m.legend["V"] = { stairs: { toLevel: 0 } };
        m.levels[1].rows = ["####", "#V.#", "####"];
        const r = compileMap(m);
        expect(r.issues).toEqual([]);
        expect(r.map!.levels).toHaveLength(2);
        expect(r.map!.levels[0].stairs).toEqual([{ col: 2, row: 1, x: 2.5, z: 1.5, toLevel: 1 }]);
        expect(r.map!.levels[1].stairs[0].toLevel).toBe(0);
        expect(r.map!.levels[1].start).toBeUndefined();
    });
});

describe("cellAt / isWalkableAt", () => {
    test("світові координати перетворюються в комірки з урахуванням origin", () => {
        const r = compileMap(corridor1 as MapJson, { knownTextures: KNOWN });
        const lv = r.map!.levels[0];
        const o = r.map!.origin;
        expect(cellAt(lv, o, -0.5, 0.5)).toEqual({ col: 1, row: 12 });
        expect(cellAt(lv, o, 0.5, 11.5)).toEqual({ col: 2, row: 1 });
        expect(cellAt(lv, o, -3, 0)).toBeUndefined();
        expect(isWalkableAt(lv, o, 0, 6)).toBe(true);
        expect(isWalkableAt(lv, o, -1.5, 6)).toBe(false); // стіна
    });
});
