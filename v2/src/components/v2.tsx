// Експеримент v2: каркасна 3D-кімната на вузлах <rectangle> (пул з N ліній, оновлення за кадр).

import type { AnchorNodeDescriptor, AnchorNodeImplementation } from "@roku-sdk/rsg-ts";
import { defineAnchorNode } from "@roku-sdk/rsg-ts";
import type { DomNode } from "@roku-sdk/interfaces";
import { createSignal, onCleanup, onMount, setProp } from "@roku-sdk/solid";

import {
    APP_BUILD,
    AUTO_ROTATE_DEG_PER_SEC,
    BENCH_SECONDS,
    LINE_THICKNESS,
    SCREEN_HEIGHT,
    SCREEN_WIDTH,
    UI_SCALE
} from "../constants";
import { buildRoom } from "../room/geometry";
import { HIDDEN, projectLine, type Segment } from "../room/projection";

const V2Descriptor: AnchorNodeDescriptor = {
    componentName: "V2",
    extends: "Group" as const,
    inputFields: {},
    outputFields: {}
};

const V2: AnchorNodeImplementation<typeof V2Descriptor> = () => {
    const lines = buildRoom();
    const nodes: DomNode[] = [];
    const prev: Segment[] = lines.map(() => HIDDEN);
    const [fpsText, setFpsText] = createSignal(`FPS -  lines ${lines.length}`);
    console.log(`[v2] build=${APP_BUILD} res=${SCREEN_WIDTH}x${SCREEN_HEIGHT} lines=${lines.length}`);

    let running = true;
    let yaw = 0;
    const pitch = 0;
    let last = Date.now();
    let secStart = last;
    let benchStart = last;
    let framesThisSec = 0;
    let benchFrames = 0;
    let maxFrameMs = 0;
    let benchDone = false;
    let tProj = 0;
    let tSet = 0;

    const frame = (): void => {
        if (!running) {
            return;
        }
        const now = Date.now();
        const frameMs = now - last;
        last = now;
        if (frameMs > maxFrameMs) {
            maxFrameMs = frameMs;
        }

        yaw += (AUTO_ROTATE_DEG_PER_SEC * Math.PI) / 180 * (frameMs / 1000);
        const cy = Math.cos(yaw);
        const sy = Math.sin(yaw);
        const cp = Math.cos(pitch);
        const sp = Math.sin(pitch);

        const tA = Date.now();
        const projected: Segment[] = new Array(lines.length);
        for (let i = 0; i < lines.length; i++) {
            projected[i] = projectLine(lines[i], cy, sy, cp, sp);
        }
        const tB = Date.now();
        for (let i = 0; i < lines.length; i++) {
            const seg = projected[i];
            const old = prev[i];
            if (seg === old) {
                continue;
            }
            const node = nodes[i];
            if (seg.visible) {
                setProp(node, "width", seg.w);
                setProp(node, "translation", [seg.x, seg.y]);
                setProp(node, "rotation", seg.r);
                if (!old.visible) {
                    setProp(node, "visible", true);
                }
            } else {
                setProp(node, "visible", false);
            }
            prev[i] = seg;
        }
        const tC = Date.now();
        tProj += tB - tA;
        tSet += tC - tB;

        framesThisSec++;
        benchFrames++;
        if (now - secStart >= 1000) {
            setFpsText(`FPS ${framesThisSec}  lines ${lines.length}`);
            console.log(`[v2] fps=${framesThisSec} projMs=${tProj} setMs=${tSet}`);
            tProj = 0;
            tSet = 0;
            framesThisSec = 0;
            secStart = now;
        }
        if (!benchDone && now - benchStart >= BENCH_SECONDS * 1000) {
            const avg = benchFrames / ((now - benchStart) / 1000);
            console.log(`[v2] BENCH lines=${lines.length} avgFps=${avg.toFixed(2)} maxFrameMs=${maxFrameMs}`);
            benchDone = true;
        }

        setTimeout(frame, 0);
    };

    onMount(() => {
        last = Date.now();
        secStart = last;
        benchStart = last;
        setTimeout(frame, 0);
    });
    onCleanup(() => {
        running = false;
    });

    return (
        <group scale={[UI_SCALE, UI_SCALE]}>
            {lines.map((_, i) => (
                <rectangle
                    ref={(n: DomNode) => {
                        nodes[i] = n;
                    }}
                    color="0x808080FF"
                    width={1}
                    height={LINE_THICKNESS}
                    visible={false}
                />
            ))}
            <label
                color="0xFFFFFFFF"
                font="font:MediumSystemFont"
                text={fpsText()}
                translation={[60, 40]}
                width={1200}
                height={60}
            />
        </group>
    );
};

export default defineAnchorNode(V2Descriptor, V2);
