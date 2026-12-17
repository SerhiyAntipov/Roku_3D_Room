// Крок 2: коса стіна WALL_TILES × WALL_ROWS комірок смугами з перспективною корекцією.
// Стіна: від A = (WALL_START_X, WALL_START_Z) у напрямку кута WALL_ANGLE_DEG, довжина WALL_TILES комірок (1 тайл 64×64 на комірку),
// WALL_ROWS рядів заввишки (ряд 0 на рівні очей, далі вгору). Тест-текстура лише в лівому нижньому і правому верхньому тайлах, решта цегла.
// Кожен тайл нарізаний на смуги шириною STRIP_W px (файли на CDN). Для смуги:
//   - межі смуги на екрані = проєкція точок стіни за ПОЗДОВЖНЬОЮ світовою координатою (рівномірною за текстурою),
//     тому на екрані смуги нерівної ширини (ближчі ширші): це і є перспективна корекція текстури;
//   - висота смуги = FOV / z у її центрі (для площини висота лінійна за екранним x).
// Камера хитається по X і Z. Невидимі смуги ховаються й не оновлюються.

import type { DomNode } from "@roku-sdk/interfaces";
import type { AnchorNodeDescriptor, AnchorNodeImplementation } from "@roku-sdk/rsg-ts";
import { defineAnchorNode } from "@roku-sdk/rsg-ts";
import { createSignal, onCleanup, onMount, setProp } from "@roku-sdk/solid";

import {
    APP_BUILD,
    ARTS_BASE_URL,
    FOV,
    NEAR_PLANE,
    SCREEN_HEIGHT,
    SCREEN_WIDTH,
    SEAM_OVERLAP_PX,
    SIZE_MODE,
    STRIP_CAM_X_AMP,
    STRIP_CAM_Z_AMP,
    STRIP_TILE_H_PX,
    STRIP_W,
    UI_SCALE,
    WALL_ANGLE_DEG,
    WALL_CELL,
    WALL_HEIGHT,
    WALL_ROWS,
    WALL_START_X,
    WALL_START_Z,
    WALL_TEX_PX,
    WALL_TILES
} from "../constants";

const StripWallDescriptor: AnchorNodeDescriptor = {
    componentName: "StripWallTest",
    extends: "Group" as const,
    inputFields: {},
    outputFields: {}
};

const FRAME_INTERVAL_MS = 16;
const CX = SCREEN_WIDTH / 2;
const CY = SCREEN_HEIGHT / 2;
const K = Math.floor(WALL_TEX_PX / STRIP_W); // смуг у тайлі
const TILE_CELLS_H = STRIP_TILE_H_PX / WALL_TEX_PX; // висота тайла в комірках: 1 або 2
const ROWS_T = Math.floor(WALL_ROWS / TILE_CELLS_H); // рядів тайлів
const PER_ROW = WALL_TILES * K; // смуг у ряду
const TOTAL = PER_ROW * ROWS_T; // смуг у стіні
const L = WALL_TILES * WALL_CELL; // довжина стіни, світові одиниці
const ANG = (WALL_ANGLE_DEG * Math.PI) / 180;
const DIRX = Math.cos(ANG);
const DIRZ = Math.sin(ANG);

// Тест-текстура лише в лівому нижньому (тайл 0, ряд 0) і правому верхньому (останній тайл, останній ряд) тайлах
const isFirst = (tile: number, row: number): boolean => tile === 0 && row === 0;
const isLast = (tile: number, row: number): boolean => tile === WALL_TILES - 1 && row === ROWS_T - 1;

const stripUri = (tile: number, row: number, j: number): string => {
    // Імена наборів залежать від висоти тайла (= висота кімнати): 64 -> wall_brick_64; 128 -> wall_brick_64x128 тощо
    const brick = STRIP_TILE_H_PX === WALL_TEX_PX ? "wall_brick_64" : `wall_brick_64x${STRIP_TILE_H_PX}`;
    const testBL = STRIP_TILE_H_PX === WALL_TEX_PX ? "wall_test_64" : `wall_test_bl_64x${STRIP_TILE_H_PX}`;
    const testTR = STRIP_TILE_H_PX === WALL_TEX_PX ? "wall_test_64" : `wall_test_tr_64x${STRIP_TILE_H_PX}`;
    // лівий нижній кут: тест унизу, правий верхній: тест угорі, решта цегла
    const set = isFirst(tile, row) ? testBL : isLast(tile, row) ? testTR : brick;
    return `${ARTS_BASE_URL}textures/strips/${set}_w${STRIP_W}/${set}_strip${String(j).padStart(2, "0")}.webp`;
};
const URIS: string[] = [];
for (let r = 0; r < ROWS_T; r++) {
    for (let t = 0; t < WALL_TILES; t++) {
        for (let j = 0; j < K; j++) {
            URIS.push(stripUri(t, r, j));
        }
    }
}

