/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { compileMap } from "../compile";
import { createEnemyState, findPath, fireLineBlocked, friendlyTargetBeyond, hurtEnemy, lineOfSight, pickFlankPoint, shotSoundDue, stepEnemy, type AiConfig, type AiContext } from "../ai";
import type { CompiledMap, MapJson } from "../types";

const KNOWN = ["brick", "testBL", "testTR", "door", "stone", "wood"];
const map = compileMap(bunker1 as MapJson, { knownTextures: KNOWN, knownItems: ["coin", "ammo", "medkit", "gem"], knownEnemies: ["soldier"] }).map as CompiledMap;
const level = map.levels[0];
const origin = map.origin;

const cfg: AiConfig = { sightRange: 14, attackRange: 7, speed: 1.6, radius: 0.3, reactionS: 0.5, attackDurS: 1.29, shotTimesS: [0.15, 0.57], cooldownS: 0.8, damage: 8, hitBase: 0.9, hitFalloff: 0.08, hitMin: 0.15, pathEveryS: 0.5, painS: 0.35 };
const never = (): boolean => false;
const cellCenter = (col: number, row: number): { x: number; z: number } => ({ x: origin.x + col + 0.5, z: origin.z + (level.rows - 1 - row) + 0.5 });

describe("lineOfSight", () => {
    test("у межах однієї комірки завжди видно", () => {
        const s = level.start!;
        expect(lineOfSight(level, origin, s.x, s.z, s.x + 0.1, s.z, never)).toBe(true);
    });
    test("крізь стіну не видно", () => {
        const s = level.start!;
        expect(lineOfSight(level, origin, s.x, s.z, s.x, s.z + 80, never)).toBe(false);
    });
    test("зачинені двері закривають, відкриті ні", () => {
        const d = level.doors[0];
        const row = Math.round(level.rows - 1 - (d.z - origin.z - 0.5));
        const col = Math.round(d.x - origin.x - 0.5);
        const c = cellCenter(col, row);
        const horizontal = level.cells[row][col].type === "door";
        expect(horizontal).toBe(true);
        // шукаємо пару точок по різні боки комірки дверей
        const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
        let blockedSomewhere = false;
        for (const [ox, oz] of dirs) {
            const a = { x: c.x - ox, z: c.z - oz };
            const b = { x: c.x + ox, z: c.z + oz };
            if (lineOfSight(level, origin, a.x, a.z, b.x, b.z, never)) {
                continue;
            }
            blockedSomewhere = true;
            if (lineOfSight(level, origin, a.x, a.z, b.x, b.z, () => true)) {
                return;
            }
        }
        expect(blockedSomewhere).toBe(true);
    });
});

describe("findPath", () => {
    test("є шлях між двома комірками підлоги з'єднаної карти (старт -> ворог)", () => {
        const e = level.enemies[0];
        const s = level.start!;
        const sc = Math.floor(s.x - origin.x);
        const sr = level.rows - 1 - Math.floor(s.z - origin.z);
        const p = findPath(level, e.col, e.row, sc, sr);
        expect(p.length).toBeGreaterThan(0);
        expect(p[p.length - 1]).toBe(sr * level.cols + sc);
    });
});

describe("stepEnemy", () => {
    const mk = (px: number, pz: number, hits: number[]): AiContext => ({ level, origin, playerX: px, playerZ: pz, isDoorOpen: never, openDoor: () => undefined, rand: () => 0, onPlayerHit: d => hits.push(d) });

    test("не бачить гравця: стоїть", () => {
        const e = level.enemies[0];
        const es = createEnemyState(e.x, e.z, 3);
        const ctx = mk(e.x, e.z + 80, []);
        for (let i = 0; i < 20; i++) {
            stepEnemy(es, ctx, cfg, 0.1);
        }
        expect(es.mode).toBe("idle");
    });

    test("бачить гравця близько: реагує, зупиняється й стріляє, влучає при rand=0", () => {
        const e = level.enemies[0];
        const es = createEnemyState(e.x, e.z, 3);
        const hits: number[] = [];
        // гравець на 4 комірки в напрямку з прямою видимістю: беремо першу таку точку навколо ворога
        let px = e.x;
        let pz = e.z;
        let found = false;
        for (let a = 0; a < 16 && !found; a++) {
            for (const dist of [4, 3, 2]) {
                const x = e.x + Math.cos((a * Math.PI) / 8) * dist;
                const z = e.z + Math.sin((a * Math.PI) / 8) * dist;
                if (lineOfSight(level, origin, e.x, e.z, x, z, never) && lineOfSight(level, origin, x, z, e.x, e.z, never)) {
                    px = x;
                    pz = z;
                    found = true;
                    break;
                }
            }
        }
        expect(found).toBe(true);
        const ctx = mk(px, pz, hits);
        let sawAttack = false;
        for (let i = 0; i < 60; i++) {
            stepEnemy(es, ctx, cfg, 0.05);
            if (es.mode === "attack") {
                sawAttack = true;
            }
        }
        expect(es.alerted).toBe(true);
        expect(sawAttack).toBe(true);
        expect(hits.length).toBeGreaterThanOrEqual(2);
    });

    test("влучання: біль, потім переслідує; при hp 0 помирає й далі лише рахує час", () => {
        const e = level.enemies[0];
        const es = createEnemyState(e.x, e.z, 2);
        expect(hurtEnemy(es, 1)).toBe(false);
        expect(es.mode).toBe("pain");
        const ctx = mk(e.x, e.z + 80, []);
        stepEnemy(es, ctx, cfg, 0.2);
        expect(es.mode).toBe("pain");
        stepEnemy(es, ctx, cfg, 0.2);
        expect(es.mode).toBe("chase");
        expect(hurtEnemy(es, 1)).toBe(true);
        expect(es.mode).toBe("dead");
        stepEnemy(es, ctx, cfg, 0.5);
        expect(es.t).toBeCloseTo(0.5);
        expect(hurtEnemy(es, 1)).toBe(false);
    });

    test("мертвий не діє", () => {
        const es = createEnemyState(0, 0, 0);
        es.mode = "dead";
        stepEnemy(es, mk(0, 0, []), cfg, 1);
        expect(es.x).toBe(0);
    });
});

