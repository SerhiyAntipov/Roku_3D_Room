/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { compileMap } from "../compile";
import { createEnemyState, findPath, hurtEnemy, lineOfSight, shotSoundDue, stepEnemy, type AiConfig, type AiContext } from "../ai";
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
