// Вороги: тип у карті (enemies[].type) = ключ тут. Кадри 128x256 (enemies/<тип>_<кадр>.webp), смуги 8x16 px
// (enemies/strips/<тип>_<кадр>_w16/<тип>_<кадр>_stripNN.webp). Ворог завжди дивиться на гравця (один вигляд), основа на рядку 248 із 256.

export interface EnemyType {
    label: string;
    /** Розмір спрайта (світові одиниці): ширина полотна 128 px і висота 256 px. */
    width: number;
    height: number;
    hp: number;
}

export const ENEMY_TYPES: Record<string, EnemyType> = {
    soldier: { label: "солдат", width: 0.8, height: 1.6, hp: 3 }
};

export const KNOWN_ENEMIES = Object.keys(ENEMY_TYPES);

/** Кадри: індекс кадру = позиція в масиві. walk0..walk9 цикл ходьби (10 кадрів), shoot1..shoot9 анімація стрільби (shoot2 і shoot5 це постріли зі спалахом), інших кадрів поки немає (падіння, біль, труп додамо, коли буде арт). */
export const ENEMY_FRAMES = ["walk0", "walk1", "walk2", "walk3", "walk4", "walk5", "walk6", "walk7", "walk8", "walk9", "shoot1", "shoot2", "shoot3", "shoot4", "shoot5", "shoot6", "shoot7", "shoot8", "shoot9"] as const;
export type EnemyFrame = (typeof ENEMY_FRAMES)[number];
/** Індекси кадрів ходьби по порядку циклу. */
export const ENEMY_WALK_FRAMES: number[] = ENEMY_FRAMES.map((n, i) => (n.startsWith("walk") ? i : -1)).filter(i => i >= 0);
export const enemyFrameIndex = (name: EnemyFrame): number => ENEMY_FRAMES.indexOf(name);

export const ENEMY_STRIPS = 8; // смуг на кадр
export const ENEMY_SLOTS = 2; // скільки ворогів одного типу показується одночасно
export const ENEMY_MAX_DIST = 30;
export const ENEMY_BASE_ROW = 248 / 256;

/** Лежачий труп малюється декаллю на підлозі (арт згори, кадр 128x128) з перспективним стисненням: розміри в клітинках. */
export const ENEMY_DECAL = { frame: -1, width: 1.5, depth: 1.0 };

/**
 * Розмір полотна кадру (px) і чи це декаль. Масштаб однаковий для всіх кадрів: 128 px полотна = ширина типу (ty.width), 256 px = висота типу (ty.height),
 * тож кадри падіння на ширшому полотні (256x256) мають вдвічі більшу ширину й ту саму щільність пікселів, і постать не «стрибає» в розмірі.
 */
export interface EnemyFrameInfo {
    canvasW: number;
    canvasH: number;
    decal: boolean;
}

export const ENEMY_FRAME_INFO: EnemyFrameInfo[] = ENEMY_FRAMES.map(() => {
    return { canvasW: 128, canvasH: 256, decal: false };
});
