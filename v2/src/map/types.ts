// Модуль карт: типи формату (JSON) і результату компіляції. Чистий TypeScript, без залежності від SDK.

/** Межа комірки: N = більший z (рядок угору), S = менший z, E = більший x, W = менший x. */
export type DoorEdge = "N" | "S" | "E" | "W";

/** Запис легенди: що означає символ у сітці. Рівно одне з: wall, door, floor, start, stairs. */
export interface LegendEntry {
    /** Стіна з текстурою (id текстури, напр. "brick"). */
    wall?: string;
    /**
     * Двері з текстурою (id). Комірка дверей прохідна (це проєм у стіні); сама стулка тонка площина на межі комірки,
     * яку задає `edge`. Відкриті двері: площина зникає.
     */
    door?: string;
    /** Для дверей: на якій межі комірки стоїть площина: N (більший z, вгору по карті), S, E, W. */
    edge?: DoorEdge;
    /** Прохідна підлога. */
    floor?: boolean;
    /** Прохідна підлога зі стартовою точкою гравця. */
    start?: boolean;
    /** Напрямок погляду на старті, градуси (0 = уздовж +z, додатний = вправо). */
    yawDeg?: number;
    /** Прохідна підлога, що перемикає поверх (шар) на `toLevel`. */
    stairs?: { toLevel: number };
}

/** Один поверх (шар) карти. Рядок 0 це найдальший (найбільший z), останній рядок найближчий до початку координат. */
/** Предмет на підлозі (приз, бонус): тип з конфігу предметів, клітинка й зміщення в ній (0..1, за замовчуванням центр). */
export interface ItemJson {
    type: string;
    col: number;
    row: number;
    dx?: number;
    dz?: number;
}

/** Ворог на старті рівня: тип із конфігу ворогів, клітинка й зміщення в ній (0..1, за замовчуванням центр). */
export interface EnemyJson {
    type: string;
    col: number;
    row: number;
    dx?: number;
    dz?: number;
}

export interface LevelJson {
    name: string;
    rows: string[];
    /** Вороги цього поверху (стартові позиції). */
    enemies?: EnemyJson[];
    /** Предмети на підлозі цього поверху. */
    items?: ItemJson[];
}

export interface MapJson {
    name: string;
    version: number;
    /** Висота кімнати в комірках (одна на всю карту). */
    heightCells: number;
    /** Світові координати лівого нижнього кута сітки (за замовчуванням 0, 0). */
    origin?: { x: number; z: number };
    legend: Record<string, LegendEntry>;
    levels: LevelJson[];
}

export type IssueSeverity = "error" | "warning";

export interface MapIssue {
    severity: IssueSeverity;
    message: string;
    level?: number;
    col?: number;
    row?: number;
}

/**
 * Відрізок стіни. Напрямок A → B вибрано так, щоб видима сторона йшла зліва направо на екрані:
 * нормаль у бік прохідної комірки n = (dz, −dx) (d = B − A). Комірки йдуть від A до B.
 */
export interface WallSegment {
    ax: number;
    az: number;
    bx: number;
    bz: number;
    /** Нормаль до прохідної сторони (одинична). */
    nx: number;
    nz: number;
    /** Довжина в комірках. */
    cells: number;
    /** Id текстури для кожної комірки від A до B. */
    kinds: string[];
    /** Для кожної комірки: чи це двері. */
    doors: boolean[];
    /** Для кожної комірки: суцільна комірка сітки (col, row), якій належить грань (для станів дверей і колізій). */
    cellRefs: { col: number; row: number }[];
}

export interface CompiledDoor {
    col: number;
    row: number;
    /** Межа комірки, на якій стоїть площина дверей. */
    edge: DoorEdge;
    /** Центр комірки дверей у світових координатах. */
    x: number;
    z: number;
}

export interface CompiledStairs {
    col: number;
    row: number;
    x: number;
    z: number;
    toLevel: number;
}

export type CompiledCell = { type: "wall"; texture: string } | { type: "door"; texture: string; edge: DoorEdge } | { type: "floor" };

export interface CompiledItem {
    type: string;
    col: number;
    row: number;
    /** Світові координати центру предмета. */
    x: number;
    z: number;
}

export interface CompiledEnemy {
    type: string;
    col: number;
    row: number;
    x: number;
    z: number;
}

export interface CompiledLevel {
    name: string;
    cols: number;
    rows: number;
    /** cells[row][col] */
    cells: CompiledCell[][];
    walls: WallSegment[];
    doors: CompiledDoor[];
    stairs: CompiledStairs[];
    items: CompiledItem[];
    enemies: CompiledEnemy[];
    /** Старт гравця на цьому поверсі (якщо є). */
    start?: { x: number; z: number; yawDeg: number };
    /** Обмежувальний прямокутник усіх прохідних комірок. */
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface CompiledMap {
    name: string;
    version: number;
    heightCells: number;
    origin: { x: number; z: number };
    levels: CompiledLevel[];
}

export interface CompileOptions {
    /** Дозволені id текстур; якщо задано, невідомі id дають помилку. */
    knownTextures?: string[];
    /** Дозволені типи предметів; якщо задано, невідомі типи дають помилку. */
    knownItems?: string[];
    /** Дозволені типи ворогів; якщо задано, невідомі типи дають помилку. */
    knownEnemies?: string[];
}

export interface CompileResult {
    issues: MapIssue[];
    /** Є лише якщо помилок немає. */
    map?: CompiledMap;
}
