// Кореневий вузол застосунку: приймає клавіші від шима (FocusBoundaryBaseShim), показує один екран за станом, віддає клавіші активному екрану.
// Екрани: гра (components/corridor-test.tsx: GameScreen), заглушка вибору гри (stub-screen.tsx). Далі: старт, вибір гри, вибір сейва.

import type { AnchorNodeDescriptor, AnchorNodeImplementation } from "@roku-sdk/rsg-ts";
import { defineAnchorNode, FieldType } from "@roku-sdk/rsg-ts";
import { createEffect, createSignal, on, Show, untrack } from "@roku-sdk/solid";

import { GameScreen } from "../components/corridor-test";
import type { KeyEvt, ScreenHost, ScreenId, ScreenKeys } from "./screen-host";
import { MemTestScreen } from "./dev/memtest-screen";
import { StubScreen } from "./stub-screen";

const AppRootDescriptor: AnchorNodeDescriptor = {
    componentName: "AppRoot",
    // Клавіші приймає сам фокусований вузол (FocusBoundaryBaseShim), а не onKeyEvent сцени
    extends: "FocusBoundaryBase" as const,
    // keyEvent: { key, press } від шима; handledKeys: які клавіші вузол забирає (решта, зокрема back поза меню, йде системі)
    inputFields: { keyEvent: FieldType.Object() },
    outputFields: { handledKeys: FieldType.Object() }
};

const AppRoot: AnchorNodeImplementation<typeof AppRootDescriptor> = (inputs, outputs) => {
    const [screen, setScreen] = createSignal<ScreenId>("game");
    const [keys, setKeys] = createSignal<ScreenKeys | undefined>(undefined);

    const host: ScreenHost = {
        register: k => {
            setKeys(() => k);
            return () => {
                if (untrack(keys) === k) {
                    setKeys(undefined);
                }
            };
        }
    };

    // Клавіші, які забирає активний екран. Порожній список шим трактує як «забрати все», тому, поки екрана нема, лишаємо одну службову клавішу.
    createEffect(() => {
        const rec: Record<string, boolean> = { __none__: true };
        for (const name of keys()?.claimed() ?? []) {
            rec[name] = true;
        }
        outputs.handledKeys(rec);
    });

    // Подія від шима йде активному екрану (подія до монтажу екрана не потрапляє: реєстрації ще нема).
    createEffect(
        on(
            () => inputs.keyEvent as { key?: string; press?: boolean } | undefined,
            e => {
                if (e === undefined || e.key === undefined) {
                    return;
                }
                const ev: KeyEvt = { key: e.key, press: e.press === true };
                untrack(() => keys()?.onKey(ev));
            },
            { defer: true }
        )
    );

    return (
        <group>
            <Show when={screen() === "game"}>
                <GameScreen host={host} onExit={() => setScreen("stub")} />
            </Show>
            <Show when={screen() === "memtest"}>
                <MemTestScreen host={host} onExit={() => setScreen("stub")} />
            </Show>
            <Show when={screen() === "stub"}>
                <StubScreen host={host} onStart={() => setScreen("game")} onDev={() => setScreen("memtest")} />
            </Show>
        </group>
    );
};

export default defineAnchorNode(AppRootDescriptor, AppRoot);
