// Крок 1: фронтальна стіна з WALL_CELLS комірок підряд (комірка 1×1, висота 1, тайл 64×64).
// Камера їздить вперед-назад по Z і хитається вздовж X. Комірки поза екраном ховаються і не оновлюються.
// Текстури чергуються (тест-стіна / цегла), щоб було видно шви між комірками.
// Екранний розмір комірки = FOV / z; постер 64×64 масштабується через scale.

import type { DomNode } from "@roku-sdk/interfaces";
import type { AnchorNodeDescriptor, AnchorNodeImplementation } from "@roku-sdk/rsg-ts";
import { defineAnchorNode } from "@roku-sdk/rsg-ts";
import { createSignal, onCleanup, onMount, setProp } from "@roku-sdk/solid";

import {
    APP_BUILD,
    ARTS_BASE_URL,
    CAM_X_AMP,
    CAM_X_PERIOD_S,
    FOV,
    SCREEN_HEIGHT,
    SCREEN_WIDTH,
    UI_SCALE,
    WALL_CELL,
    WALL_CELLS,
    WALL_HEIGHT,
    WALL_TEX_PX,
    WALL_Z_MAX,
    WALL_Z_MIN,
    WALL_Z_PERIOD_S
} from "../constants";

const WallTestDescriptor: AnchorNodeDescriptor = {
    componentName: "WallTest",
    extends: "Group" as const,
    inputFields: {},
    outputFields: {}
};

const FRAME_INTERVAL_MS = 16;
const CX = SCREEN_WIDTH / 2;
const CY = SCREEN_HEIGHT / 2;
const TEX = [`${ARTS_BASE_URL}textures/wall_test_64.webp`, `${ARTS_BASE_URL}textures/wall_brick_64.webp`];

// Центри комірок по осі X (світові одиниці), стіна симетрична відносно x = 0
const CELL_X: number[] = Array.from({ length: WALL_CELLS }, (_, i) => (i - (WALL_CELLS - 1) / 2) * WALL_CELL);

const WallTest: AnchorNodeImplementation<typeof WallTestDescriptor> = () => {
    const nodes: (DomNode | undefined)[] = new Array(WALL_CELLS).fill(undefined);
    const shown: boolean[] = new Array(WALL_CELLS).fill(true);
    const [hud, setHud] = createSignal("FPS -");
    console.log(`[v2] build=${APP_BUILD} res=${SCREEN_WIDTH}x${SCREEN_HEIGHT} scene=wall cells=${WALL_CELLS}`);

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
        const z = (WALL_Z_MAX + WALL_Z_MIN) / 2 + ((WALL_Z_MAX - WALL_Z_MIN) / 2) * Math.sin((2 * Math.PI * t) / WALL_Z_PERIOD_S);
        const camX = CAM_X_AMP * Math.sin((2 * Math.PI * t) / CAM_X_PERIOD_S);

        // Екранний розмір комірки: ширина = FOV * WALL_CELL / z, висота = FOV * WALL_HEIGHT / z.
        const w = (FOV * WALL_CELL) / z;
        const h = (FOV * WALL_HEIGHT) / z;
        const sx = w / WALL_TEX_PX;
        const sy = h / WALL_TEX_PX;

        const tA = Date.now();
        visibleCount = 0;
        for (let i = 0; i < WALL_CELLS; i++) {
            const node = nodes[i] as DomNode;
            const cx = CX + ((CELL_X[i] - camX) / z) * FOV;
            const left = cx - w / 2;
            const onScreen = left + w > 0 && left < SCREEN_WIDTH;
            if (!onScreen) {
                if (shown[i]) {
                    setProp(node, "visible", false);
                    shown[i] = false;
                }
                continue;
            }
            visibleCount++;
            if (!shown[i]) {
                setProp(node, "visible", true);
                shown[i] = true;
            }
            setProp(node, "scale", [sx, sy]);
            setProp(node, "translation", [left, CY - h / 2]);
        }
        tSet += Date.now() - tA;

        framesThisSec++;
        if (now - secStart >= 1000) {
            setHud(`FPS ${framesThisSec}  z ${z.toFixed(2)}  камера x ${camX.toFixed(2)}  видно ${visibleCount}/${WALL_CELLS}`);
            console.log(
                `[v2] fps=${framesThisSec} setMs=${tSet} z=${z.toFixed(2)} camX=${camX.toFixed(2)} cellPx=${Math.round(w)}x${Math.round(h)} visible=${visibleCount}`
            );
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
            {CELL_X.map((_, i) => (
                <poster
                    ref={(n: DomNode) => {
                        nodes[i] = n;
                    }}
                    uri={TEX[i % 2]}
                    width={WALL_TEX_PX}
                    height={WALL_TEX_PX}
                />
            ))}
            <label color="0xFFFFFFFF" font="font:MediumSystemFont" text={hud()} translation={[40, 30]} width={1200} height={50} />
        </group>
    );
};

export default defineAnchorNode(WallTestDescriptor, WallTest);
