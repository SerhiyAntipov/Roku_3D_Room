/**
 * Стан ЄДИНОГО екрана завантаження (за зразком crazino-typescript/src/models/gameLoading/appLoading.ts): корінь малює його над сценою,
 * карта й сцена звітують про прогрес сюди. Смуга за одне завантаження ніколи не повертається назад (`appLoadingModel`).
 */
import { createSignal } from "@roku-sdk/solid";

import { emptyParts, type LoadingParts, loadingPercent } from "./appLoadingModel";

export function createAppLoading() {
    const [visible, setVisible] = createSignal(false);
    const [percent, setPercent] = createSignal(0);
    const [error, setError] = createSignal<string>();
    const [prompt, setPrompt] = createSignal<string>();
    let parts = emptyParts();

    /** Починається нове завантаження. */
    const begin = (): void => {
        parts = emptyParts();
        setPercent(0);
        setError(undefined);
        setPrompt(undefined);
        setVisible(true);
    };

    return {
        visible,
        percent,
        /** Показується над смугою лише при помилці завантаження. */
        error,
        /** Підказка під смугою після завершення («PRESS OK»), коли екран чекає клавішу. */
        prompt,
        begin,
        report: (next: Partial<LoadingParts>): void => {
            if (!visible()) {
                return;
            }
            parts = { ...parts, ...next };
            setPercent(previous => Math.max(previous, loadingPercent(parts)));
        },
        setPrompt: (text: string | undefined): void => {
            setPrompt(text);
        },
        fail: (message: string): void => {
            setError(message);
        },
        /** Сцена на екрані: екран завантаження зникає. */
        done: (): void => {
            setVisible(false);
        }
    };
}

export type AppLoading = ReturnType<typeof createAppLoading>;
