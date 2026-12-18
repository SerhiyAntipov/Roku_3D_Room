/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { compileMap } from "../compile";
import { lineOfSight } from "../ai";
import { buildFaceGeom } from "../spans";
import { buildSpaces, spaceAt } from "../spaces";
import { distanceField, makeRng, pickSpawnCell, type SpawnContext, type SpawnLimits } from "../spawn";
import type { CompiledMap, MapJson } from "../types";

const KNOWN = ["brick", "door", "stone", "wood"];
const map = compileMap(bunker1 as MapJson, { knownTextures: KNOWN, knownItems: ["coin", "ammo", "medkit", "gem"], knownEnemies: ["soldier"] }).map as CompiledMap;
const level = map.levels[0];
const origin = map.origin;
const sp = buildSpaces(level, origin, buildFaceGeom(level));
const lim: SpawnLimits = { minDistCells: 10, maxDistCells: 40, minGapCells: 2, attempts: 30 };
const never = (): boolean => false;

const ctxAt = (x: number, z: number, rand: () => number, others: { x: number; z: number }[] = []): SpawnContext => ({
    level, origin, playerX: x, playerZ: z, cellSpace: sp.cellSpace, playerSpace: spaceAt(sp, x, z), isDoorOpen: never, others, rand
});

describe("поява ворогів", () => {
    const s = level.start!;

    test("ГВЧ із seed відтворюваний, seed 0 це Math.random", () => {
        const a = makeRng(7);
        const b = makeRng(7);
        expect([a(), a(), a()]).toEqual([b(), b(), b()]);
        expect(makeRng(0)).toBe(Math.random);
    });

    test("поле відстаней: сама клітинка 0, сусідня 1, стіна -1", () => {
        const pc = Math.floor(s.x - origin.x);
        const pr = level.rows - 1 - Math.floor(s.z - origin.z);
        const f = distanceField(level, pc, pr, 50);
        expect(f[pr * level.cols + pc]).toBe(0);
        expect(f[pr * level.cols + pc + 1]).toBe(1);
        expect(f[0]).toBe(-1);
    });

    test("вибрана точка: у межах відстані, поза простором і полем зору гравця", () => {
        for (let seed = 1; seed <= 25; seed++) {
            const rng = makeRng(seed);
            const pick = pickSpawnCell(ctxAt(s.x, s.z, rng), lim);
            expect(pick).not.toBeNull();
            const p = pick as NonNullable<typeof pick>;
            const pc = Math.floor(s.x - origin.x);
            const pr = level.rows - 1 - Math.floor(s.z - origin.z);
            const d = distanceField(level, pc, pr, lim.maxDistCells)[p.row * level.cols + p.col];
            expect(d).toBeGreaterThanOrEqual(lim.minDistCells);
            expect(d).toBeLessThanOrEqual(lim.maxDistCells);
            expect(level.cells[p.row][p.col].type).toBe("floor");
            expect(spaceAt(sp, p.x, p.z)).not.toBe(spaceAt(sp, s.x, s.z));
            expect(lineOfSight(level, origin, s.x, s.z, p.x, p.z, never)).toBe(false);
        }
    });

    test("уникає інших ворогів і дає різні точки для різних seed", () => {
        const picks = new Set<string>();
        for (let seed = 1; seed <= 25; seed++) {
            const p = pickSpawnCell(ctxAt(s.x, s.z, makeRng(seed)), lim);
            picks.add(`${p?.col},${p?.row}`);
        }
        expect(picks.size).toBeGreaterThan(3);
        const first = pickSpawnCell(ctxAt(s.x, s.z, makeRng(3)), lim) as NonNullable<ReturnType<typeof pickSpawnCell>>;
        const second = pickSpawnCell(ctxAt(s.x, s.z, makeRng(3), [{ x: first.x, z: first.z }]), lim);
        expect(second === null || second.col !== first.col || second.row !== first.row).toBe(true);
    });

    test("немає кандидатів, коли межі нездійсненні", () => {
        expect(pickSpawnCell(ctxAt(s.x, s.z, makeRng(1)), { ...lim, minDistCells: 900, maxDistCells: 1000 })).toBeNull();
    });
});
