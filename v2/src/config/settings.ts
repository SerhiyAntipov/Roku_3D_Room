// Пункти меню налаштувань (англійською) і значення за замовчуванням. Логіка: map/settings-logic.ts. Застосування до двіжка й збереження: corridor-test.tsx.
// Збережені між запусками: реєстр пристрою, секція SETTINGS_SECTION, ключ SETTINGS_KEY (JSON). persist: false = лише на сесію.

import { computeMenuLayout, menuColumns, type MenuBlock, type MenuItem } from "../map/settings-logic";

export const SETTINGS_SECTION = "settings3d";
export const SETTINGS_KEY = "v1";

/**
 * Пункти меню. Порядок масиву це порядок навігації (Up/Down по черзі: лівий стовпець зверху вниз, потім правий) і збігається з порядком блоків MENU_BLOCKS.
 */
export const MENU_ITEMS: MenuItem[] = [
    // лівий стовпець: GAME
    { key: "resume", label: "RESUME", type: "action" },
    { key: "restart", label: "RESTART", type: "action" },
    { key: "exitGames", label: "EXIT TO GAMES", type: "action" },
    { key: "weapon", label: "WEAPON", type: "choice", def: "Pistol", choices: ["Pistol", "Knife"], persist: false },
    // лівий стовпець: AUDIO
    { key: "music", label: "SOUND", type: "toggle", def: true },
    { key: "musicVolume", label: "MUSIC VOLUME", type: "range", def: 40, min: 0, max: 100, step: 10 },
    { key: "sfxVolume", label: "SFX VOLUME", type: "range", def: 100, min: 0, max: 100, step: 10 },
    // правий стовпець: AIMING
    { key: "autoAim", label: "AUTO-AIM", type: "range", def: 0.5, min: 0, max: 1, step: 0.1, decimals: 1 },
    { key: "crosshair", label: "CROSSHAIR", type: "toggle", def: false },
    // правий стовпець: DISPLAY
    { key: "flashlight", label: "FLASHLIGHT", type: "toggle", def: false },
    { key: "debugHud", label: "DEBUG INFO", type: "toggle", def: true },
    // правий стовпець: GAMEPLAY
    { key: "randomEnemies", label: "RANDOM ENEMIES", type: "toggle", def: true },
    { key: "immortal", label: "IMMORTAL", type: "toggle", def: false }
];

/** Блоки меню: заголовок, стовпець і ключі пунктів (у порядку MENU_ITEMS). */
export const MENU_BLOCKS: MenuBlock[] = [
    { title: "GAME", column: 0, keys: ["resume", "restart", "exitGames", "weapon"] },
    { title: "AUDIO", column: 0, keys: ["music", "musicVolume", "sfxVolume"] },
    { title: "AIMING", column: 1, keys: ["autoAim", "crosshair"] },
    { title: "DISPLAY", column: 1, keys: ["flashlight", "debugHud"] },
    { title: "GAMEPLAY", column: 1, keys: ["randomEnemies", "immortal"] }
];

/** Геометрія меню (пікселі екрана 1280x720): стовпці, висота заголовка й рядка, відступ між блоками. */
export const MENU_GEOMETRY = { columnX: [90, 670], columnW: 520, top: 150, headingH: 36, rowH: 42, blockGap: 16 };

/** Підказка внизу меню. */
export const MENU_HELP = "UP/DOWN row   LEFT/RIGHT column   OK change   * close";

/** Індекси пунктів по стовпцях для навігації (Up/Down по рядках стовпця, Left/Right між стовпцями). */
export const MENU_COLUMNS = menuColumns(MENU_ITEMS, MENU_BLOCKS);

/** Розкладка меню в стовпцях (обчислена один раз). */
export const MENU_LAYOUT = computeMenuLayout(MENU_ITEMS, MENU_BLOCKS, MENU_GEOMETRY);

/** Екран завантаження. */
export const LOADING = {
    title: "3D ROOM BATTLE",
    loadingText: "LOADING",
    readyText: "PRESS OK",
    /** Чекати натискання OK після завантаження (інакше гра стартує сама). */
    waitForKey: false,
    /** Найдовше очікування завантаження, с: далі можна починати, навіть якщо не всі ресурси підтвердили готовність. */
    maxWaitS: 25,
    /** Вважаємо готовим при цій частці підтверджених ресурсів. */
    readyFraction: 0.98
};
