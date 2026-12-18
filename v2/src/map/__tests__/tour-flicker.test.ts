/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { compileMap } from "../compile";
import { spanVisibleSpaces } from "../portals";
import { buildSpaces, spaceAt } from "../spaces";
import { buildFaceGeom, makeSpanResult, spanVisible } from "../spans";
import { buildTour } from "../tour";
import { TOURS } from "../../config/tour";
import type { CompiledMap, MapJson } from "../types";

const map = compileMap(bunker1 as MapJson, { knownTextures: ["brick", "testBL", "testTR", "door", "stone", "wood"] }).map as CompiledMap;
const lv = map.levels[0];
const geom = buildFaceGeom(lv);
const sp = buildSpaces(lv, map.origin, geom);
const tour = buildTour(TOURS.bunker1);

describe("моргання при вході в простір", () => {
    test("уздовж усього туру (крок 0.02, три кути огляду) видимість через портали збігається з повною, також біля порталів упритул", () => {
        const open = new Set<string>();
        for (const d of lv.doors) {
            for (let s = 0; s < tour.total; s += 0.25) {
                const p = tour.poseAt(s);
                if (Math.hypot(p.x - d.x, p.z - d.z) <= 0.7) {
                    open.add(`${d.col},${d.row}`);
                    break;
                }
            }
        }
        const doorOf = new Map<number, string>();
        let ci = 0;
        for (const w of lv.walls) {
            for (let c = 0; c < w.cells; c++, ci++) {
                if (w.doors[c]) {
                    doorOf.set(ci, `${w.cellRefs[c].col},${w.cellRefs[c].row}`);
                }
            }
        }
        const opt = { cx: 640, fov: 700, width: 1280, near: 0.1, maxDist: 60, minPx: 1, hidden: (f: number): boolean => open.has(doorOf.get(f) ?? "") };
        const full = makeSpanResult(geom.count);
        const part = makeSpanResult(geom.count);
        let frames = 0;
        let diff = 0;
        for (let s = 0; s < tour.total; s += 0.02) {
            const p = tour.poseAt(s);
            for (const sway of [-0.31, 0, 0.31]) {
                spanVisible(geom, p.x, p.z, p.yaw + sway, opt, full);
                spanVisibleSpaces(geom, sp, spaceAt(sp, p.x, p.z), p.x, p.z, p.yaw + sway, opt, part);
                frames++;
                const a = new Set<number>();
                for (let i = 0; i < full.count; i++) {
                    a.add(full.faces[i]);
                }
                let d = 0;
                for (let i = 0; i < part.count; i++) {
                    if (!a.delete(part.faces[i])) {
                        d++;
                    }
                }
                diff += d + a.size > 0 ? 1 : 0;
            }
        }
        expect(frames).toBeGreaterThan(20000);
        expect(diff).toBe(0);
    });
});
