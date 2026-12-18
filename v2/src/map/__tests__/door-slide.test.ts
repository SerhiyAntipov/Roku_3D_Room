/// <reference types="jest" />
import { slideFaceEnds, slideSide, slideSlot, SLIDE_Q } from "../door-slide";

describe("зсув дверей", () => {
    test("обидві сторони дверей зсуваються в один бік світу", () => {
        // площина z = 5, грань 1: A (3,5) -> B (4,5) (+x), грань 2 (зворотна): A (4,5) -> B (3,5)
        expect(slideSide(3, 5, 4, 5)).toBe(1);
        expect(slideSide(4, 5, 3, 5)).toBe(-1);
        const a = slideFaceEnds(3, 5, 4, 5, 1, 4);
        const b = slideFaceEnds(4, 5, 3, 5, -1, 4);
        // видима частина обох граней однакова у світі: x від 3.25 до 4
        expect([Math.min(a[0], a[2]), Math.max(a[0], a[2])]).toEqual([3.25, 4]);
        expect([Math.min(b[0], b[2]), Math.max(b[0], b[2])]).toEqual([3.25, 4]);
    });

    test("площина x = const зсувається вздовж +z", () => {
        expect(slideSide(7, 1, 7, 2)).toBe(1);
        expect(slideSide(7, 2, 7, 1)).toBe(-1);
    });

    test("зсув 0 лишає грань цілою, повний зсув стискає її в точку", () => {
        expect(slideFaceEnds(3, 5, 4, 5, 1, 0)).toEqual([3, 5, 4, 5]);
        expect(slideFaceEnds(3, 5, 4, 5, -1, 0)).toEqual([3, 5, 4, 5]);
        const full = slideFaceEnds(3, 5, 4, 5, 1, SLIDE_Q);
        expect(full[0]).toBe(full[2]);
    });

    test("смуга їде разом із панеллю: слот зсувається, смуги в стіні вилучені", () => {
        const n = 16;
        // бік +1, зсув на 4 кроки: смуга 0 у слоті 4, смуга 11 у слоті 15, смуга 12 уже в стіні
        expect(slideSlot(0, n, 1, 4)).toBe(4);
        expect(slideSlot(11, n, 1, 4)).toBe(15);
        expect(slideSlot(12, n, 1, 4)).toBe(-1);
        // бік -1: смуга 4 у слоті 0, смуги 0..3 у стіні
        expect(slideSlot(4, n, -1, 4)).toBe(0);
        expect(slideSlot(3, n, -1, 4)).toBe(-1);
        // грубіший рівень: n = 4, зсув 4/16 = 1 слот
        expect(slideSlot(0, 4, 1, 4)).toBe(1);
        expect(slideSlot(3, 4, 1, 4)).toBe(-1);
        // без зсуву нічого не міняється
        expect(slideSlot(5, n, 1, 0)).toBe(5);
        expect(slideSlot(5, n, -1, 0)).toBe(5);
    });
});
