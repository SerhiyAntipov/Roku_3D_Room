/// <reference types="jest" />
import { claimedKeys, HOLD_BINDINGS, PRESS_BINDINGS } from "../../config/controls";

// Регресія: клавіша з прив'язки, якої немає в списку шима, іде системі й не доходить до гри (так не працювали rewind/fastforward).
describe("клавіші, які забирає застосунок", () => {
    test("кожна прив'язка (рух, дії, зброя) є в списку", () => {
        const keys = claimedKeys(false);
        for (const k of [...Object.keys(HOLD_BINDINGS), ...Object.keys(PRESS_BINDINGS)]) {
            expect(keys).toContain(k);
        }
        expect(keys).toEqual(expect.arrayContaining(["rewind", "fastforward", "OK", "options"]));
    });

    test("back віддається системі поза меню і забирається в меню", () => {
        expect(claimedKeys(false)).not.toContain("back");
        expect(claimedKeys(true)).toContain("back");
    });
});
