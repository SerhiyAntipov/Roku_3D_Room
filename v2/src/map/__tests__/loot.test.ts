/// <reference types="jest" />
import { makeRng } from "../spawn";
import { rollLoot, type LootConfig } from "../loot";

const cfg: LootConfig = { ammo: [3, 6], bonusChance: 0.4, coins: { weight: 2, count: [2, 3] }, health: { weight: 1, heal: [5, 10] } };

describe("здобич з тіла", () => {
    test("патрони завжди й у межах", () => {
        const r = makeRng(5);
        for (let i = 0; i < 300; i++) {
            const l = rollLoot(cfg, r, false);
            expect(l.ammo).toBeGreaterThanOrEqual(3);
            expect(l.ammo).toBeLessThanOrEqual(6);
        }
    });

    test("малий приз лише з імовірністю, або монети, або лікування", () => {
        const r = makeRng(11);
        let bonus = 0;
        let coins = 0;
        let heal = 0;
        const N = 4000;
        for (let i = 0; i < N; i++) {
            const l = rollLoot(cfg, r, false);
            expect(l.coins > 0 && l.heal > 0).toBe(false);
            if (l.coins > 0) {
                coins++;
                expect(l.coins).toBeGreaterThanOrEqual(2);
                expect(l.coins).toBeLessThanOrEqual(3);
            }
            if (l.heal > 0) {
                heal++;
                expect(l.heal).toBeGreaterThanOrEqual(5);
                expect(l.heal).toBeLessThanOrEqual(10);
            }
            bonus += l.coins > 0 || l.heal > 0 ? 1 : 0;
        }
        expect(bonus / N).toBeGreaterThan(0.35);
        expect(bonus / N).toBeLessThan(0.45);
        expect(coins).toBeGreaterThan(heal); // вага монет вдвічі більша
    });

    test("при повному здоров'ї лікування не випадає (лише монети)", () => {
        const r = makeRng(3);
        for (let i = 0; i < 500; i++) {
            expect(rollLoot(cfg, r, true).heal).toBe(0);
        }
    });

    test("імовірність 0: тільки патрони; 1: завжди приз", () => {
        const r = makeRng(9);
        for (let i = 0; i < 100; i++) {
            const a = rollLoot({ ...cfg, bonusChance: 0 }, r, false);
            expect(a.coins + a.heal).toBe(0);
            const b = rollLoot({ ...cfg, bonusChance: 1 }, r, false);
            expect(b.coins + b.heal).toBeGreaterThan(0);
        }
    });
});
