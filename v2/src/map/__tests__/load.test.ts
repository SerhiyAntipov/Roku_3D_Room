/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { loadMap } from "../load";
import type { FetchLike } from "../load";

const KNOWN = ["brick", "testBL", "testTR", "door", "stone", "wood"];
const ok = (body: string): FetchLike => async () => ({ status: 200, ok: true, text: async () => body });

describe("loadMap", () => {
    test("коректна карта завантажується й компілюється", async () => {
        const r = await loadMap("u", KNOWN, ok(JSON.stringify(bunker1)));
        expect(r.error).toBeUndefined();
        expect(r.map?.name).toBe("bunker1");
    });
    test("HTTP 404 дає помилку, а не виняток", async () => {
        const r = await loadMap("u", KNOWN, async () => ({ status: 404, ok: false, text: async () => "" }));
        expect(r.map).toBeUndefined();
        expect(r.error).toBe("HTTP 404");
    });
    test("відмова мережі", async () => {
        const r = await loadMap("u", KNOWN, async () => {
            throw new Error("offline");
        });
        expect(r.error).toContain("offline");
    });
    test("не JSON", async () => {
        const r = await loadMap("u", KNOWN, ok("<html>"));
        expect(r.error).toBe("відповідь не є JSON");
    });
    test("JSON, але не карта", async () => {
        const r = await loadMap("u", KNOWN, ok(JSON.stringify({ a: 1 })));
        expect(r.error).toContain("не схожий на карту");
    });
    test("карта з невідомою текстурою відхиляється з поясненням", async () => {
        const bad = JSON.parse(JSON.stringify(bunker1));
        bad.legend["#"] = { wall: "nonexistent" };
        const r = await loadMap("u", KNOWN, ok(JSON.stringify(bad)));
        expect(r.map).toBeUndefined();
        expect(r.error).toContain("карта некоректна");
    });
    test("таймаут", async () => {
        const r = await loadMap("u", KNOWN, () => new Promise(() => undefined), 30);
        expect(r.error).toContain("таймаут");
    });
});