describe("shotSoundDue (звук раніше за спалах)", () => {
    const c: AiConfig = { ...cfg, shotTimesS: [0.4], shotSoundLeadS: 0.1 };
    test("звук лунає за lead до пострілу, один раз на постріл", () => {
        const es = createEnemyState(0, 0, 3);
        es.mode = "attack";
        es.t = 0.29;
        expect(shotSoundDue(es, c)).toBe(false);
        es.t = 0.3;
        expect(shotSoundDue(es, c)).toBe(true);
        es.t = 0.5;
        expect(shotSoundDue(es, c)).toBe(false);
    });
    test("поза атакою звуку немає, скидання при новій серії", () => {
        const es = createEnemyState(0, 0, 3);
        es.t = 1;
        expect(shotSoundDue(es, c)).toBe(false);
        es.mode = "attack";
        expect(shotSoundDue(es, c)).toBe(true);
        hurtEnemy(es, 1);
        expect(es.sfxShots).toBe(0);
    });
    test("без lead звук разом із пострілом", () => {
        const es = createEnemyState(0, 0, 3);
        es.mode = "attack";
        es.t = 0.39;
        expect(shotSoundDue(es, { ...c, shotSoundLeadS: undefined })).toBe(false);
        es.t = 0.4;
        expect(shotSoundDue(es, { ...c, shotSoundLeadS: undefined })).toBe(true);
    });
});

