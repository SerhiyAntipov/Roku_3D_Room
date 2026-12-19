/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import corridor1 from "./fixtures/corridor1.json";
import { compileMap } from "../compile";
import { isClosedDoor, isSolidCell, moveWithCollision } from "../collision";
import type { CompiledMap, MapJson } from "../types";

const KNOWN = ["brick", "testBL", "testTR", "door", "stone", "wood"];
const R = 0.25;

const corridor = compileMap(corridor1 as MapJson, { knownTextures: KNOWN }).map as CompiledMap;
const cLevel = corridor.levels[0];
const bunker = compileMap(bunker1 as MapJson, { knownTextures: KNOWN }).map as CompiledMap;
const bLevel = bunker.levels[0];

const walk = (map: CompiledMap, from: { x: number; z: number }, to: { x: number; z: number }, isDoorOpen?: (c: number, r: number) => boolean, radius = R) =>
    moveWithCollision(map.levels[0], map.origin, from, to, { radius, isDoorOpen });

describe("коридор: стіни тверді, слизання", () => {
    test("рух у вільному просторі не змінюється", () => {
        const r = walk(corridor, { x: -0.5, z: 5 }, { x: 0.5, z: 7 });
        expect(r.hit).toBe(false);
        expect(r.x).toBeCloseTo(0.5);
        expect(r.z).toBeCloseTo(7);
    });

    test("упирається в торцеву стіну (z = 12) на відстані радіуса", () => {
        const r = walk(corridor, { x: 0, z: 10 }, { x: 0, z: 20 });
        expect(r.hit).toBe(true);
        expect(r.z).toBeCloseTo(12 - R, 5);
        expect(r.x).toBeCloseTo(0);
    });

    test("упирається в ліву й праву стіни (x = ±1)", () => {
        expect(walk(corridor, { x: 0, z: 6 }, { x: -5, z: 6 }).x).toBeCloseTo(-1 + R, 5);
        expect(walk(corridor, { x: 0, z: 6 }, { x: 5, z: 6 }).x).toBeCloseTo(1 - R, 5);
    });

    test("ковзає вздовж стіни під кутом: уздовж стіни рухається, упоперек ні", () => {
        // йде вперед і вліво в ліву стіну
        const r = walk(corridor, { x: -0.5, z: 3 }, { x: -2.0, z: 5 });
        expect(r.hit).toBe(true);
        expect(r.x).toBeCloseTo(-1 + R, 5);
        expect(r.z).toBeGreaterThan(3.9); // уздовж стіни просунувся
    });

    test("не виходить за карту крізь вхідну стіну (z = 0)", () => {
        const r = walk(corridor, { x: 0, z: 1 }, { x: 0, z: -10 });
        expect(r.z).toBeCloseTo(R, 5);
    });

    test("великий крок за кадр не дає пройти крізь стіну (немає тунелювання)", () => {
        const r = walk(corridor, { x: 0, z: 11 }, { x: 0, z: 40 });
        expect(r.z).toBeLessThanOrEqual(12 - R + 1e-6);
        const r2 = walk(corridor, { x: 0, z: 11 }, { x: 30, z: 11 });
        expect(r2.x).toBeLessThanOrEqual(1 - R + 1e-6);
    });
});

describe("двері", () => {
    // двері ліворуч у комірці (col 0, row 7) (світові x ∈ [-2, -1], z ∈ [5, 6])
    const doorCell = cLevel.doors.find(d => d.x < 0 && d.z > 5 && d.z < 6)!;

    test("закриті двері тверді (площина на межі комірки)", () => {
        expect(doorCell).toBeDefined();
        expect(isSolidCell(cLevel, doorCell.col, doorCell.row)).toBe(false); // комірка дверей це проєм
        expect(isClosedDoor(cLevel, doorCell.col, doorCell.row)).toBe(true);
        const r = walk(corridor, { x: -0.5, z: 5.5 }, { x: -1.8, z: 5.5 });
        expect(r.x).toBeCloseTo(-1 + R, 5);
    });

    test("відкриті двері прохідні: можна зайти в нішу дверей, далі стіна", () => {
        const open = (c: number, r: number): boolean => c === doorCell.col && r === doorCell.row;
        const r = walk(corridor, { x: -0.5, z: 5.5 }, { x: -1.5, z: 5.5 }, open);
        expect(r.x).toBeCloseTo(-1.5, 5); // стоїть у центрі комірки дверей
        const deeper = walk(corridor, { x: -0.5, z: 5.5 }, { x: -3, z: 5.5 }, open);
        expect(deeper.x).toBeCloseTo(-2 + R, 5); // за нішею суцільна стіна
        // і не ковзає в сусідні стінові комірки вище/нижче ніші
        const side = walk(corridor, { x: -1.5, z: 5.5 }, { x: -1.5, z: 9 }, open);
        expect(side.z).toBeLessThanOrEqual(6 - R + 1e-6);
    });

    test("зачинені двері тримають і зсередини ніші: площина на межі, не весь блок", () => {
        const end = cLevel.doors.find(d => d.z > 12)!; // edge S, площина z = 12
        const inside = walk(corridor, { x: end.x, z: 12.6 }, { x: end.x, z: 11 });
        expect(inside.z).toBeCloseTo(12 + R, 5);
        // з коридору до площини можна підійти впритул, ніша вільна лише при відкритих дверях
        const outside = walk(corridor, { x: end.x, z: 10 }, { x: end.x, z: 14 });
        expect(outside.z).toBeCloseTo(12 - R, 5);
    });

    test("інші двері лишаються тверді, коли відкрито лише одні", () => {
        const open = (c: number, r: number): boolean => c === doorCell.col && r === doorCell.row;
        const end = cLevel.doors.find(d => d.z > 12)!;
        expect(isClosedDoor(cLevel, end.col, end.row, open)).toBe(true);
    });
});

