/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { compileMap, isWalkableAt } from "../compile";
import type { CompiledLevel, MapJson } from "../types";

const KNOWN = ["brick", "testBL", "testTR", "door", "stone", "wood"];
const res = compileMap(bunker1 as MapJson, { knownTextures: KNOWN });

describe("bunker1: власна карта на два поверхи", () => {
    test("компілюється без помилок і попереджень", () => {
        expect(res.issues).toEqual([]);
        expect(res.map).toBeDefined();
    });

    const map = res.map!;
    const ground = map.levels[0];
    const upper = map.levels[1];

    test("два поверхи, висота кімнати 2", () => {
        expect(map.levels.map(l => l.name)).toEqual(["ground", "upper"]);
        expect(map.heightCells).toBe(2);
    });

    test("старт у казармі, погляд на схід (на двері коридору)", () => {
        expect(ground.start).toEqual({ x: 4.5, z: 5.5, yawDeg: 90 });
        expect(upper.start).toBeUndefined();
    });

    test("18 дверей на нижньому поверсі", () => {
        expect(ground.doors).toHaveLength(18);
    });

    /** Усі прохідні комірки (підлога й двері) досяжні від старту 4-зв'язним обходом. */
    const reachable = (lv: CompiledLevel, from: { col: number; row: number }): { total: number; seen: number } => {
        const passable = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < lv.cols && r < lv.rows && lv.cells[r][c].type !== "wall";
        let total = 0;
        for (let r = 0; r < lv.rows; r++) {
            for (let c = 0; c < lv.cols; c++) {
                if (passable(c, r)) {
                    total++;
                }
            }
        }
        const key = (c: number, r: number): string => `${c},${r}`;
        const seen = new Set<string>([key(from.col, from.row)]);
        const queue = [from];
        while (queue.length > 0) {
            const { col, row } = queue.pop()!;
            for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nc = col + dc;
                const nr = row + dr;
                if (passable(nc, nr) && !seen.has(key(nc, nr))) {
                    seen.add(key(nc, nr));
                    queue.push({ col: nc, row: nr });
                }
            }
        }
        return { total, seen: seen.size };
    };

    test("нижній поверх: усі прохідні комірки досяжні від старту (немає відрізаних ділянок)", () => {
        const r = reachable(ground, { col: 4, row: 28 });
        expect(r.total).toBe(704);
        expect(r.seen).toBe(r.total);
    });

    test("верхній поверх: усі прохідні комірки досяжні від сходів", () => {
        const s = upper.stairs[0];
        const r = reachable(upper, { col: s.col, row: s.row });
        expect(r.total).toBe(88);
        expect(r.seen).toBe(r.total);
    });

    test("сходи парні: однакові координати, ведуть один до одного", () => {
        expect(ground.stairs).toHaveLength(1);
        expect(upper.stairs).toHaveLength(1);
        expect(ground.stairs[0]).toMatchObject({ toLevel: 1 });
        expect(upper.stairs[0]).toMatchObject({ toLevel: 0 });
        expect([ground.stairs[0].x, ground.stairs[0].z]).toEqual([upper.stairs[0].x, upper.stairs[0].z]);
    });

    test("нормаль кожної грані дивиться в прохідну сторону (обидва поверхи)", () => {
        for (const lv of [ground, upper]) {
            for (const w of lv.walls) {
                for (let c = 0; c < w.cells; c++) {
                    const t = (c + 0.5) / w.cells;
                    const mx = w.ax + (w.bx - w.ax) * t;
                    const mz = w.az + (w.bz - w.az) * t;
                    expect(isWalkableAt(lv, map.origin, mx + w.nx * 0.1, mz + w.nz * 0.1)).toBe(true);
                    if (!w.doors[c]) {
                        expect(isWalkableAt(lv, map.origin, mx - w.nx * 0.1, mz - w.nz * 0.1)).toBe(false);
                    }
                }
            }
        }
    });

    test("кожна стіна поруч із комірками дверей має грань у бік дверей (бічні стінки проєму)", () => {
        let sides = 0;
        let withFace = 0;
        for (const d of ground.doors) {
            for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const c = d.col + dc;
                const r = d.row + dr;
                if (ground.cells[r]?.[c]?.type !== "wall") {
                    continue;
                }
                sides++;
                // нормаль грані сусідньої стіни вказує на комірку дверей: (-dc, +dr) у (x, z), бо рядок росте на південь
                if (ground.walls.some(w => w.cellRefs.some((ref, i) => ref.col === c && ref.row === r && w.nx === -dc && w.nz === dr && !w.doors[i]))) {
                    withFace++;
                }
            }
        }
        expect(sides).toBeGreaterThan(0);
        expect(withFace).toBe(sides);
    });

    test("кожні двері дають дві грані площини (з обох боків), обидві з текстурою дверей", () => {
        for (const d of ground.doors) {
            const faces = ground.walls.flatMap(w => w.cellRefs.map((ref, i) => ({ ref, w, door: w.doors[i] }))).filter(f => f.door && f.ref.col === d.col && f.ref.row === d.row);
            expect(faces).toHaveLength(2);
            expect(faces[0].w.nx + faces[1].w.nx).toBe(0);
            expect(faces[0].w.nz + faces[1].w.nz).toBe(0);
        }
    });

    test("бюджет для рендера (довідково): кількість відрізків і граней стін", () => {
        const faces = (lv: CompiledLevel): number => lv.walls.reduce((a, w) => a + w.cells, 0);
        console.log(`bunker1: нижній поверх ${ground.walls.length} відрізків, ${faces(ground)} граней; верхній ${upper.walls.length} / ${faces(upper)}`);
        expect(faces(ground)).toBeGreaterThan(100);
        expect(faces(upper)).toBeGreaterThan(20);
    });
});
