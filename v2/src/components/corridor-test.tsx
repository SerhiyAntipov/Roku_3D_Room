// Крок 4: коридор. Камера їздить вперед-назад із поворотом (yaw) і хитанням по X.
// Кожна комірка стіни має вузли для ПЯТИ рівнів поділу: 16, 8, 4, 2 смуги (ширини 4/8/16/32 px) і 1 цілий постер (64 px).
// Показується один рівень: найгрубіший, при якому ступінь між сусідніми шматками (різниця висот країв комірки / кількість смуг)
// не перевищує STEP_MAX_PX. Перехід на грубший рівень із гістерезисом (STEP_HYST), на тонший негайно.
// Межі смуг рівномірні за світовою довжиною (перспективна корекція), на екрані нерівні. Камера на висоті середини кімнати.

import type { DomNode } from "@roku-sdk/interfaces";
import type { AnchorNodeDescriptor, AnchorNodeImplementation } from "@roku-sdk/rsg-ts";
import { defineAnchorNode } from "@roku-sdk/rsg-ts";
import { createSignal, onCleanup, onMount, setProp } from "@roku-sdk/solid";

import {
    APP_BUILD,
    ARTS_BASE_URL,
    ASSET_VERSION,
    CORRIDOR_CAM_X_AMP,
    CORRIDOR_CAM_YAW_AMP_DEG,
    CORRIDOR_CAM_Z_MAX,
    CORRIDOR_CAM_Z_MIN,
    CORRIDOR_CAM_Z_PERIOD_S,
    FOV,
    LEVEL_STRIPS,
    NEAR_PLANE,
    ROOM_HEIGHT_CELLS,
    ROOM_HEIGHT_WORLD,
    SCREEN_HEIGHT,
    SCREEN_WIDTH,
    SEAM_OVERLAP_PX,
    STEP_HYST,
    STEP_MAX_PX,
    UI_SCALE,
    WALL_TEX_H_PX,
    WALL_CELL,
    WALL_TEX_W_PX
} from "../constants";
import { texName, WALLS } from "../room/corridor";

const CorridorDescriptor: AnchorNodeDescriptor = {
    componentName: "CorridorTest",
    extends: "Group" as const,
    inputFields: {},
    outputFields: {}
};

const FRAME_INTERVAL_MS = 16;
const CX = SCREEN_WIDTH / 2;
const CY = SCREEN_HEIGHT / 2;
const DEG = Math.PI / 180;

// Рівні від тонкого (0) до грубого (5): n смуг на комірку, ширина смуги w px у файлі = ширина текстури / n
const LEVELS = LEVEL_STRIPS.map(n => ({ n, w: WALL_TEX_W_PX / n }));
const NL = LEVELS.length;

interface Cell {
    name: string; // набір текстур
}
const CELLS: Cell[] = [];
WALLS.forEach(w => {
    for (let c = 0; c < w.cells; c++) {
        CELLS.push({ name: texName(w.kind(c)) });
    }
});
const NCELLS = CELLS.length;
const NODES = NCELLS * LEVELS.reduce((a, l) => a + l.n, 0);

const levelUri = (name: string, level: number, k: number): string => {
    const l = LEVELS[level];
    if (l.n === 1) {
        return `${ARTS_BASE_URL}textures/${name}.webp?v=${ASSET_VERSION}`;
    }
    return `${ARTS_BASE_URL}textures/strips/${name}_w${l.w}/${name}_strip${String(k).padStart(2, "0")}.webp?v=${ASSET_VERSION}`;
};

