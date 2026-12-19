/// <reference types="jest" />
import { ENEMY_MIN_DIST, ENEMY_TYPES } from "../../config/enemies";
import { KNIFE_IDX, KNIFE_REACH_MARGIN, WEAPONS } from "../../config/weapons";

// Регресія: гравець не підходить до ворога ближче за мінімальну відстань, ніж має діставати.
describe("дальність ножа й мінімальна відстань до ворога", () => {
    test("мінімальна відстань = найбільший bodyRadius + радіус гравця", () => {
        expect(ENEMY_MIN_DIST).toBeGreaterThan(Math.max(...Object.values(ENEMY_TYPES).map(t => t.bodyRadius)));
    });

    test("ніж дістає ворога, що стоїть упритул (дальність >= мінімальна відстань + запас)", () => {
        const range = WEAPONS[KNIFE_IDX].rangeCells ?? 0;
        expect(range).toBeGreaterThanOrEqual(ENEMY_MIN_DIST + KNIFE_REACH_MARGIN - 1e-9);
    });
});
