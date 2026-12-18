/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { ENV, resolveTint, scaleTint } from "../../config/environment";
import { compileMap } from "../compile";
import { buildSpaces, spaceAt } from "../spaces";
import { buildFaceGeom } from "../spans";
import type { CompiledMap, MapJson } from "../types";

describe("підлога й стеля: конфіг", () => {
    test("формат кольорів 0xRRGGBBAA", () => {
        expect(ENV.base.floor).toMatch(/^0x[0-9A-F]{8}$/);
        expect(ENV.base.ceiling).toMatch(/^0x[0-9A-F]{8}$/);
        for (const z of ENV.zones.bunker1) {
            expect(z.floor ?? ENV.base.floor).toMatch(/^0x[0-9A-F]{8}$/);
        }
    });
    test("scaleTint множить RGB й тримає альфу", () => {
        expect(scaleTint("0x40808040", 2)).toBe("0x80FFFF40");
        expect(scaleTint("0x102030FF", 1)).toBe("0x102030FF");
        expect(scaleTint("0xF0F0F0FF", 2)).toBe("0xFFFFFFFF");
    });
    test("resolveTint: база, зона, ліхтарик", () => {
        expect(resolveTint(undefined, false)).toEqual({ floor: ENV.base.floor, ceiling: ENV.base.ceiling });
        expect(resolveTint({ at: [0, 0], floor: "0x5E7A8CFF" }, false).floor).toBe("0x5E7A8CFF");
        expect(resolveTint({ at: [0, 0], floor: "0x5E7A8CFF" }, false).ceiling).toBe(ENV.base.ceiling);
        const on = resolveTint(undefined, true);
        expect(on.floor).not.toBe(ENV.base.floor); // яскравіше
    });
    test("стеля за замовчуванням ввімкнена, ліхтарик вимкнений", () => {
        expect(ENV.ceilingEnabled).toBe(true);
        expect(ENV.flashlight.on).toBe(false);
    });
});

describe("зони bunker1", () => {
    const map = compileMap(bunker1 as MapJson, { knownTextures: ["brick", "testBL", "testTR", "door", "stone", "wood"] }).map as CompiledMap;
    const lv = map.levels[0];
    const geom = buildFaceGeom(lv);
    const sp = buildSpaces(lv, map.origin, geom);
    test("центральна зала з колонами це зона з іншою підлогою, і лише вона", () => {
        const z = ENV.zones.bunker1[0];
        const sid = spaceAt(sp, z.at[0], z.at[1]);
        expect(sid).toBeGreaterThanOrEqual(0);
        expect(sp.kind[sid]).toBe("room");
        let cells = 0;
        for (let i = 0; i < sp.cellSpace.length; i++) {
            cells += sp.cellSpace[i] === sid ? 1 : 0;
        }
        expect(cells).toBe(160); // K4
        expect(z.floor).toBeDefined();
        expect(z.floor).not.toBe(ENV.base.floor);
    });
});
