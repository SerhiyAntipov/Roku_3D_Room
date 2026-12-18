/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { compileMap } from "../compile";
import { isSolidCell } from "../collision";
import { buildTour } from "../tour";
import { TOURS } from "../../config/tour";
import type { CompiledMap, MapJson } from "../types";

const map = compileMap(bunker1 as MapJson, { knownTextures: ["brick", "testBL", "testTR", "door", "stone", "wood"] }).map as CompiledMap;
const lv = map.levels[0];
const tour = buildTour(TOURS.bunker1);

describe("авто-тур bunker1", () => {
    test("довжина кола сума сегментів, коло замкнене", () => {
        const sum = tour.segLen.reduce((a, b) => a + b, 0);
        expect(tour.total).toBeCloseTo(sum);
        const p0 = tour.poseAt(0);
        const pe = tour.poseAt(tour.total);
        expect(pe.x).toBeCloseTo(p0.x);
        expect(pe.z).toBeCloseTo(p0.z);
        expect(tour.total).toBeGreaterThan(100);
    });

    test("сегменти осьові (лише вздовж x або z) і довші за нуль", () => {
        for (let i = 0; i < tour.segLen.length; i++) {
            const [ax, az] = tour.points[i];
            const [bx, bz] = tour.points[i + 1];
            expect(tour.segLen[i]).toBeGreaterThan(0);
            expect(ax === bx || az === bz).toBe(true);
        }
    });

    test("шлях лише в прохідних клітинках, камера не ближче 0.3 до стіни (двері не стіни)", () => {
        for (let s = 0; s < tour.total; s += 0.05) {
            const p = tour.poseAt(s);
            for (const [dx, dz] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.21, 0.21], [-0.21, 0.21], [0.21, -0.21], [-0.21, -0.21], [0, 0]]) {
                const col = Math.floor(p.x + dx - map.origin.x);
                const row = lv.rows - 1 - Math.floor(p.z + dz - map.origin.z);
                expect(isSolidCell(lv, col, row)).toBe(false);
            }
        }
    });

    test("кут плавний: за 0.1 комірки змінюється не більше ніж на 12°", () => {
        let prev = tour.poseAt(0).yaw;
        for (let s = 0.1; s < tour.total; s += 0.1) {
            const y = tour.poseAt(s).yaw;
            let d = Math.abs(y - prev) % (2 * Math.PI);
            if (d > Math.PI) {
                d = 2 * Math.PI - d;
            }
            expect(d).toBeLessThan((12 * Math.PI) / 180);
            prev = y;
        }
    });

    test("старт збігається зі стартом карти, далі погляд на схід", () => {
        const p = tour.poseAt(0);
        expect(p.x).toBeCloseTo(lv.start!.x);
        expect(p.z).toBeCloseTo(lv.start!.z);
        expect(tour.poseAt(1.5).yaw).toBeCloseTo(Math.PI / 2, 2); // після проходу кута камера дивиться на схід
    });

    test("поза не залежить від частоти кадрів: та сама відстань дає ту саму позу", () => {
        const a = tour.poseAt(37.3);
        const b = tour.poseAt(37.3 + tour.total);
        expect(a.x).toBeCloseTo(b.x);
        expect(a.z).toBeCloseTo(b.z);
        expect(a.yaw).toBeCloseTo(b.yaw);
    });
});
