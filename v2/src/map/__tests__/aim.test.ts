/// <reference types="jest" />
import { aimAssistTurn, pickTarget, type AimTarget, type AutoAimConfig } from "../aim";

const cfg: AutoAimConfig = { enabled: true, weight: 1, maxAngleDeg: 6, maxDist: 20, frictionMax: 0.7, pullDegPerS: 40 };
const seeAll = (): boolean => true;
const t = (x: number, z: number, assist = 1, alive = true): AimTarget => ({ x, z, half: 0.24, assist, alive });

// камера в (0,0), дивиться вздовж +z (yaw = 0): xs = dx, zs = dz
describe("вибір цілі й автоприцілювання", () => {
    test("точне влучання: під центром екрана, найближчий із кількох", () => {
        expect(pickTarget([t(0, 8), t(0.1, 4), t(-3, 2)], 0, 0, 0, cfg, seeAll)).toBe(1);
    });

    test("без допомоги поза тілом промах, з допомогою в межах кута влучає", () => {
        const off = [t(0.6, 5)]; // кут до краю тіла ≈ atan2(0.36, 5) ≈ 4.1°
        expect(pickTarget(off, 0, 0, 0, { ...cfg, enabled: false }, seeAll)).toBe(-1);
        expect(pickTarget(off, 0, 0, 0, cfg, seeAll)).toBe(0);
        expect(pickTarget([t(2, 5)], 0, 0, 0, cfg, seeAll)).toBe(-1); // ≈ 19°: поза конусом
    });

    test("параметр ворога: assist 0 вимикає допомогу, 0.5 звужує конус", () => {
        expect(pickTarget([t(0.6, 5, 0)], 0, 0, 0, cfg, seeAll)).toBe(-1);
        expect(pickTarget([t(0.6, 5, 0.5)], 0, 0, 0, cfg, seeAll)).toBe(-1); // межа 3°, а кут ≈ 4.1°
        expect(pickTarget([t(0.6, 5, 0.8)], 0, 0, 0, cfg, seeAll)).toBe(0); // межа 4.8°
    });

    test("з допомогою береться найменший кут, потім найближчий; точний має пріоритет", () => {
        const two = [t(0.7, 4), t(0.5, 10)]; // кути: 0.46/4 ≈ 6.6°, 0.26/10 ≈ 1.5°
        expect(pickTarget(two, 0, 0, 0, { ...cfg, maxAngleDeg: 8 }, seeAll)).toBe(1);
        expect(pickTarget([t(0.6, 3), t(0, 9)], 0, 0, 0, cfg, seeAll)).toBe(1); // точний далекий важливіший за допоміжний близький
    });

    test("мертві, ззаду, поза відстанню й без видимості не цілі", () => {
        expect(pickTarget([t(0, 5, 1, false)], 0, 0, 0, cfg, seeAll)).toBe(-1);
        expect(pickTarget([t(0, -5)], 0, 0, 0, cfg, seeAll)).toBe(-1);
        expect(pickTarget([t(0.6, 25)], 0, 0, 0, cfg, seeAll)).toBe(-1);
        expect(pickTarget([t(0, 5)], 0, 0, 0, cfg, () => false)).toBe(-1);
    });
});

describe("підведення приціла при повороті", () => {
    const rate = (100 * Math.PI) / 180; // 100 °/с
    const dt = 0.016;
    const at = (deg: number, z = 6): AimTarget => ({ x: Math.tan((deg * Math.PI) / 180) * z, z, half: 0.24, assist: 1, alive: true });

    test("без повороту приціл не рухається", () => {
        expect(aimAssistTurn([at(2)], 0, 0, 0, 0, rate, dt, cfg, seeAll)).toBe(0);
    });

    test("ціль поза конусом, вага 0, assist 0 або опція вимкнена: звичайний поворот", () => {
        const base = rate * dt;
        expect(aimAssistTurn([at(20)], 0, 0, 0, 1, rate, dt, cfg, seeAll)).toBeCloseTo(base, 10);
        expect(aimAssistTurn([at(2)], 0, 0, 0, 1, rate, dt, { ...cfg, weight: 0 }, seeAll)).toBeCloseTo(base, 10);
        expect(aimAssistTurn([{ ...at(2), assist: 0 }], 0, 0, 0, 1, rate, dt, cfg, seeAll)).toBeCloseTo(base, 10);
        expect(aimAssistTurn([at(2)], 0, 0, 0, 1, rate, dt, { ...cfg, enabled: false }, seeAll)).toBeCloseTo(base, 10);
    });

    test("біля цілі поворот у її бік сповільнюється (липкість), далеко від центру конуса слабше", () => {
        const base = rate * dt;
        const near = aimAssistTurn([at(1)], 0, 0, 0, 1, rate, dt, cfg, seeAll);
        const far = aimAssistTurn([at(5)], 0, 0, 0, 1, rate, dt, cfg, seeAll);
        // у бік цілі: швидкість менша за звичайну, але ще додається підтягування; сумарно не більша за базову
        expect(near).toBeLessThan(base + 1e-9);
        expect(far).toBeLessThan(base + 1e-9);
        // у центрі конуса сповільнення сильніше, ніж біля краю (за відсутності підтягування, яке його частково компенсує)
        const noPull = { ...cfg, pullDegPerS: 0 };
        expect(aimAssistTurn([at(1)], 0, 0, 0, 1, rate, dt, noPull, seeAll)).toBeLessThan(aimAssistTurn([at(5)], 0, 0, 0, 1, rate, dt, noPull, seeAll));
    });

    test("підтягування: приціл повертається до цілі, навіть коли гравець провернув повз (липкий)", () => {
        // ціль праворуч на 2°, поворот вліво: звичайний рух від цілі гальмується підтягуванням у її бік
        const d = aimAssistTurn([at(2)], 0, 0, 0, -1, rate, dt, cfg, seeAll);
        expect(d).toBeGreaterThan(-rate * dt); // менше від звичайного лівого повороту
    });

    test("вага масштабує ефект: 0.5 ефект менший, ніж 1; підтягування не перескакує ціль", () => {
        const noFric = { ...cfg, frictionMax: 0 };
        const full = aimAssistTurn([at(3)], 0, 0, 0, 1, rate, dt, noFric, seeAll);
        const half = aimAssistTurn([at(3)], 0, 0, 0, 1, rate, dt, { ...noFric, weight: 0.5 }, seeAll);
        expect(full - rate * dt).toBeGreaterThan(half - rate * dt);
        // ціль майже в центрі: підтягування не більше кута до неї
        const tiny = aimAssistTurn([at(0.01)], 0, 0, 0, 1, 0, dt, { ...cfg, pullDegPerS: 100000 }, seeAll);
        expect(tiny).toBeCloseTo((0.01 * Math.PI) / 180, 6);
    });
});
