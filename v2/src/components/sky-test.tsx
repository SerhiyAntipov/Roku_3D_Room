// Тест неба: roll і pitch через групи. Усе небо один постер; рух = 2 оновлення на кадр.
//   outerGroup: rotation = roll навколо центру екрана (scaleRotateCenter)
//   innerGroup: translation.y = FOV * tan(pitch), тобто зсув неба вздовж власної вертикалі кадру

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
    SKY_PITCH_MAX_DEG,
    SKY_PITCH_PERIOD_S,
    SKY_ROLL_MAX_DEG,
    SKY_ROLL_PERIOD_S,
    SKY_TEX_H,
    SKY_TEX_W,
    UI_SCALE
} from "../constants";

const SkyTestDescriptor: AnchorNodeDescriptor = {
    componentName: "SkyTest",
    extends: "Group" as const,
    inputFields: {},
    outputFields: {}
};

const DEG = Math.PI / 180;
const SKY_URI = `${ARTS_BASE_URL}textures/sky_horizon_1536x1280.webp`;
const FRAME_INTERVAL_MS = 16; // крок оновлення ~60 Гц (раніше цикл крутився без паузи)

const SkyTest: AnchorNodeImplementation<typeof SkyTestDescriptor> = () => {
    let outer: DomNode | undefined;
    let inner: DomNode | undefined;
    const [hud, setHud] = createSignal("FPS -");
    console.log(`[v2] build=${APP_BUILD} res=${SCREEN_WIDTH}x${SCREEN_HEIGHT} scene=sky`);

    let running = true;
    const t0 = Date.now();
    let last = t0;
    let secStart = t0;
    let framesThisSec = 0;
    let tSet = 0;
    let rollDeg = 0;
    let pitchDeg = 0;

    const frame = (): void => {
        if (!running || outer === undefined || inner === undefined) {
            return;
        }
        const now = Date.now();
        last = now;
        const t = (now - t0) / 1000;

        rollDeg = SKY_ROLL_MAX_DEG * Math.sin((2 * Math.PI * t) / SKY_ROLL_PERIOD_S);
        pitchDeg = SKY_PITCH_MAX_DEG * Math.sin((2 * Math.PI * t) / SKY_PITCH_PERIOD_S + 1);
        const shift = FOV * Math.tan(pitchDeg * DEG);

        const tA = Date.now();
        setProp(outer, "rotation", -rollDeg * DEG);
        setProp(inner, "translation", [0, shift]);
        tSet += Date.now() - tA;

        framesThisSec++;
        if (now - secStart >= 1000) {
            setHud(`FPS ${framesThisSec}  roll ${rollDeg.toFixed(1)}  pitch ${pitchDeg.toFixed(1)}`);
            console.log(`[v2] fps=${framesThisSec} setMs=${tSet} roll=${rollDeg.toFixed(1)} pitch=${pitchDeg.toFixed(1)}`);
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
        void last;
    });

    const cx = SCREEN_WIDTH / 2;
    const cy = SCREEN_HEIGHT / 2;

    return (
        <group scale={[UI_SCALE, UI_SCALE]}>
            <group
                ref={(n: DomNode) => {
                    outer = n;
                }}
                scaleRotateCenter={[cx, cy]}
            >
                <group
                    ref={(n: DomNode) => {
                        inner = n;
                    }}
                >
                    <poster
                        uri={SKY_URI}
                        width={SKY_TEX_W}
                        height={SKY_TEX_H}
                        translation={[cx - SKY_TEX_W / 2, cy - SKY_TEX_H / 2]}
                    />
                </group>
            </group>
            {/* Нерухомий HUD: приціл по центру та текст */}
            <rectangle color="0xFFFFFFFF" width={40} height={2} translation={[cx - 20, cy - 1]} />
            <rectangle color="0xFFFFFFFF" width={2} height={40} translation={[cx - 1, cy - 20]} />
            <label
                color="0xFFFFFFFF"
                font="font:MediumSystemFont"
                text={hud()}
                translation={[40, 30]}
                width={1000}
                height={50}
            />
        </group>
    );
};

export default defineAnchorNode(SkyTestDescriptor, SkyTest);
