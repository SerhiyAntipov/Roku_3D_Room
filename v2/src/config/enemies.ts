// Вороги: тип у карті (enemies[].type) = ключ тут. Кадри 128x256 (enemies/<тип>/<тип>_<кадр>.webp), смуги 8x16 px
// (enemies/<тип>/strips/<тип>_<кадр>_w16/<тип>_<кадр>_stripNN.webp). Ворог завжди дивиться на гравця (один вигляд), основа на рядку 248 із 256.

import { PLAYER } from "./controls";

export interface EnemyType {
    label: string;
    /** Розмір спрайта (світові одиниці): ширина полотна 128 px і висота 256 px. */
    width: number;
    height: number;
    hp: number;
    /** Радіус тіла, клітинки: гравець (радіус PLAYER.radiusCells) не може підійти до центра ворога ближче за bodyRadius + свій радіус (1.0 + 0.25 = 1.25 клітинки; було 0.75 + 0.25 = 1.0, пробували 1.8 і 1.5). Мертві не блокують. */
    bodyRadius: number;
    /** Автоприцілювання для цього ворога: множник кута допомоги 0..1 (0 вимикає допомогу для нього; див. AUTO_AIM у controls.ts). */
    autoAim: number;
}

export const ENEMY_TYPES: Record<string, EnemyType> = {
    soldier: { label: "soldier", width: 0.8, height: 1.6, hp: 3, bodyRadius: 1.0, autoAim: 1 }
};

export const KNOWN_ENEMIES = Object.keys(ENEMY_TYPES);

/** Найближча відстань між центрами гравця й будь-якого ворога (колізії): найбільший bodyRadius + радіус гравця. Від неї залежить дальність ножа (config/weapons.ts). */
export const ENEMY_MIN_DIST = Math.max(...Object.values(ENEMY_TYPES).map(t => t.bodyRadius)) + PLAYER.radiusCells;

/** Кадри: індекс кадру = позиція в масиві. idle стоїть, pain влучання, walk0..walk3 цикл ходьби, shoot1..shoot4 одиночний постріл (shoot3 це спалах), початок і кінець серії це idle, death1..death5 падіння, corpse лежить (малюється декаллю на підлозі: арт збоку-зверху, 256x96). */
export const ENEMY_FRAMES = ["idle", "pain", "walk0", "walk1", "walk2", "walk3", "shoot1", "shoot2", "shoot3", "shoot4", "death1", "death2", "death3", "death4", "death5", "corpse"] as const;
export type EnemyFrame = (typeof ENEMY_FRAMES)[number];
/** Індекси кадрів ходьби по порядку циклу. */
export const ENEMY_WALK_FRAMES: number[] = ENEMY_FRAMES.map((n, i) => (n.startsWith("walk") ? i : -1)).filter(i => i >= 0);
export const enemyFrameIndex = (name: EnemyFrame): number => ENEMY_FRAMES.indexOf(name);

export const ENEMY_STRIPS = 4; // смуг на кадр (було 8: вдвічі менше вузлів при більше слотів)
export const ENEMY_MAX_DIST = 60; // дальність показу ворога = дальність видимості стін (VIS_MAX_DIST): хто в камері, той малюється
export const ENEMY_BASE_ROW = 248 / 256;

/** minTilt: найменша видима висота декалі від природної (ширина × висота/ширина полотна): справжня перспектива з низької камери стискає тіло в смужку, цей поріг лишає його читабельним. */
/** Лежачий труп малюється декаллю на підлозі (арт згори, кадр 128x128) з перспективним стисненням: розміри в клітинках. */
export const ENEMY_DECAL = { frame: ENEMY_FRAMES.indexOf("corpse"), width: 1.6, depth: 0.6, minTilt: 0.85 };

/**
 * Розмір полотна кадру (px) і чи це декаль. Масштаб однаковий для всіх кадрів: 128 px полотна = ширина типу (ty.width), 256 px = висота типу (ty.height),
 * тож кадри падіння на ширшому полотні (256x256) мають вдвічі більшу ширину й ту саму щільність пікселів, і постать не «стрибає» в розмірі.
 */
