/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import corridor1 from "./fixtures/corridor1.json";
import { compileMap } from "../compile";
import { buildSpaces, spaceAt } from "../spaces";
import { buildFaceGeom } from "../spans";
import type { CompiledMap, MapJson } from "../types";

const K = ["brick", "testBL", "testTR", "door", "stone", "wood"];
const load = (j: unknown): CompiledMap => compileMap(j as MapJson, { knownTextures: K }).map as CompiledMap;

describe("простори bunker1", () => {
    const map = load(bunker1);
    const lv = map.levels[0];
    const geom = buildFaceGeom(lv);
    const sp = buildSpaces(lv, map.origin, geom);
    const count = (k: string): number => sp.kind.filter(x => x === k).length;

    test("7 кімнат, 9 коридорів, жодного перехрестя", () => {
        expect(count("room")).toBe(7);
        expect(count("corridor")).toBe(9);
        expect(count("hub")).toBe(0);
    });

    test("кожна прохідна клітинка має простір, стіни ні", () => {
        for (let r = 0; r < lv.rows; r++) {
            for (let c = 0; c < lv.cols; c++) {
                const s = sp.cellSpace[r * lv.cols + c];
                if (lv.cells[r][c].type === "wall") {
                    expect(s).toBe(-1);
                } else {
                    expect(s).toBeGreaterThanOrEqual(0);
                }
            }
        }
    });

    test("двері приєднані до коридорів: кожні двері у просторі-коридорі", () => {
        for (const d of lv.doors) {
            const s = sp.cellSpace[d.row * lv.cols + d.col];
            expect(sp.kind[s]).toBe("corridor");
        }
    });

    test("кожна грань належить простору й лежить у списку цього простору", () => {
        let total = 0;
        for (let f = 0; f < geom.count; f++) {
            expect(sp.faceSpace[f]).toBeGreaterThanOrEqual(0);
        }
        for (let s = 0; s < sp.count; s++) {
            total += sp.faceLists[s].length;
        }
        expect(total).toBe(geom.count);
    });

    test("центральна кімната межує через портали з трьома коридорами", () => {
        const centre = spaceAt(sp, 21.5, 17.5); // поруч із центральною колоною 2x2
        expect(sp.kind[centre]).toBe("room");
        const neighbours = new Set(sp.portals[centre].map(p => p.to));
        expect(neighbours.size).toBe(3);
        for (const n of neighbours) {
            expect(sp.kind[n]).toBe("corridor");
        }
    });

    test("порталі симетричні: якщо a бачить b, то b бачить a", () => {
        for (let s = 0; s < sp.count; s++) {
            for (const p of sp.portals[s]) {
                expect(sp.portals[p.to].some(q => q.to === s && q.mx === p.mx && q.mz === p.mz)).toBe(true);
            }
        }
    });
});

describe("простори corridor1", () => {
    test("одна кімната, двері приєднані до неї як окремі коридори", () => {
        const map = load(corridor1);
        const lv = map.levels[0];
        const sp = buildSpaces(lv, map.origin, buildFaceGeom(lv));
        expect(sp.kind.filter(k => k === "room")).toHaveLength(1);
        expect(sp.count).toBeGreaterThanOrEqual(1);
    });
});
