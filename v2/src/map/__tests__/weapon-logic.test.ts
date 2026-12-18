/// <reference types="jest" />
import { autoKnifeIfEmpty, cycleWeapon, expireTemp, newWeaponState, pistolBackIfAmmo } from "../weapon-logic";

const PISTOL = 0;
const KNIFE = 1;

describe("вибір зброї", () => {
    test("з патронами перемикання по колу в обидва боки", () => {
        const st = newWeaponState(PISTOL);
        expect(cycleWeapon(st, 1, 2, () => true, 0, 0.7)).toBe("switched");
        expect(st.current).toBe(KNIFE);
        expect(cycleWeapon(st, -1, 2, () => true, 0, 0.7)).toBe("switched");
        expect(st.current).toBe(PISTOL);
    });

    test("порожня зброя показується тимчасово й не стає поточною; час виходить: повертається поточна", () => {
        const st = newWeaponState(KNIFE);
        const ammo = (i: number): boolean => i === KNIFE;
        expect(cycleWeapon(st, 1, 2, ammo, 10, 0.7)).toBe("empty");
        expect(st.current).toBe(KNIFE);
        expect(st.temp).toBe(PISTOL);
        expect(expireTemp(st, 10.5)).toBe(false);
        expect(expireTemp(st, 10.8)).toBe(true);
        expect(st.temp).toBe(-1);
    });

    test("повторне перемикання у вікні веде повз порожню (коло з двох: назад на поточну)", () => {
        const st = newWeaponState(KNIFE);
        const ammo = (i: number): boolean => i === KNIFE;
        expect(cycleWeapon(st, 1, 2, ammo, 0, 0.7)).toBe("empty");
        expect(cycleWeapon(st, 1, 2, ammo, 0.3, 0.7)).toBe("same");
        expect(st.temp).toBe(-1);
        expect(st.current).toBe(KNIFE);
    });

    test("п'ять зброй, частина порожніх: проходимо повз порожні до зброї з патронами", () => {
        const st = newWeaponState(0);
        const have = new Set([0, 3]);
        const hasAmmo = (i: number): boolean => have.has(i);
        expect(cycleWeapon(st, 1, 5, hasAmmo, 0, 0.7)).toBe("empty"); // 1 порожня
        expect(st.temp).toBe(1);
        expect(cycleWeapon(st, 1, 5, hasAmmo, 0.2, 0.7)).toBe("empty"); // 2 порожня
        expect(st.temp).toBe(2);
        expect(cycleWeapon(st, 1, 5, hasAmmo, 0.4, 0.7)).toBe("switched"); // 3 з патронами
        expect(st.current).toBe(3);
        expect(st.temp).toBe(-1);
        // назад: 3 -> 2 (порожня) -> 1 (порожня) -> 0 (з патронами)
        expect(cycleWeapon(st, -1, 5, hasAmmo, 1, 0.7)).toBe("empty");
        expect(cycleWeapon(st, -1, 5, hasAmmo, 1.2, 0.7)).toBe("empty");
        expect(cycleWeapon(st, -1, 5, hasAmmo, 1.4, 0.7)).toBe("switched");
        expect(st.current).toBe(0);
    });

    test("автоніж: патрони закінчились -> ніж (авто), патрони з'явились -> пістолет", () => {
        const st = newWeaponState(PISTOL);
        expect(autoKnifeIfEmpty(st, true, 3, KNIFE)).toBe(false);
        expect(autoKnifeIfEmpty(st, true, 0, KNIFE)).toBe(true);
        expect(st.current).toBe(KNIFE);
        expect(st.autoKnife).toBe(true);
        expect(pistolBackIfAmmo(st, 0, PISTOL)).toBe(false);
        expect(pistolBackIfAmmo(st, 5, PISTOL)).toBe(true);
        expect(st.current).toBe(PISTOL);
        expect(st.autoKnife).toBe(false);
    });

    test("ніж, обраний вручну, при отриманні патронів не змінюється", () => {
        const st = newWeaponState(PISTOL);
        cycleWeapon(st, 1, 2, () => true, 0, 0.7); // вручну на ніж
        expect(st.current).toBe(KNIFE);
        expect(st.autoKnife).toBe(false);
        expect(pistolBackIfAmmo(st, 10, PISTOL)).toBe(false);
        expect(st.current).toBe(KNIFE);
    });

    test("ручний вибір скидає автоніж: після автозаміни ручне перемикання на ніж (вікно «порожня») не повертає пістолет при патронах", () => {
        const st = newWeaponState(PISTOL);
        autoKnifeIfEmpty(st, true, 0, KNIFE);
        // гравець натискає перемикання, пістолет порожній: показ і повернення, прапорець автоножа лишається
        expect(cycleWeapon(st, 1, 2, i => i === KNIFE, 0, 0.7)).toBe("empty");
        expect(st.autoKnife).toBe(true);
        expect(pistolBackIfAmmo(st, 4, PISTOL)).toBe(true);
    });
});