export interface EnemyFrameInfo {
    canvasW: number;
    canvasH: number;
    decal: boolean;
    /** Лежачі кадри: низ тіла стоїть на ближній до камери межі тіла, а не в точці ворога: зсув низу спрайта до камери, клітинки. */
    nearOffset: number;
}

/** Зсув низу до камери для кадрів падіння: що нижче лежить тіло, то далі від точки ворога його ближній край (ширина плечей ≈ 0.5 клітинки). */
const ENEMY_LIE_NEAR: Record<string, number> = { death3: 0.1, death4: 0.2, death5: 0.3 };

export const ENEMY_FRAME_INFO: EnemyFrameInfo[] = ENEMY_FRAMES.map(name => {
    if (name === "corpse") {
        return { canvasW: 256, canvasH: 96, decal: true, nearOffset: 0 };
    }
    return { canvasW: name.startsWith("death") ? 256 : 128, canvasH: 256, decal: false, nearOffset: ENEMY_LIE_NEAR[name] ?? 0 };
});

/** Скільки пострілів у серії: послідовність idle, (shoot1, shoot2, shoot3, shoot4) x N, idle. 1 одиночний, 2 подвійний. */
export const ENEMY_SHOTS_PER_SERIES = 1;
/** Анімація серії пострілів: кадр і тривалість, с. Починається стійкою idle, постріл (спалах, урон) на початку shoot3, звук раніше на shotSoundLeadS, закінчується тією ж стійкою idle. */
export const ENEMY_SHOOT_TIMELINE: { frame: (typeof ENEMY_FRAMES)[number]; dur: number }[] = (
    ["idle", ...Array.from({ length: ENEMY_SHOTS_PER_SERIES }, () => ["shoot1", "shoot2", "shoot3", "shoot4"] as const).flat(), "idle"] as (typeof ENEMY_FRAMES)[number][]
).map(frame => ({ frame, dur: frame === "shoot3" ? 0.12 : frame === "idle" ? 0.1 : 0.15 }));
export const ENEMY_WALK_FRAME_S = 0.18; // тривалість кадру ходьби (було 0.09: у 2 рази рідше, щоб не дріботіли)
export const ENEMY_STAND_FRAME = "idle" as const;
export const ENEMY_PAIN_FRAME = "pain" as const;
/** Падіння: death1..death5 і corpse, кожен кадр deathFrameS секунд, останній лишається (труп). */
export const ENEMY_DEATH_FRAMES = ["death1", "death2", "death3", "death4", "death5", "corpse"] as const;
export const ENEMY_DEATH_FRAME_S = 0.12;

const shotTimes: number[] = [];
let tAcc = 0;
for (const s of ENEMY_SHOOT_TIMELINE) {
    if (s.frame === "shoot3") {
        shotTimes.push(tAcc);
    }
    tAcc += s.dur;
}

/** Поведінка ворога (map/ai.ts): відстані в клітинках, час у секундах. Урон: гравець має PLAYER_STATS.hp. */
export const ENEMY_AI = {
    sightRange: 14,
    attackRange: 3, // відстань, з якої ворог зупиняється й стріляє (було 7; 3 щоб вороги добігали ближче й було видно біг)
    speed: 1.6,
    radius: 0.3,
    reactionS: 0.5,
    attackDurS: tAcc,
    shotTimesS: shotTimes,
    cooldownS: 0.8,
    damage: 8,
    hitBase: 0.9,
    hitFalloff: 0.08,
    hitMin: 0.15,
    pathEveryS: 0.5,
    painS: 0.35,
    /** Звук пострілу стартує раніше за спалах на цей час, с: SoundEffect на Roku запускається із затримкою ~0.1 с. */
    shotSoundLeadS: 0.1,
    /** Свої на лінії вогню: півширина лінії; радіус кола союзника (мінімальна відстань між ворогами = allyBlockR + radius); кути й розділення флангів, градуси. */
    lineHalfWidth: 0.4,
    allyBlockR: 0.4,
    flankAnglesDeg: [40, -40, 70, -70, 100, -100],
    flankSeparationDeg: 20,
    /** Дружній вогонь: промах (поза гравцем) зачіпає ворога ЗА гравцем у лоб; ворог між стрільцем і гравцем вогонь не веде (спина). hp ворога 3. */
    friendlyChance: 0.35,
    friendlyDamage: 1,
    friendlyBeyond: 8
};

