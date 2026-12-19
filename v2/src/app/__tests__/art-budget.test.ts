/// <reference types="jest" />
import { ArtBudget, BUDGET_BYTES, textureBytes } from "../art-budget";

describe("textureBytes: формула виміряна на девайсі (r2d2_bitmaps)", () => {
    test.each([
        [1280, 142, 819200], // HUD: 1280x160x4
        [16, 256, 32768], // смуга стіни 16 px: як 32 px
        [32, 256, 32768],
        [132, 189, 122880], // кадр зброї: 160x192x4
        [4, 360, 49152], // градієнт підлоги: 32x384x4
        [128, 64, 32768], // тінь
        [1, 1, 4096]
    ])("%ix%i = %i байт", (w, h, bytes) => {
        expect(textureBytes(w, h)).toBe(bytes);
    });
});

describe("ArtBudget: облік посилань", () => {
    const item = (uri: string, w = 128, h = 256) => ({ uri, width: w, height: h });

    test("сума за унікальними URL; той самий URL у двох наборах рахується раз", () => {
        const b = new ArtBudget();
        b.mount("a", [item("x"), item("y")]);
        b.mount("b", [item("y"), item("z")]);
        expect(b.total()).toBe(3 * textureBytes(128, 256));
        expect(b.bySet().map(s => s.id)).toEqual(["a", "b"]);
    });

    test("знищення набору знімає посилання лише коли URL більше ніхто не тримає", () => {
        const b = new ArtBudget();
        b.mount("a", [item("x"), item("y")]);
        b.mount("b", [item("y")]);
        b.unmount("a");
        expect(b.total()).toBe(textureBytes(128, 256)); // лишилась y (її тримає b)
        b.unmount("b");
        expect(b.total()).toBe(0);
    });

    test("повторний mount того самого id замінює набір", () => {
        const b = new ArtBudget();
        b.mount("a", [item("x"), item("y")]);
        b.mount("a", [item("x")]);
        expect(b.total()).toBe(textureBytes(128, 256));
    });

    test("fits і overBudget: перевірка перед монтажем і після", () => {
        const b = new ArtBudget(10 * textureBytes(128, 256));
        const big = Array.from({ length: 11 }, (_, i) => item("u" + i));
        expect(b.fits(big)).toBe(false);
        expect(b.fits(big.slice(0, 10))).toBe(true);
        b.mount("big", big);
        expect(b.overBudget()).toBe(true);
        b.unmount("big");
        expect(b.overBudget()).toBe(false);
    });

    test("лічильник відмов завантаження", () => {
        const b = new ArtBudget();
        b.noteFailed();
        b.noteFailed();
        expect(b.failedCount()).toBe(2);
    });

    test("робочий бюджет менший за стелю", () => {
        expect(BUDGET_BYTES).toBeLessThan(53 * 1024 * 1024);
    });
});
