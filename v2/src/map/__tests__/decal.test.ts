/// <reference types="jest" />
import { floorDecalRect } from "../decal";

const R = (z: number): ReturnType<typeof floorDecalRect> => floorDecalRect(z, 640, 1.5, 1.0, 1.0, 700, 360, 0.1);

describe("декаль на підлозі: проєкція", () => {
    test("ширина ∝ 1/z, висота стискається швидше (≈1/z²)", () => {
        const a = R(3);
        const b = R(6);
        expect(a.width / b.width).toBeCloseTo(2, 5);
        const ratio = a.height / b.height;
        expect(ratio).toBeGreaterThan(3.2); // ближче до 4, ніж до 2
        expect(ratio).toBeLessThan(4.6);
    });
    test("низ декалі нижче горизонту, а далекий край вище за ближній", () => {
        const r = R(4);
        expect(r.top).toBeGreaterThan(360);
        expect(r.top + r.height).toBeGreaterThan(r.top);
        // центр декалі лежить на підлозі: нижче горизонту на camH·fov/z
        expect(r.top + r.height / 2).toBeCloseTo(360 + 700 / 4, -1);
    });
    test("центрована по sxc", () => {
        const r = floorDecalRect(5, 300, 2, 1, 1, 700, 360, 0.1);
        expect(r.left + r.width / 2).toBeCloseTo(300, 5);
    });
    test("дуже близько не ділить на нуль", () => {
        const r = floorDecalRect(0.4, 640, 1.5, 1.0, 1.0, 700, 360, 0.1);
        expect(Number.isFinite(r.height)).toBe(true);
        expect(r.height).toBeGreaterThan(0);
    });
});