/**
 * Що робити з тілом убитого ворога:
 *  "leaveSpace": зникає, коли камера вийшла з простору (кімнати), де ворог загинув;
 *  "timer": зникає через afterS секунд після падіння;
 *  "never": лежить завжди.
 * fadeS: тривалість розчинення (альфа 1 -> 0), с; 0 = зникає миттєво.
 * minS: найраніше зникнення, с після смерті (діє для обох режимів): навіть якщо камера вже вийшла, тіло лежить не менше minS.
 */
export const ENEMY_CORPSE: { mode: "leaveSpace" | "timer" | "never"; afterS: number; minS: number; fadeS: number } = { mode: "timer", afterS: 8, minS: 5, fadeS: 1.5 };

/**
 * Випадкова поява ворогів (див. doc/enemy-spawning.md). Режим "trickle": раз на випадковий інтервал, поки живих менше maxAlive, ворог з'являється поза полем зору
 * гравця на відстані по шляху [minDistCells, maxDistCells] і з імовірністю alertedChance одразу йде за гравцем. "waves" і "respawn" ще не реалізовані.
 */
/** Тест: true прибирає всіх ворогів (карткових і випадкових), щоб ганяти картою без бою. */
export const ENEMIES_DISABLED = false;

export const ENEMY_SPAWN: {
    enabled: boolean;
    mode: "trickle" | "waves" | "respawn";
    poolSize: number;
    maxAlive: number;
    maxTotal: number;
    intervalS: [number, number];
    initialDelayS: number;
    minDistCells: number;
    maxDistCells: number;
    minGapCells: number;
    alertedChance: number;
    tickS: number;
    attempts: number;
    types: Record<string, number>;
    seed: number;
} = {
    enabled: !ENEMIES_DISABLED,
    mode: "trickle",
    poolSize: 10, // слотів резерву під появу (разом з ворогами карти)
    maxAlive: 10, // скільки ворогів живих одночасно (разом з ворогами карти) для появи (тест: 10; було 6)
    maxTotal: 0, // усього поява за гру; 0 = без обмеження
    intervalS: [2, 4], // тест: часта поява, щоб швидко набралось 10 (було [8, 15])
    initialDelayS: 2,
    minDistCells: 10,
    maxDistCells: 40,
    minGapCells: 2,
    alertedChance: 1,
    tickS: 0.5,
    attempts: 30,
    types: { soldier: 1 },
    seed: 0 // 0 = Math.random, інакше детермінований ГВЧ
};

/**
 * Здобич з тіла (doc/enemy-spawning.md, розділ «Здобич з тіла»): коли гравець переступає лежаче тіло (один раз за тіло) він отримує
 * патрони (завжди) і з імовірністю bonusChance малий приз: монети або кілька відсотків здоров'я (за вагами). Тіло можна обшукати, коли воно вже лежить (afterDeathS).
 */
export const ENEMY_LOOT: { enabled: boolean; radiusCells: number; afterDeathS: number; ammo: [number, number]; bonusChance: number; coins: { weight: number; count: [number, number] }; health: { weight: number; heal: [number, number] } } = {
    enabled: true,
    radiusCells: 0.7,
    afterDeathS: 1.0,
    ammo: [3, 6],
    bonusChance: 0.4,
    coins: { weight: 2, count: [2, 3] },
    health: { weight: 1, heal: [5, 10] }
};

/** Гравець у бою. */
export const PLAYER_STATS = {
    hp: 100,
    ammo: 24,
    lives: 3,
    ammoPerPickup: 12, // скільки патронів дає приз «ammo»
    healPerMedkit: 30,
    playerDamage: 1, // урон по ворогу за влучання (hp ворога в ENEMY_TYPES)
    hitHalfWidthFactor: 0.3 // півширина влучання від ширини ворога
};