describe("bunker1: прохід від старту крізь двері", () => {
    const start = bLevel.start!;

    test("старт на підлозі й не в перетині зі стінами", () => {
        const r = walk(bunker, { x: start.x, z: start.z }, { x: start.x, z: start.z });
        expect(r.hit).toBe(false);
    });

    test("зачинені двері казарми блокують шлях на схід", () => {
        const r = walk(bunker, { x: start.x, z: start.z }, { x: 20, z: start.z });
        expect(r.x).toBeLessThan(11); // площина перших дверей на межі x = 11 (клітинка x 10..11, edge E)
        expect(r.hit).toBe(true);
    });

    test("з відкритими дверима шлях на схід вільний аж до наступних зачинених дверей", () => {
        // двері в клітинках x = 10 і x = 13 відкриті, далі південна зала (x 14..33), двері 17 (x 34..35) зачинені
        const open = (c: number, r: number): boolean => r === 28 && (c === 10 || c === 13); // рядок 28 зверху = z 5..6
        const r = walk(bunker, { x: start.x, z: start.z }, { x: 40, z: start.z }, open);
        expect(r.x).toBeCloseTo(35 - R, 4); // двері 17: клітинка x 34..35, площина на межі x = 35
    });

    test("усі комірки підлоги (не двері) пройдені колом радіуса 0.25: коло в центрі комірки не перетинає стіни", () => {
        let bad = 0;
        for (let row = 0; row < bLevel.rows; row++) {
            for (let col = 0; col < bLevel.cols; col++) {
                if (bLevel.cells[row][col].type !== "floor") {
                    continue;
                }
                const cx = bunker.origin.x + col + 0.5;
                const cz = bunker.origin.z + (bLevel.rows - 1 - row) + 0.5;
                const r = moveWithCollision(bLevel, bunker.origin, { x: cx, z: cz }, { x: cx, z: cz }, { radius: R });
                if (r.hit) {
                    bad++;
                }
            }
        }
        expect(bad).toBe(0);
    });
});

describe("рухомі кола-перешкоди (вороги)", () => {
    const walkC = (from: { x: number; z: number }, to: { x: number; z: number }, circles: { x: number; z: number; r: number }[]) =>
        moveWithCollision(corridor.levels[0], corridor.origin, from, to, { radius: R, circles });

    test("не можна підійти до центра ворога ближче за суму радіусів (0.75 + 0.25 = 1)", () => {
        const enemy = { x: 0, z: 6, r: 0.75 };
        const r = walkC({ x: 0, z: 3 }, { x: 0, z: 9 }, [enemy]);
        expect(r.hit).toBe(true);
        expect(Math.hypot(r.x - enemy.x, r.z - enemy.z)).toBeGreaterThanOrEqual(1 - 1e-6);
        expect(r.z).toBeLessThanOrEqual(6 - 1 + 1e-6);
    });

    test("ковзає навколо кола: у широкому місці обходить, дистанція не менша за суму радіусів", () => {
        const enemy = { x: 0, z: 6, r: 0.75 };
        let pos = { x: -0.1, z: 4 };
        let minD = Infinity;
        for (let i = 0; i < 80; i++) {
            const r = walkC(pos, { x: pos.x, z: pos.z + 0.1 }, [enemy]);
            pos = { x: r.x, z: r.z };
            minD = Math.min(minD, Math.hypot(pos.x - enemy.x, pos.z - enemy.z));
        }
        expect(minD).toBeGreaterThanOrEqual(1 - 1e-6);
    });

    test("без кіл рух як раніше; далекий ворог не заважає; гравець усередині кола виштовхується", () => {
        expect(walkC({ x: 0, z: 3 }, { x: 0, z: 4 }, []).hit).toBe(false);
        expect(walkC({ x: 0, z: 3 }, { x: 0, z: 4 }, [{ x: 0, z: 9, r: 0.75 }]).hit).toBe(false);
        const r = walkC({ x: 0, z: 5.2 }, { x: 0, z: 5.3 }, [{ x: 0, z: 5, r: 0.75 }]); // вже всередині кола: виштовхується вздовж коридору
        expect(Math.hypot(r.x, r.z - 5)).toBeGreaterThanOrEqual(1 - 1e-6);
    });
});