describe("свої на лінії вогню", () => {
    const wcfg: AiConfig = { ...cfg, lineHalfWidth: 0.4, allyBlockR: 0.4, flankAnglesDeg: [40, -40, 70, -70], flankSeparationDeg: 20, friendlyChance: 0.35, friendlyDamage: 1, friendlyBeyond: 8 };
    const P = cellCenter(28, 28); // гравець у великій залі (ряд 28)
    const R = cellCenter(25, 28); // стрілець
    const F = cellCenter(27, 28); // свій між ними
    const ctxOf = (allies: { id: number; x: number; z: number }[], hits: number[], rand: () => number = () => 0, ally?: number[]): AiContext => ({ level, origin, playerX: P.x, playerZ: P.z, isDoorOpen: never, openDoor: () => undefined, rand, onPlayerHit: d => hits.push(d), allies, onAllyHit: (id, d) => ally?.push(id * 10 + d) });
    const chasing = (x: number, z: number) => {
        const es = createEnemyState(x, z, 3);
        es.alerted = true;
        es.mode = "chase";
        es.t = 1;
        es.cooldown = 0;
        return es;
    };

    test("fireLineBlocked: союзник між ними блокує, збоку, за гравцем і за спиною не блокує", () => {
        expect(fireLineBlocked(0, 0, 10, 0, [{ id: 1, x: 5, z: 0.2 }], 0.4)).toBe(true);
        expect(fireLineBlocked(0, 0, 10, 0, [{ id: 1, x: 5, z: 1.5 }], 0.4)).toBe(false);
        expect(fireLineBlocked(0, 0, 10, 0, [{ id: 1, x: 12, z: 0 }], 0.4)).toBe(false);
        expect(fireLineBlocked(0, 0, 10, 0, [{ id: 1, x: -2, z: 0 }], 0.4)).toBe(false);
    });

    test("friendlyTargetBeyond: лише союзник за гравцем (у лоб), не між стрільцем і гравцем", () => {
        expect(friendlyTargetBeyond(0, 0, 10, 0, [{ id: 7, x: 13, z: 0.1 }], 0.4, 8)).toBe(7);
        expect(friendlyTargetBeyond(0, 0, 10, 0, [{ id: 7, x: 5, z: 0 }], 0.4, 8)).toBe(-1);
        expect(friendlyTargetBeyond(0, 0, 10, 0, [{ id: 7, x: 25, z: 0 }], 0.4, 8)).toBe(-1);
    });

    test("задній ворог за своїм не стріляє, біжить на фланг", () => {
        const es = chasing(R.x, R.z);
        const ctx = ctxOf([{ id: 1, x: F.x, z: F.z }], []);
        for (let i = 0; i < 12; i++) {
            stepEnemy(es, ctx, wcfg, 0.05);
        }
        expect(es.mode).toBe("chase");
        expect(es.flank).not.toBeNull();
        expect(Math.abs(es.z - R.z)).toBeGreaterThan(0.3); // зійшов із лінії
        expect(es.moving).toBe(true);
    });

    test("передній (за ним нікого між) стріляє, свій за спиною не заважає", () => {
        const es = chasing(F.x, F.z);
        stepEnemy(es, ctxOf([{ id: 2, x: R.x, z: R.z }], []), wcfg, 0.05);
        expect(es.mode).toBe("attack");
    });

    test("у тісному місці (нема флангової точки) чекає позаду й не стріляє", () => {
        const es = chasing(R.x, R.z);
        const ctx = ctxOf([{ id: 1, x: F.x, z: F.z }], []);
        const tight: AiConfig = { ...wcfg, flankAnglesDeg: [] };
        for (let i = 0; i < 10; i++) {
            stepEnemy(es, ctx, tight, 0.05);
        }
        expect(es.mode).toBe("chase");
        expect(es.x).toBe(R.x);
        expect(es.z).toBe(R.z);
    });

    test("свій увійшов на лінію під час серії: по гравцю не влучає", () => {
        const es = chasing(R.x, R.z);
        es.mode = "attack";
        es.t = wcfg.shotTimesS[0] + 0.01;
        const hits: number[] = [];
        stepEnemy(es, ctxOf([{ id: 1, x: F.x, z: F.z }], hits), wcfg, 0.01);
        expect(hits).toEqual([]);
    });

    test("дружній вогонь: промах зачіпає ворога за гравцем, при влучанні в гравця ні", () => {
        const B = cellCenter(31, 28); // за гравцем
        const seq = (v: number[]) => {
            let i = 0;
            return () => v[Math.min(i++, v.length - 1)];
        };
        const es = chasing(R.x, R.z);
        es.mode = "attack";
        es.t = wcfg.shotTimesS[0] + 0.01;
        const hits: number[] = [];
        const ally: number[] = [];
        stepEnemy(es, ctxOf([{ id: 3, x: B.x, z: B.z }], hits, seq([0.99, 0]), ally), wcfg, 0.01);
        expect(hits).toEqual([]);
        expect(ally).toEqual([31]);
        const es2 = chasing(R.x, R.z);
        es2.mode = "attack";
        es2.t = wcfg.shotTimesS[0] + 0.01;
        const ally2: number[] = [];
        stepEnemy(es2, ctxOf([{ id: 3, x: B.x, z: B.z }], hits, seq([0]), ally2), wcfg, 0.01);
        expect(hits).toEqual([8]);
        expect(ally2).toEqual([]);
    });

    test("колізія між ворогами: не заходить у союзника на шляху", () => {
        const es = chasing(R.x, R.z);
        const ally = { id: 1, x: R.x + 1.5, z: R.z };
        const far = { ...wcfg, attackRange: 0.5 }; // щоб ішов до гравця, а не стояв
        const ctx = ctxOf([ally], []);
        for (let i = 0; i < 40; i++) {
            stepEnemy(es, ctx, far, 0.05);
            expect(Math.hypot(es.x - ally.x, es.z - ally.z)).toBeGreaterThan(0.6);
        }
    });

    test("pickFlankPoint: точка з видимістю гравця й вільною лінією вогню, у вузькому місці null", () => {
        const es = chasing(R.x, R.z);
        const ctx = ctxOf([{ id: 1, x: F.x, z: F.z }], []);
        const pt = pickFlankPoint(es, ctx, wcfg);
        expect(pt).not.toBeNull();
        expect(lineOfSight(level, origin, pt!.x, pt!.z, P.x, P.z, never)).toBe(true);
        expect(fireLineBlocked(pt!.x, pt!.z, P.x, P.z, [{ id: 1, x: F.x, z: F.z }], 0.4)).toBe(false);
        expect(pickFlankPoint(es, ctx, { ...wcfg, flankAnglesDeg: [] })).toBeNull();
    });
});
