/// <reference types="jest" />
import { MENU_BLOCKS, MENU_COLUMNS, MENU_GEOMETRY, MENU_ITEMS, MENU_LAYOUT } from "../../config/settings";
import { adjustValue, computeMenuLayout, cycleValue, moveColumn, moveRow, defaultValues, formatValue, moveSel, parseSettings, serializeSettings } from "../settings-logic";

const item = (k: string) => MENU_ITEMS.find(i => i.key === k)!;

describe("меню налаштувань", () => {
    test("навігація по колу в обидва боки", () => {
        expect(moveSel(0, -1, 5)).toBe(4);
        expect(moveSel(4, 1, 5)).toBe(0);
        expect(moveSel(2, 1, 5)).toBe(3);
    });

    test("toggle перемикається, range тримає межі й крок без похибок, choice крутиться по колу", () => {
        expect(adjustValue(item("music"), true, 1)).toBe(false);
        expect(adjustValue(item("music"), false, -1)).toBe(true);
        let v: number | boolean | string = 0.5;
        for (let i = 0; i < 12; i++) {
            v = adjustValue(item("autoAim"), v, 1);
        }
        expect(v).toBe(1); // межа
        v = adjustValue(item("autoAim"), 0.3, -1);
        expect(v).toBe(0.2); // без 0.19999999999999998
        expect(adjustValue(item("musicVolume"), 100, 1)).toBe(100);
        expect(adjustValue(item("musicVolume"), 0, -1)).toBe(0);
        expect(adjustValue(item("weapon"), "Pistol", 1)).toBe("Knife");
        expect(adjustValue(item("weapon"), "Knife", 1)).toBe("Pistol");
        expect(adjustValue(item("weapon"), "Pistol", -1)).toBe("Knife");
    });

    test("форматування значень англійською", () => {
        expect(formatValue(item("music"), true)).toBe("ON");
        expect(formatValue(item("crosshair"), false)).toBe("OFF");
        expect(formatValue(item("autoAim"), 0.5)).toBe("0.5");
        expect(formatValue(item("musicVolume"), 40)).toBe("40");
        expect(formatValue(item("weapon"), "Knife")).toBe("Knife");
        expect(formatValue(item("resume"), undefined)).toBe("");
    });

    test("значення за замовчуванням і збереження туди-назад (лише persist-пункти)", () => {
        const d = defaultValues(MENU_ITEMS);
        expect(d.music).toBe(true);
        expect(d.resume).toBeUndefined();
        const changed = { ...d, music: false, musicVolume: 70, autoAim: 0.8, crosshair: true, weapon: "Knife" };
        const raw = serializeSettings(MENU_ITEMS, changed);
        expect(raw).not.toContain("weapon"); // зброя не зберігається
        const back = parseSettings(MENU_ITEMS, raw);
        expect(back.music).toBe(false);
        expect(back.musicVolume).toBe(70);
        expect(back.autoAim).toBe(0.8);
        expect(back.crosshair).toBe(true);
        expect(back.weapon).toBe("Pistol"); // дефолт
    });

    test("зіпсоване чи чуже збереження не ламає: дефолти й обмеження меж", () => {
        const d = defaultValues(MENU_ITEMS);
        expect(parseSettings(MENU_ITEMS, null)).toEqual(d);
        expect(parseSettings(MENU_ITEMS, "{not json")).toEqual(d);
        expect(parseSettings(MENU_ITEMS, JSON.stringify({ v: 1, values: { music: "yes", musicVolume: 9999, autoAim: -4, unknown: 1 } }))).toEqual({ ...d, musicVolume: 100, autoAim: 0 });
        expect(parseSettings(MENU_ITEMS, JSON.stringify([1, 2, 3]))).toEqual(d);
    });
});

