// Крок 1: фронтальні стіни (комірка 1×1, висота 1). Камера їздить вперед-назад по осі Z.
// Одна стіна з тест-текстурою і сусідня комірка з цеглою (порівняти вигляд при WebP q90).
// Екранний розмір = FOV / z (комірка 1 одиниця); постер 64×64 масштабується через scale.

import type { DomNode } from "@roku-sdk/interfaces";
import type { AnchorNodeDescriptor, AnchorNodeImplementation } from "@roku-sdk/rsg-ts";
import { defineAnchorNode } from "@roku-sdk/rsg-ts";
import { createSignal, onCleanup, onMount, setProp } from "@roku-sdk/solid";

import {
    APP_BUILD,
    ARTS_BASE_URL,
    FOV,
    SCREEN_HEIGHT,
    SCREEN_WIDTH,
    UI_SCALE,
    WALL_CELL,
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

// Центри двох сусідніх комірок карти по осі X (світові одиниці): тест-текстура і цегла
const WALL_X = [0, WALL_CELL];
const TEX = [`${ARTS_BASE_URL}textures/wall_test_64.webp`, `${ARTS_BASE_URL}textures/wall_brick_64.webp`];

const WallTest: AnchorNodeImplementation<typeof WallTestDescriptor> = () => {
    const nodes: (DomNode | undefined)[] = [undefined, undefined];
    const [hud, setHud] = createSignal("FPS -");
    console.log(`[v2] build=${APP_BUILD} res=${SCREEN_WIDTH}x${SCREEN_HEIGHT} scene=wall`);

    let running = true;
    const t0 = Date.now();
    let secStart = t0;
    let framesThisSec = 0;
    let tSet = 0;

    const frame = (): void => {
        if (!running || nodes[0] === undefined || nodes[1] === undefined) {
            return;
        }
        const now = Date.now();
        const t = (now - t0) / 1000;
        const z = (WALL_Z_MAX + WALL_Z_MIN) / 2 + ((WALL_Z_MAX - WALL_Z_MIN) / 2) * Math.sin((2 * Math.PI * t) / WALL_Z_PERIOD_S);

        // Екранний розмір комірки: ширина = FOV * WALL_CELL / z, висота = FOV * WALL_HEIGHT / z.
        const w = (FOV * WALL_CELL) / z;
        const h = (FOV * WALL_HEIGHT) / z;
        const sx = w / WALL_TEX_PX;
        const sy = h / WALL_TEX_PX;

        const tA = Date.now();
        for (let i = 0; i < 2; i++) {
            const cx = CX + (WALL_X[i] / z) * FOV;
            setProp(nodes[i] as DomNode, "scale", [sx, sy]);
            setProp(nodes[i] as DomNode, "translation", [cx - w / 2, CY - h / 2]);
        }
        tSet += Date.now() - tA;

        framesThisSec++;
        if (now - secStart >= 1000) {
            setHud(`FPS ${framesThisSec}  z ${z.toFixed(2)}  стіна ${Math.round(w)}x${Math.round(h)} px`);
            console.log(`[v2] fps=${framesThisSec} setMs=${tSet} z=${z.toFixed(2)} wallPx=${Math.round(w)}x${Math.round(h)}`);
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
            {TEX.map((uri, i) => (
                <poster
                    ref={(n: DomNode) => {
                        nodes[i] = n;
                    }}
                    uri={uri}
                    width={WALL_TEX_PX}
                    height={WALL_TEX_PX}
                />
            ))}
            <label color="0xFFFFFFFF" font="font:MediumSystemFont" text={hud()} translation={[40, 30]} width={1100} height={50} />
        </group>
    );
};

export default defineAnchorNode(WallTestDescriptor, WallTest);
