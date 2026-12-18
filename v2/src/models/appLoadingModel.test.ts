/// <reference types="jest" />
import { creep, emptyParts, loadingPercent } from "./appLoadingModel";

describe("appLoadingModel", () => {
    it("заповнює смугу частинами", () => {
        expect(loadingPercent(emptyParts())).toBe(0);
        expect(loadingPercent({ ...emptyParts(), map: 1 })).toBe(10);
        expect(loadingPercent({ map: 1, art: 0.5, settings: 0, scene: 0 })).toBe(42); // 10 + 32.5
        expect(loadingPercent({ map: 1, art: 1, settings: 1, scene: 0 })).toBe(80);
        expect(loadingPercent({ map: 1, art: 1, settings: 1, scene: 1 })).toBe(100);
    });

    it("значення поза межами й NaN не ламають смугу", () => {
        expect(loadingPercent({ map: 5, art: -3, settings: Number.NaN, scene: 2 })).toBe(30); // 10 + 0 + 0 + 20
    });

    it("повзе, не завершуючи запит без відповіді", () => {
        expect(creep(0)).toBe(0);
        expect(creep(1000)).toBeLessThan(creep(3000));
        expect(creep(60000)).toBeLessThanOrEqual(0.95);
    });
});