const Corridor: AnchorNodeImplementation<typeof CorridorDescriptor> = () => {
    // вузли й стан «показано» за рівнями: індекс = комірка * n + k
    const nodes: (DomNode | undefined)[][] = LEVELS.map(l => new Array(NCELLS * l.n).fill(undefined));
    const shown: boolean[][] = LEVELS.map(l => new Array(NCELLS * l.n).fill(false)); // збігається з visible={false} у JSX
    const cur: number[] = new Array(NCELLS).fill(-1); // поточний рівень комірки, -1 = прихована
    const [hud, setHud] = createSignal("FPS -");
    console.log(`[v2] build=${APP_BUILD} res=${SCREEN_WIDTH}x${SCREEN_HEIGHT} scene=corridor cells=${NCELLS} nodes=${NODES} roomH=${ROOM_HEIGHT_CELLS} tex=${WALL_TEX_W_PX}x${WALL_TEX_H_PX} stepMax=${STEP_MAX_PX}`);

    let running = true;
    const t0 = Date.now();
    let secStart = t0;
    let framesThisSec = 0;
    let tSet = 0;
    let visibleCount = 0;
    const cellsPerLevel: number[] = new Array(NL).fill(0);

    const ready = (): boolean => nodes.every(arr => arr.every(n => n !== undefined));

    const hideLevel = (ci: number, level: number): void => {
        const n = LEVELS[level].n;
        const sh = shown[level];
        const nd = nodes[level];
        for (let k = 0; k < n; k++) {
            const si = ci * n + k;
            if (sh[si]) {
                setProp(nd[si] as DomNode, "visible", false);
                sh[si] = false;
            }
        }
    };
    const hideCell = (ci: number): void => {
        if (cur[ci] >= 0) {
            hideLevel(ci, cur[ci]);
            cur[ci] = -1;
        }
    };

    /** Малює комірку на рівні `level` (межі рівномірні за світовою довжиною). */
    const drawCell = (ci: number, level: number, x0: number, z0: number, x1: number, z1: number): void => {
        const n = LEVELS[level].n;
        const nd = nodes[level];
        const sh = shown[level];
        let prevOk = false;
        let prevLeft = 0;
        let prevZ = 0;
        for (let k = 0; k <= n; k++) {
            const u = k / n;
            const sx = x0 + (x1 - x0) * u;
            const sz = z0 + (z1 - z0) * u;
            const ok = sz > NEAR_PLANE;
            const left = ok ? CX + (sx / sz) * FOV : 0;
            if (k > 0) {
                const si = ci * n + (k - 1);
                const node = nd[si] as DomNode;
                const wd = left - prevLeft;
                if (ok && prevOk && wd > 0 && left > 0 && prevLeft < SCREEN_WIDTH) {
                    if (!sh[si]) {
                        setProp(node, "visible", true);
                        sh[si] = true;
                    }
                    const h = (FOV * ROOM_HEIGHT_WORLD * WALL_CELL) / ((prevZ + sz) / 2);
                    setProp(node, "width", wd + SEAM_OVERLAP_PX);
                    setProp(node, "height", h);
                    setProp(node, "translation", [prevLeft, CY - h / 2]);
                    visibleCount++;
                } else if (sh[si]) {
                    setProp(node, "visible", false);
                    sh[si] = false;
                }
            }
            prevOk = ok;
            prevLeft = left;
            prevZ = sz;
        }
    };

    const frame = (): void => {
        if (!running || !ready()) {
            return;
        }
        const now = Date.now();
        const t = (now - t0) / 1000;

        // Камера: їде вперед-назад, хитається по X, поворот yaw
        const zMid = (CORRIDOR_CAM_Z_MAX + CORRIDOR_CAM_Z_MIN) / 2;
        const zAmp = (CORRIDOR_CAM_Z_MAX - CORRIDOR_CAM_Z_MIN) / 2;
        const camZ = zMid + zAmp * Math.sin((2 * Math.PI * t) / CORRIDOR_CAM_Z_PERIOD_S - Math.PI / 2);
        const camX = CORRIDOR_CAM_X_AMP * Math.sin((2 * Math.PI * t) / 7);
        const yaw = CORRIDOR_CAM_YAW_AMP_DEG * DEG * Math.sin((2 * Math.PI * t) / 9);
        const cy = Math.cos(yaw);
        const sy = Math.sin(yaw);

        const tA = Date.now();
        visibleCount = 0;
        cellsPerLevel.fill(0);
        let ci = 0;
        for (let wi = 0; wi < WALLS.length; wi++) {
            const w = WALLS[wi];
            // кінці стіни в просторі камери
            const dax = w.ax - camX;
            const daz = w.az - camZ;
            const dbx = w.bx - camX;
            const dbz = w.bz - camZ;
            const Ax = dax * cy - daz * sy;
            const Az = dax * sy + daz * cy;
            const Bx = dbx * cy - dbz * sy;
            const Bz = dbx * sy + dbz * cy;
            const facing = (Bx - Ax) * Az - (Bz - Az) * Ax > 0; // видима сторона звернена до камери
            const N = w.cells;

            for (let c = 0; c < N; c++, ci++) {
                if (!facing) {
                    hideCell(ci);
                    continue;
                }
                const t0c = c / N;
                const t1c = (c + 1) / N;
                const x0 = Ax + (Bx - Ax) * t0c;
                const z0 = Az + (Bz - Az) * t0c;
                const x1 = Ax + (Bx - Ax) * t1c;
                const z1 = Az + (Bz - Az) * t1c;
                if (z0 < NEAR_PLANE && z1 < NEAR_PLANE) {
                    hideCell(ci);
                    continue;
                }

                // Вибір рівня: найгрубіший, при якому ступінь <= ліміту. Якщо кінець за near plane, найтонший.
                let desired = 0;
                if (z0 > NEAR_PLANE && z1 > NEAR_PLANE) {
                    const dh = Math.abs((FOV * ROOM_HEIGHT_WORLD) / z0 - (FOV * ROOM_HEIGHT_WORLD) / z1);
                    desired = 0;
                    for (let L = NL - 1; L >= 0; L--) {
                        if (dh / LEVELS[L].n <= STEP_MAX_PX) {
                            desired = L;
                            break;
                        }
                    }
                    // гістерезис: на грубіший рівень лише коли ступінь помітно менший за ліміт
                    const curL = cur[ci];
                    if (curL >= 0 && desired > curL) {
                        let L = curL;
                        while (L < desired && dh / LEVELS[L + 1].n <= STEP_MAX_PX * STEP_HYST) {
                            L++;
                        }
                        desired = L;
                    }
                }
                if (cur[ci] !== desired) {
                    if (cur[ci] >= 0) {
                        hideLevel(ci, cur[ci]);
                    }
                    cur[ci] = desired;
                }
                cellsPerLevel[desired]++;
                drawCell(ci, desired, x0, z0, x1, z1);
            }
        }
        tSet += Date.now() - tA;

        framesThisSec++;
        if (now - secStart >= 1000) {
            const lv = cellsPerLevel.join("/");
            setHud(`FPS ${framesThisSec}  z ${camZ.toFixed(1)}  yaw ${(yaw / DEG).toFixed(0)}  вузлів ${visibleCount}  комірок за рівнями(${LEVEL_STRIPS.join("/")}) ${lv}`);
            console.log(`[v2] fps=${framesThisSec} setMs=${tSet} visible=${visibleCount}/${NODES} levels=${lv} camZ=${camZ.toFixed(2)} yaw=${(yaw / DEG).toFixed(1)}`);
            framesThisSec = 0;
            tSet = 0;
            secStart = now;
        }
        setTimeout(frame, FRAME_INTERVAL_MS);
    };

    onMount(() => {
        setTimeout(frame, FRAME_INTERVAL_MS);
    });
    onCleanup(() => {
        running = false;
    });

    return (
        <group scale={[UI_SCALE, UI_SCALE]}>
            {CELLS.map((cell, ciq) => (
                <group>
                    {LEVELS.map((l, L) =>
                        Array.from({ length: l.n }, (_, k) => (
                            <poster
                                ref={(n: DomNode) => {
                                    nodes[L][ciq * l.n + k] = n;
                                }}
                                visible={false}
                                width={l.w}
                                height={WALL_TEX_H_PX}
                                uri={levelUri(cell.name, L, k)}
                            />
                        ))
                    )}
                </group>
            ))}
            <label color="0xFFFFFFFF" font="font:MediumSystemFont" text={hud()} translation={[40, 30]} width={1250} height={50} />
        </group>
    );
};

export default defineAnchorNode(CorridorDescriptor, Corridor);