const StripWall: AnchorNodeImplementation<typeof StripWallDescriptor> = () => {
    const nodes: (DomNode | undefined)[] = new Array(TOTAL).fill(undefined);
    const shown: boolean[] = new Array(TOTAL).fill(false); // збігається з visible={false} у JSX; перший кадр вмикає потрібні смуги
    const bx: number[] = new Array(PER_ROW + 1).fill(0); // екранний x межі (спільний для всіх рядів)
    const bz: number[] = new Array(PER_ROW + 1).fill(0); // глибина межі
    const [hud, setHud] = createSignal("FPS -");
    console.log(`[v2] build=${APP_BUILD} res=${SCREEN_WIDTH}x${SCREEN_HEIGHT} scene=strips w=${STRIP_W} strips=${TOTAL} rows=${ROWS_T} tileH=${STRIP_TILE_H_PX} mode=${SIZE_MODE}`);

    let running = true;
    const t0 = Date.now();
    let secStart = t0;
    let framesThisSec = 0;
    let tSet = 0;
    let visibleCount = 0;

    const frame = (): void => {
        if (!running || nodes.some(n => n === undefined)) {
            return;
        }
        const now = Date.now();
        const t = (now - t0) / 1000;
        const camX = STRIP_CAM_X_AMP * Math.sin((2 * Math.PI * t) / 12);
        const camZ = STRIP_CAM_Z_AMP * Math.sin((2 * Math.PI * t) / 9);

        // Межі смуг: s рівномірне за текстурою, точка стіни -> простір камери -> екран
        for (let i = 0; i <= PER_ROW; i++) {
            const s = (i / PER_ROW) * L;
            const xc = WALL_START_X + s * DIRX - camX;
            const zc = WALL_START_Z + s * DIRZ - camZ;
            bz[i] = zc;
            bx[i] = zc > NEAR_PLANE ? CX + (xc / zc) * FOV : Number.NaN;
        }

        const tA = Date.now();
        visibleCount = 0;
        for (let idx = 0; idx < TOTAL; idx++) {
            const row = Math.floor(idx / PER_ROW);
            const i = idx - row * PER_ROW;
            const node = nodes[idx] as DomNode;
            const left = bx[i];
            const w = bx[i + 1] - left;
            const zMid = (bz[i] + bz[i + 1]) / 2;
            const h = zMid > NEAR_PLANE ? (FOV * WALL_HEIGHT * TILE_CELLS_H) / zMid : 0;
            const centerY = (row * TILE_CELLS_H + (TILE_CELLS_H - 1) / 2) * WALL_HEIGHT; // центр тайла по висоті (світові одиниці)
            const top = CY - (centerY / zMid) * FOV - h / 2;
            const ok =
                !Number.isNaN(left) && !Number.isNaN(bx[i + 1]) && w > 0 && h > 0 && left + w > 0 && left < SCREEN_WIDTH && top + h > 0 && top < SCREEN_HEIGHT;
            if (!ok) {
                if (shown[idx]) {
                    setProp(node, "visible", false);
                    shown[idx] = false;
                }
                continue;
            }
            visibleCount++;
            if (!shown[idx]) {
                setProp(node, "visible", true);
                shown[idx] = true;
            }
            const wDraw = w + SEAM_OVERLAP_PX;
            if (SIZE_MODE === "wh") {
                setProp(node, "width", wDraw);
                setProp(node, "height", h);
            } else {
                setProp(node, "scale", [wDraw / STRIP_W, h / STRIP_TILE_H_PX]);
            }
            setProp(node, "translation", [left, top]);
        }
        tSet += Date.now() - tA;

        framesThisSec++;
        if (now - secStart >= 1000) {
            setHud(`FPS ${framesThisSec}  смуг ${TOTAL} (${STRIP_W}px, ${WALL_TILES}x${ROWS_T}, тайл ${STRIP_TILE_H_PX})  видно ${visibleCount}  режим ${SIZE_MODE}`);
            console.log(`[v2] fps=${framesThisSec} setMs=${tSet} visible=${visibleCount}/${TOTAL} camX=${camX.toFixed(2)} camZ=${camZ.toFixed(2)}`);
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
            {URIS.map((uri, i) => (
                <poster
                    ref={(n: DomNode) => {
                        nodes[i] = n;
                    }}
                    visible={false}
                    width={STRIP_W}
                    height={STRIP_TILE_H_PX}
                    uri={uri}
                />
            ))}
            <label color="0xFFFFFFFF" font="font:MediumSystemFont" text={hud()} translation={[40, 30]} width={1200} height={50} />
        </group>
    );
};

export default defineAnchorNode(StripWallDescriptor, StripWall);
