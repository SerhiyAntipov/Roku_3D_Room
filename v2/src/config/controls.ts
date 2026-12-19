// Конфіг керування: усе, що стосується пульта й дій гравця, в одному місці.
// Імена клавіш як у SceneGraph `onKeyEvent` (BrightScript-сцена передає їх у TS без змін):
//   up, down, left, right, OK, back, play, replay, rewind, fastforward, options
// Для перевірки без пульта через ECP: keydown/keyup з іменами Up, Down, Left, Right, Select (=OK), Play, Info (=options).

/** Дії, що діють, поки клавіша утримується. */
export type HoldAction = "moveForward" | "moveBack" | "turnLeft" | "turnRight";

/** Дії одноразові (спрацьовують при натисканні). */
export type PressAction = "interact" | "shoot" | "openDoor" | "toggleCamera" | "toggleMusic" | "weaponPrev" | "weaponNext";

/** Утримувані клавіші. */
export const HOLD_BINDINGS: Record<string, HoldAction> = {
    up: "moveForward",
    down: "moveBack",
    left: "turnLeft",
    right: "turnRight"
};

/** Одиночні натискання. `back` сюди не додавати: вихід лишається системі. */
export const PRESS_BINDINGS: Record<string, PressAction> = {
    OK: "shoot",
    replay: "interact", // кнопка Replay (кругла стрілка): двері перед тобою -> відкрити/зачинити; приз чи бонус поруч -> забрати
    rewind: "weaponPrev", // перемотка назад / вперед (у SceneGraph це rewind і fastforward): зброя по колу (музика буде в меню)
    fastforward: "weaponNext",
    rev: "weaponPrev", // запасні імена
    fwd: "weaponNext",
    play: "toggleCamera" // перемикає ручне керування й авто-демо камери (для замірів)
};

/** Клавіші меню (відкрити/закрити). */
export const MENU_KEYS = ["options", "info"];

/**
 * Клавіші, які застосунок забирає в системи (FocusBoundaryBaseShim: решта йде вгору, `back` поза меню виходить із застосунку).
 * Складається з прив'язок вище, тож нова прив'язка потрапляє сюди сама (раніше список був окремий, і rewind/fastforward проходили системі).
 */
export const claimedKeys = (menuOpen: boolean): string[] => [...Object.keys(HOLD_BINDINGS), ...Object.keys(PRESS_BINDINGS), ...MENU_KEYS, ...(menuOpen ? ["back"] : [])];

/**
 * Подвійне натискання: дві окремі (не автоповтор утримання) клавіші підряд за maxIntervalMs.
 * Перше натискання ще й рухає гравця як звичайно.
 */
export const DOUBLE_TAP_BINDINGS: { key: string; action: PressAction; maxIntervalMs: number }[] = [
    // подвійне «вперед» не задіяне (двері відкриває OK)
];

/** Параметри руху гравця (комірки множаться на масштаб коридору). */
/** Смерть гравця: камера опускається до підлоги: на dropFraction висоти камери за seconds секунд (плавно). */
export const DEATH_CAM = { dropFraction: 0.85, seconds: 0.9 };

export const PLAYER = {
    moveSpeedCellsPerS: 2.5, // вперед / назад
    turnDegPerS: 100, // поворот
    radiusCells: 0.25 // відступ від стін
};

/** «Двері перед тобою»: найближчі двері в межах відстані й кута від напряму погляду, звернені до гравця. */
export const INTERACTION = {
    doorRangeCells: 2.0,
    doorAngleDeg: 40,
    pickupRangeCells: 1.0 // радіус, у якому OK підбирає приз або бонус (призів на картах ще немає)
};

/** Автоматичні двері (ручний режим): відчиняються, коли гравець чи ворог підійшов ближче openRange до центра комірки дверей, зачиняються,
 * коли всі відійшли далі closeRange довше closeDelayS. closeRange > openRange, щоб двері не тремтіли на межі. Кнопка Replay працює як і раніше. */
export const AUTO_DOORS = {
    enabled: true,
    openRangeCells: 1.4,
    closeRangeCells: 1.9,
    closeDelayS: 0.6
};

/** Анімація дверей: панель зсувається вбік у стіну за durationS; двері прохідні (колізії, видимість ШІ), коли зсунуті не менше passPos. */
export const DOOR_ANIM = { durationS: 0.7, passPos: 0.75 };

/**
 * Автоприцілювання (опція рушія), керується числом `weight` 0..1 (0 вимикає, 1 найсильніше):
 *  - під час повороту приціл м'яко підводиться до ворога біля центру екрана: поворот у конусі maxAngleDeg сповільнюється (frictionMax) і приціл
 *    підтягується до цілі (pullDegPerS), сильніше в центрі конуса; без повороту приціл не рухається;
 *  - постріл влучає в ворога, що лишився трохи осторонь тіла, у конусі maxAngleDeg * weight (кут до краю тіла) за умови прямої видимості.
 * Сила для кожного типу ворога додатково множиться на `ENEMY_TYPES[...].autoAim` (0..1, 0 вимикає допомогу для цього типу). Діє на відстані до maxDist.
 */
export const AUTO_AIM = { enabled: true, weight: 0.5, maxAngleDeg: 10, maxDist: 20, frictionMax: 0.7, pullDegPerS: 40 };

/** Постріл: поки лише спалах і запис у лог (цілей немає). */
export const SHOOT = {
    flashMs: 70,
    flashColor: "0xFFE8A030" // спалах екрана при пострілі: ледь помітний (альфа 0x30 ≈ 19%), було 0xFFEE9988 (53%) і засвічувало екран
};

/** Скільки показувати повідомлення про дію на екрані, мс. */
export const ACTION_MESSAGE_MS = 1200;
