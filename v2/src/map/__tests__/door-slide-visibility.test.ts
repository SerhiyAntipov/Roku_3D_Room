/// <reference types="jest" />
import bunker1 from "../data/bunker1.json";
import { compileMap } from "../compile";
import { spanVisibleSpaces } from "../portals";
import { buildSpaces, spaceAt } from "../spaces";
import { buildFaceGeom, makeSpanResult, spanVisible } from "../spans";
import { slideFaceEnds, slideSide } from "../door-slide";
import type { CompiledMap, MapJson } from "../types";

const map = compileMap(bunker1 as MapJson, { knownTextures: ["brick", "testBL", "testTR", "door", "stone", "wood"] }).map as CompiledMap;
const lv = map.levels[0];
const geom = buildFaceGeom(lv);
const sp = buildSpaces(lv, map.origin, geom);

// Регресія: грань дверей, що їде, не має зникати з видимості через портали (портал у тій самій площині не повинен її закривати)
test("двері 13,28 під час зсуву лишаються видимими через портали так само, як у повному переборі", () => {
    const faces: { f: number; col: number; row: number }[] = [];
    let ci = 0;
    for (const w of lv.walls) {
        for (let c = 0; c < w.cells; c++, ci++) {
            if (w.doors[c]) faces.push({ f: ci, col: w.cellRefs[c].col, row: w.cellRefs[c].row });
        }
    }
    const mine = faces.filter(x => x.col === 13 && x.row === 28);
    const out = [0, 0, 0, 0];
    const orig = mine.map(m => ({ ax: geom.ax[m.f], az: geom.az[m.f], bx: geom.bx[m.f], bz: geom.bz[m.f], mx: geom.mx[m.f], mz: geom.mz[m.f], nx: geom.nx[m.f], nz: geom.nz[m.f] }));
    const camX = map.origin.x + 11.87;
    const camZ = map.origin.z + 5.51;
    const opt = { cx: 640, fov: 700, width: 1280, near: 0.1, maxDist: 60, minPx: 1 };
    const res = makeSpanResult(geom.count);
    const resFull = makeSpanResult(geom.count);
    for (const q of [0, 1, 4, 8, 12, 15]) {
        mine.forEach((m, k) => {
            const o = orig[k];
            const side = slideSide(o.ax, o.az, o.bx, o.bz);
            slideFaceEnds(o.ax, o.az, o.bx, o.bz, side, q, out);
            geom.ax[m.f] = out[0]; geom.az[m.f] = out[1]; geom.bx[m.f] = out[2]; geom.bz[m.f] = out[3];
        });
        const cs = spaceAt(sp, camX, camZ);
        spanVisibleSpaces(geom, sp, cs, camX, camZ, Math.PI / 2, opt, res);
        spanVisible(geom, camX, camZ, Math.PI / 2, opt, resFull);
        const inP = mine.map(m => { for (let i = 0; i < res.count; i++) if (res.faces[i] === m.f) return `vis(${res.visPx[i].toFixed(0)}px)`; return "NO"; });
        const inF = mine.map(m => { for (let i = 0; i < resFull.count; i++) if (resFull.faces[i] === m.f) return `vis(${resFull.visPx[i].toFixed(0)}px)`; return "NO"; });
        expect(inF[0]).not.toBe("NO");
        expect(inP).toEqual(inF);
    }
});
