/**
 * Правила смуги екрана завантаження (чиста логіка, за зразком crazino-typescript/src/models/gameLoading/appLoadingModel.ts).
 *
 * Частини завантаження, кожна 0..1, зі своєю часткою смуги:
 *  - `map`      0..10 %  запит карти з CDN: прогресу нема, смуга повзе (`creep`), поки не прийде відповідь;
 *  - `art`     10..75 %  постери (стіни, предмети, вороги, зброя, панель) і звуки: справжній прогрес (готових / усіх);
 *  - `settings` 75..80 % збережені налаштування прочитані з реєстру пристрою;
 *  - `scene`   80..100 % сцена побудована й готова до кадрів.
 */
export interface LoadingParts {
    map: number;
    art: number;
    settings: number;
    scene: number;
}

const SHARES: LoadingParts = { map: 10, art: 65, settings: 5, scene: 20 };

export const emptyParts = (): LoadingParts => ({ map: 0, art: 0, settings: 0, scene: 0 });

const clamp = (value: number): number => (Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0);

/** Відсоток смуги (0..100). */
export function loadingPercent(parts: LoadingParts): number {
    const names = Object.keys(SHARES) as (keyof LoadingParts)[];
    const total = names.reduce((sum, name) => sum + SHARES[name], 0);
    const done = names.reduce((sum, name) => sum + SHARES[name] * clamp(parts[name]), 0);
    return Math.floor((done / total) * 100);
}

/** Рух запиту без прогресу: спершу швидко, далі повільніше, ніколи не завершується до відповіді. */
export const creep = (elapsedMs: number): number => 0.95 * (1 - Math.exp(-Math.max(0, elapsedMs) / 1500));