describe("розкладка меню у два стовпці", () => {
    test("порядок пунктів збігається з блоками, помилка при розбіжності", () => {
        expect(MENU_ITEMS.map(i => i.key)).toEqual(MENU_BLOCKS.flatMap(b => b.keys));
        expect(() => computeMenuLayout(MENU_ITEMS, [{ title: "X", column: 0, keys: ["music"] }], MENU_GEOMETRY)).toThrow();
    });

    test("два стовпці з однаковим початком, блоки йдуть зверху вниз без накладань", () => {
        const colOf = (i: number): number => MENU_BLOCKS.findIndex(b => b.keys.includes(MENU_ITEMS[i].key));
        const left = MENU_LAYOUT.rows.filter((_r, i) => MENU_BLOCKS[colOf(i)].column === 0);
        const right = MENU_LAYOUT.rows.filter((_r, i) => MENU_BLOCKS[colOf(i)].column === 1);
        expect(new Set(left.map(r => r.x)).size).toBe(1);
        expect(new Set(right.map(r => r.x)).size).toBe(1);
        expect(left[0].x).toBeLessThan(right[0].x);
        const ys = (rows: { y: number }[]): number[] => rows.map(r => r.y);
        for (const col of [left, right]) {
            const y = ys(col);
            for (let i = 1; i < y.length; i++) {
                expect(y[i]).toBeGreaterThanOrEqual(y[i - 1] + MENU_GEOMETRY.rowH);
            }
        }
        // заголовки: перший блок кожного стовпця на висоті top
        const first = MENU_LAYOUT.headings.filter(h => h.x === MENU_GEOMETRY.columnX[0])[0];
        expect(first.y).toBe(MENU_GEOMETRY.top);
        // усе вміщується в екран 720 з запасом на підказку внизу
        expect(Math.max(...MENU_LAYOUT.rows.map(r => r.y)) + MENU_GEOMETRY.rowH).toBeLessThan(600);
    });
});

describe("навігація: рядки по колу в стовпці, стовпці Left/Right, зміна по OK", () => {
    const idx = (k: string): number => MENU_ITEMS.findIndex(i => i.key === k);
    const rowY = MENU_LAYOUT.rows.map(r => r.y);

    test("стовпці: лівий GAME+AUDIO, правий AIMING+DISPLAY+GAMEPLAY (з безсмертям)", () => {
        expect(MENU_COLUMNS.length).toBe(2);
        expect(MENU_COLUMNS[0].map(i => MENU_ITEMS[i].key)).toEqual(["resume", "restart", "exitGames", "weapon", "music", "musicVolume", "sfxVolume"]);
        expect(MENU_COLUMNS[1].map(i => MENU_ITEMS[i].key)).toEqual(["autoAim", "crosshair", "flashlight", "debugHud", "randomEnemies", "immortal"]);
    });

    test("Up/Down ходять по рядках свого стовпця й зациклюються в ньому", () => {
        expect(moveRow(idx("resume"), -1, MENU_COLUMNS)).toBe(idx("sfxVolume")); // з першого на останній лівого
        expect(moveRow(idx("sfxVolume"), 1, MENU_COLUMNS)).toBe(idx("resume"));
        expect(moveRow(idx("autoAim"), -1, MENU_COLUMNS)).toBe(idx("immortal")); // правий стовпець не перескакує в лівий
        expect(moveRow(idx("immortal"), 1, MENU_COLUMNS)).toBe(idx("autoAim"));
        expect(moveRow(idx("music"), 1, MENU_COLUMNS)).toBe(idx("musicVolume"));
    });

    test("Left/Right переводять між стовпцями на найближчий за висотою рядок", () => {
        expect(moveColumn(idx("resume"), 1, MENU_COLUMNS, rowY)).toBe(idx("autoAim")); // однакова висота початку
        const toRight = moveColumn(idx("music"), 1, MENU_COLUMNS, rowY);
        expect(MENU_COLUMNS[1]).toContain(toRight);
        expect(Math.abs(rowY[toRight] - rowY[idx("music")])).toBeLessThanOrEqual(MENU_GEOMETRY.rowH * 2);
        expect(moveColumn(idx("autoAim"), -1, MENU_COLUMNS, rowY)).toBe(idx("resume"));
        // по колу: з правого вправо в лівий
        expect(MENU_COLUMNS[0]).toContain(moveColumn(idx("immortal"), 1, MENU_COLUMNS, rowY));
    });

    test("OK змінює значення: toggle, choice, range з переходом з максимуму на мінімум", () => {
        expect(cycleValue(MENU_ITEMS[idx("immortal")], false)).toBe(true);
        expect(cycleValue(MENU_ITEMS[idx("immortal")], true)).toBe(false);
        expect(cycleValue(MENU_ITEMS[idx("weapon")], "Pistol")).toBe("Knife");
        expect(cycleValue(MENU_ITEMS[idx("musicVolume")], 90)).toBe(100);
        expect(cycleValue(MENU_ITEMS[idx("musicVolume")], 100)).toBe(0);
        expect(cycleValue(MENU_ITEMS[idx("autoAim")], 0.9)).toBe(1);
        expect(cycleValue(MENU_ITEMS[idx("autoAim")], 1)).toBe(0);
    });
});
