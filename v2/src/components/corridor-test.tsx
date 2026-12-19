// Крок 4: коридор. Камера їздить вперед-назад із поворотом (yaw) і хитанням по X.
// Кожна комірка стіни має вузли для ПЯТИ рівнів поділу: 16, 8, 4, 2 смуги (ширини 4/8/16/32 px) і 1 цілий постер (64 px).
// Показується один рівень: найгрубіший, при якому ступінь між сусідніми шматками (різниця висот країв комірки / кількість смуг)
// не перевищує STEP_MAX_PX. Перехід на грубший рівень із гістерезисом (STEP_HYST), на тонший негайно.
// Межі смуг рівномірні за світовою довжиною (перспективна корекція), на екрані нерівні. Камера на висоті середини кімнати.

import type { DomNode } from "@roku-sdk/interfaces";
import type { AnchorNodeDescriptor, AnchorNodeImplementation } from "@roku-sdk/rsg-ts";
import { defineAnchorNode, FieldType } from "@roku-sdk/rsg-ts";
import { createEffect, createSignal, onCleanup, onMount, Show, setProp, untrack } from "@roku-sdk/solid";

import {
    APP_BUILD,
    THEME_URL,
    COMMON_URL,
    ASSET_VERSION,
    MAP_NAME,
    CORRIDOR_AUTO_CAMERA_DEFAULT,
    CORRIDOR_CAM_X_AMP,
    CORRIDOR_CAM_YAW_AMP_DEG,
    CORRIDOR_CAM_Z_MAX,
    CORRIDOR_CAM_Z_MIN,
    CORRIDOR_CAM_Z_PERIOD_S,
    CORRIDOR_SCALE,
    FOV,
    LEVEL_STRIPS,
    POOL_CAP_FACES,
    NEAR_PLANE,
    ROOM_HEIGHT_CELLS,
    ROOM_HEIGHT_WORLD,
    SCREEN_HEIGHT,
    SCREEN_WIDTH,
    STEP_HYST,
    CLIP_STRIP_MAX_PX,
    STEP_MAX_PX,
    UI_SCALE,
    WALL_TEX_H_PX,
    WALL_CELL,
    WALL_TEX_W_PX
} from "../constants";
import { ACTION_MESSAGE_MS, AUTO_AIM, AUTO_DOORS, DEATH_CAM, DOOR_ANIM, DOUBLE_TAP_BINDINGS, HOLD_BINDINGS, INTERACTION, PLAYER, PRESS_BINDINGS, SHOOT } from "../config/controls";
import type { HoldAction, PressAction } from "../config/controls";
import { moveWithCollision } from "../map/collision";
import { ENV, resolveTint } from "../config/environment";
import type { ZoneTint } from "../config/environment";
import { TOUR_LOOK_AMP_DEG, TOUR_LOOK_PERIOD_S, TOUR_SPEED_CELLS_PER_S, TOURS } from "../config/tour";
import { buildTour } from "../map/tour";
import { spanVisibleSpaces } from "../map/portals";
import { buildSpaces, setActorSpace, spaceAt } from "../map/spaces";
import { slideFaceEnds, slideSide, slideSlot, SLIDE_Q } from "../map/door-slide";
import { buildFaceGeom, makeSpanResult, MAX_IV, spanVisible } from "../map/spans";
import { loadMap } from "../map/load";
import type { CompiledMap } from "../map/types";
import { floorDecalRect } from "../map/decal";
import { createEnemyState, hurtEnemy, lineOfSight, shotSoundDue, stepEnemy } from "../map/ai";
import type { AllyRef } from "../map/ai";
import { makeRng, pickSpawnCell } from "../map/spawn";
import { rollLoot } from "../map/loot";
import { aimAssistTurn, pickTarget, type AimTarget } from "../map/aim";
import { autoKnifeIfEmpty, cycleWeapon, expireTemp, newWeaponState, pistolBackIfAmmo } from "../map/weapon-logic";
import { KNIFE_IDX, PISTOL_IDX, WEAPON_BASE, WEAPON_VIEW, WEAPONS } from "../config/weapons";
import type { EnemyState } from "../map/ai";
import { ENEMIES_DISABLED, ENEMY_AI, ENEMY_CORPSE, ENEMY_LOOT, ENEMY_SPAWN, ENEMY_DEATH_FRAMES, ENEMY_DEATH_FRAME_S, ENEMY_PAIN_FRAME, ENEMY_SHOOT_TIMELINE, ENEMY_STAND_FRAME, ENEMY_WALK_FRAME_S, PLAYER_STATS, ENEMY_BASE_ROW, ENEMY_DECAL, ENEMY_FRAME_INFO, ENEMY_FRAMES, ENEMY_WALK_FRAMES, enemyFrameIndex, ENEMY_MAX_DIST, ENEMY_STRIPS, ENEMY_TYPES, KNOWN_ENEMIES } from "../config/enemies";
import { CROSSHAIR, MUSIC, STATUS_BAR } from "../config/hud";
import { getRegistry } from "@roku-sdk/rsg-ts/runtime";
import { LOADING, MENU_COLUMNS, MENU_GEOMETRY, MENU_HELP, MENU_ITEMS, MENU_LAYOUT, SETTINGS_KEY, SETTINGS_SECTION } from "../config/settings";
import { LOADING_ART, LoadingScreen } from "./loading-screen";
import { createAppLoading, type AppLoading } from "../models/appLoading";
import { creep } from "../models/appLoadingModel";
import { cycleValue, defaultValues, formatValue, moveColumn, moveRow, parseSettings, serializeSettings, type MenuItem, type MenuValues, type SettingValue } from "../map/settings-logic";
import { SFX, COMMON_SFX, SFX_BASE, SFX_CORE, SFX_HEARD_DIST, SFX_MAX_CHANNELS, SFX_MAX_LEN_S } from "../config/sounds";
import { AUTO_PICKUP_RANGE, ITEM_MAX_DIST, ITEM_SHADOW, ITEM_SLOTS_PER_TYPE, ITEM_STRIPS, ITEM_TYPES, KNOWN_ITEMS } from "../config/items";
import { buildMapData, EMBEDDED_MAP, KNOWN_TEXTURES, texName } from "../room/corridor";

const CorridorDescriptor: AnchorNodeDescriptor = {
    componentName: "CorridorTest",
    // Як у crazino: клавіші приймає сам фокусований вузол (FocusBoundaryBaseShim), а не onKeyEvent сцени
    extends: "FocusBoundaryBase" as const,
    // keyEvent: { key, press } від шима; handledKeys: які клавіші вузол забирає (решта, зокрема back поза меню, йде системі)
    inputFields: { keyEvent: FieldType.Object() },
    outputFields: { handledKeys: FieldType.Object() }
};

const FRAME_INTERVAL_MS = 16;
const CAM_H = (ROOM_HEIGHT_WORLD * WALL_CELL) / 2; // висота камери над підлогою (середина кімнати)
const ITEM_BASE_ROW = 120 / 128; // основа предмета на спрайті 128x128 (див. doc/items-art-brief.md)
const CX = SCREEN_WIDTH / 2;
const CY = SCREEN_HEIGHT / 2;
const DEG = Math.PI / 180;

// Рівні від тонкого (0) до грубого (5): n смуг на комірку, ширина смуги w px у файлі = ширина текстури / n
const LEVELS = LEVEL_STRIPS.map(n => ({ n, w: WALL_TEX_W_PX / n }));
const NL = LEVELS.length;

interface Cell {
    name: string; // набір текстур
    isDoor: boolean;
}
const VIS_MAX_DIST = 60; // найдальша видима відстань, комірки
const texDir = (name: string): string => (name.startsWith("door") ? "doors" : "walls"); // папки textures/walls і textures/doors
const levelUri = (name: string, level: number, k: number): string => {
    const l = LEVELS[level];
    if (l.n === 1) {
        return `${THEME_URL}textures/${texDir(name)}/${name}.webp?v=${ASSET_VERSION}`;
    }
    return `${THEME_URL}textures/${texDir(name)}/strips/${name}_w${l.w}/${name}_strip${String(k).padStart(2, "0")}.webp?v=${ASSET_VERSION}`;
};

type Inputs = Parameters<AnchorNodeImplementation<typeof CorridorDescriptor>>[0];
type Outputs = Parameters<AnchorNodeImplementation<typeof CorridorDescriptor>>[1];

const World = (props: { inputs: Inputs; outputs: Outputs; map: CompiledMap; source: string; loading: AppLoading }) => {
    const D = buildMapData(props.map);
    const { MAP, LEVEL, WALLS, START, DOOR_CELLS, FACE_DOOR } = D;
    const inputs = props.inputs;
    const CELLS: Cell[] = [];
    WALLS.forEach(w => {
        for (let c = 0; c < w.cells; c++) {
            CELLS.push({ name: texName(w.kind(c)), isDoor: w.kind(c) === "door" });
        }
    });
    const NCELLS = CELLS.length;
    const DOORS = D.findDoors();
    const GEOM = buildFaceGeom(LEVEL); // геометрія граней для буфера перекриття (spans)
    // Предмети (призи): півширина для буфера перекриття, ознака «лежить», лічильники підібраного
    const ITEMS = LEVEL.items;
    const itemHalf = new Float64Array(ITEMS.length);
    const itemActive = new Uint8Array(ITEMS.length).fill(1);
    ITEMS.forEach((it, i) => {
        itemHalf[i] = (ITEM_TYPES[it.type]?.width ?? 0.4) / 2;
    });
    const collected: Record<string, number> = {};
    // Вороги: позиції (поки статичні), півширина для буфера перекриття; етап 1: демонстраційний цикл кадрів, без ШІ
    // Вороги карти й резерв під випадкову появу (ENEMY_SPAWN.poolSize): порожні слоти неактивні й «мертві», займаються при появі
    const N_MAP = LEVEL.enemies.length;
    const POOL_TYPE = Object.keys(ENEMY_SPAWN.types)[0] ?? "soldier";
    const ENEMIES = [...(ENEMIES_DISABLED ? [] : LEVEL.enemies), ...Array.from({ length: ENEMY_SPAWN.poolSize }, () => ({ type: POOL_TYPE, col: 0, row: 0, x: 0, z: 0 }))];
    const ENEMY_SLOT_COUNT = ENEMIES.length; // слотів на тип = усіх ворогів у грі: кожен, хто в камері, має слот і малюється завжди (без ліміту видимих)
    const inactiveState = (): EnemyState => ({ ...createEnemyState(0, 0, 0), mode: "dead", t: 999 });
    const actorX = new Float64Array(ENEMIES.length);
    const actorZ = new Float64Array(ENEMIES.length);
    const actorHalf = new Float64Array(ENEMIES.length);
    const actorActive = new Uint8Array(ENEMIES.length).fill(1);
    actorActive.fill(0, N_MAP);
    ENEMIES.forEach((en, a) => {
        actorX[a] = en.x;
        actorZ[a] = en.z;
        actorHalf[a] = (ENEMY_TYPES[en.type]?.width ?? 0.8) / 2;
    });
    const enemyState: EnemyState[] = ENEMIES.map((en, a) => (a < N_MAP ? createEnemyState(en.x, en.z, ENEMY_TYPES[en.type]?.hp ?? 3) : inactiveState()));
    const corpseAlpha = new Float64Array(ENEMIES.length).fill(1); // прозорість тіла під час розчинення
    const fadeAt = new Float64Array(ENEMIES.length).fill(-1); // час після смерті (es.t), коли почалось розчинення
    let camDrop = 0; // на скільки опущена камера (світові одиниці): при смерті гравця вона падає до підлоги
    let deathT = 0; // секунд від смерті гравця
    const looted = new Uint8Array(ENEMIES.length); // тіло вже обшукано (здобич видано)
    const deathSpace = new Int16Array(ENEMIES.length).fill(-1); // простір, де ворог загинув (для зникнення тіла при виході камери)
    let playerHp: number = PLAYER_STATS.hp;
    let playerAmmo: number = PLAYER_STATS.ammo;
    let playerDead = false;
    const spanRes = makeSpanResult(GEOM.count, ITEMS.length + ENEMIES.length);
    const SPACES = buildSpaces(LEVEL, MAP.origin, GEOM, ENEMIES.length);
    // зони з власним кольором: простір за точкою з конфігу
    const ZONE_OF_SPACE = new Map<number, ZoneTint>();
    for (const z of ENV.zones[MAP.name] ?? []) {
        const sid = spaceAt(SPACES, z.at[0], z.at[1]);
        if (sid >= 0) {
            ZONE_OF_SPACE.set(sid, z);
        }
    } // простори й портали: кандидати лише з простору камери та видимих крізь портали
    const FACE_WALL: number[] = []; // грань -> індекс стіни
    const FACE_POS: number[] = []; // грань -> номер комірки в стіні
    WALLS.forEach((w, wi) => {
        for (let c = 0; c < w.cells; c++) {
            FACE_WALL.push(wi);
            FACE_POS.push(c);
        }
    });
    // Пул вузлів: для кожної текстури й рівня фіксована кількість слотів, у слоті n смуг із незмінним uri.
    // У кадрі видимі грані займають слоти по порядку; вузлів стільки, скільки задає POOL_CAP_FACES, а не скільки граней у карті.
    const NAMES: string[] = [];
    const CELL_NAME: number[] = CELLS.map(c => {
        let i = NAMES.indexOf(c.name);
        if (i < 0) {
            i = NAMES.length;
            NAMES.push(c.name);
        }
        return i;
    });
    const FACES_WITH_NAME: number[] = NAMES.map((_, i) => CELL_NAME.filter(x => x === i).length);
    const capOf = (ni: number, L: number): number => Math.min(POOL_CAP_FACES[L], FACES_WITH_NAME[ni]);
    // Порядок груп у дереві: від грубих рівнів до тонких. Видимі грані не перекриваються на екрані (буфер перекриття), тож порядок
    // важливий лише для межових смуг; слоти заповнюються від дальньої грані до ближньої.
    const POOL_ORDER: { ni: number; L: number }[] = [];
    for (let L = NL - 1; L >= 0; L--) {
        for (let ni = 0; ni < NAMES.length; ni++) {
            if (capOf(ni, L) > 0) {
                POOL_ORDER.push({ ni, L });
            }
        }
    }
    const NODES = NAMES.reduce((a, _, ni) => a + LEVELS.reduce((b, l, L) => b + l.n * capOf(ni, L), 0), 0);

    // вузли й стан «показано» за рівнями: індекс = комірка * n + k
    // індекс вузла в пулі [назва][рівень]: k * cap + слот
    const nodes: (DomNode | undefined)[][][] = NAMES.map((_, ni) => LEVELS.map((l, L) => new Array(l.n * capOf(ni, L)).fill(undefined)));
    const shown: boolean[][][] = NAMES.map((_, ni) => LEVELS.map((l, L) => new Array(l.n * capOf(ni, L)).fill(false))); // збігається з visible={false} у JSX
    // кеш останніх записаних значень вузла (x, y, ширина, висота): однакові значення не пишемо (запис поля ≈ виклик у рендер)
    const NO_VAL = -99999;
    const lastVals: Int32Array[][] = NAMES.map((_, ni) => LEVELS.map((l, L) => new Int32Array(l.n * capOf(ni, L) * 4).fill(NO_VAL)));
    let eCalls = 0; // діагностика: викликів drawEnemies і записів полів ворогів за секунду
    let eSets = 0;
    let inEnemyDraw = false;
    let writes = 0; // записів полів за секунду
    let skips = 0; // пропущених (значення не змінилось)
    const usedNow: number[][] = NAMES.map(() => new Array(NL).fill(0)); // зайнято слотів у цьому кадрі
    const usedPrev: number[][] = NAMES.map(() => new Array(NL).fill(0)); // у попередньому
    let overflow = 0; // граней, що не вмістились у пул (рахується за кадр)
    const prevFaces = new Int32Array(GEOM.count); // видимі в попередньому кадрі (для скидання рівня деталізації)
    let prevCount = 0;
    const seen = new Uint8Array(GEOM.count); // грані, видимі в цьому кадрі
    const cur: number[] = new Array(NCELLS).fill(-1); // поточний рівень комірки, -1 = прихована
    const [hud, setHud] = createSignal("FPS -");
    const [hud2, setHud2] = createSignal(""); // другий рядок: точна поза й службові дані для відтворення помилок
    let hud2At = 0;
    if (MAP.heightCells !== ROOM_HEIGHT_CELLS) {
        console.log(`[v2] УВАГА: висота кімнати в карті (${MAP.heightCells}) не збігається з ROOM_HEIGHT_CELLS (${ROOM_HEIGHT_CELLS})`);
    }
    console.log(`[v2] build=${APP_BUILD} map=${MAP.name} source=${props.source} res=${SCREEN_WIDTH}x${SCREEN_HEIGHT} scene=corridor cells=${NCELLS} nodes=${NODES} roomH=${ROOM_HEIGHT_CELLS} tex=${WALL_TEX_W_PX}x${WALL_TEX_H_PX} stepMax=${STEP_MAX_PX}`);

    // --- Керування: стан клавіш, ручна поза, режим камери, двері, постріл (прив'язки в src/config/controls.ts) ---
    const hold: Record<HoldAction, boolean> = { moveForward: false, moveBack: false, turnLeft: false, turnRight: false };
    const isDown: Record<string, boolean> = {}; // клавіша зараз натиснута (щоб відрізняти автоповтор від нового натискання)
    const lastPress: Record<string, number> = {}; // час останнього справжнього натискання, мс
    const doorCellOpen: boolean[] = new Array(DOOR_CELLS.length).fill(false); // стан за коміркою дверей
    // Зсув дверей: doorCellOpen це ціль (відчинити/зачинити), doorPos 0..1 її анімація, doorQ квантований зсув 0..SLIDE_Q (map/door-slide.ts)
    const doorPos = new Float64Array(DOOR_CELLS.length);
    const doorQ = new Int8Array(DOOR_CELLS.length);
    const FACE_SIDE = new Int8Array(GEOM.count); // бік зсуву грані дверей (+1/-1)
    const DOOR_FACES: { f: number; id: number; ax: number; az: number; bx: number; bz: number; side: 1 | -1 }[] = [];
    for (let f = 0; f < GEOM.count; f++) {
        if (FACE_DOOR[f] >= 0) {
            const side = slideSide(GEOM.ax[f], GEOM.az[f], GEOM.bx[f], GEOM.bz[f]);
            FACE_SIDE[f] = side;
            DOOR_FACES.push({ f, id: FACE_DOOR[f], ax: GEOM.ax[f], az: GEOM.az[f], bx: GEOM.bx[f], bz: GEOM.bz[f], side });
        }
    }
    const doorEnds = [0, 0, 0, 0];
    const applyDoorGeom = (id: number): void => {
        for (const df of DOOR_FACES) {
            if (df.id === id) {
                slideFaceEnds(df.ax, df.az, df.bx, df.bz, df.side, doorQ[id], doorEnds);
                GEOM.ax[df.f] = doorEnds[0];
                GEOM.az[df.f] = doorEnds[1];
                GEOM.bx[df.f] = doorEnds[2];
                GEOM.bz[df.f] = doorEnds[3];
                // mx/mz (середина грані) не міняємо: це ключ сортування за відстанню, і грань дверей має лишатися перед порталом у тій самій площині
            }
        }
    };
    const doorOpen = (ci: number): boolean => FACE_DOOR[ci] >= 0 && doorQ[FACE_DOOR[ci]] >= SLIDE_Q;
    /** Двері прохідні (для колізій і видимості ШІ), коли відчинені достатньо. */
    const PASS_Q = Math.round(DOOR_ANIM.passPos * SLIDE_Q);
    const isDoorOpenAt = (col: number, row: number): boolean => DOOR_CELLS.some((d, i) => doorQ[i] >= PASS_Q && d.col === col && d.row === row);
    let dirty = true; // потрібно перемалювати, навіть якщо камера не рухалась (зміна дверей)
    let auto = CORRIDOR_AUTO_CAMERA_DEFAULT;
    /** Анімація дверей до цілі doorCellOpen; в автотурі (заміри) без анімації. */
    // Тон підлоги й стелі міняється в момент, коли двері починають відчинятись: підлога одразу стає кольором зони за дверима (простір по той бік від камери).
    // Простори навколо дверей: власний (коміркa дверей), перед площиною (за напрямком edge) і позаду.
    const doorOwn: number[] = [];
    const doorFront: number[] = [];
    const doorBack: number[] = [];
    DOOR_CELLS.forEach(d => {
        const cell = LEVEL.cells[d.row][d.col];
        const edge = cell.type === "door" ? cell.edge : "N";
        const dc = edge === "E" ? 1 : edge === "W" ? -1 : 0;
        const dr = edge === "S" ? 1 : edge === "N" ? -1 : 0; // N = рядок угору (z більше)
        const sp = (c: number, r: number): number => (c < 0 || r < 0 || c >= LEVEL.cols || r >= LEVEL.rows ? -1 : SPACES.cellSpace[r * LEVEL.cols + c]);
        doorOwn.push(sp(d.col, d.row));
        doorFront.push(sp(d.col + dc, d.row + dr));
        doorBack.push(sp(d.col - dc, d.row - dr));
    });
    const doorWasOpen = new Uint8Array(DOOR_CELLS.length);
    let tintDoor = -1; // двері, що задали тон; -1 = тон за простором камери
    let tintSpace = -1; // простір, чия зона зараз задає тон
    let tintFrom = -1; // простір камери в момент відкриття
    const onDoorOpened = (i: number): void => {
        const cs = spaceAt(SPACES, curX, curZ);
        const dest = cs === doorFront[i] ? doorBack[i] : cs === doorBack[i] || cs === doorOwn[i] ? doorFront[i] : -1;
        if (dest >= 0 && dest !== cs) {
            tintDoor = i;
            tintSpace = dest;
            tintFrom = cs;
        }
    };
    const updateDoors = (dtS: number): void => {
        const step = dtS / DOOR_ANIM.durationS;
        for (let i = 0; i < DOOR_CELLS.length; i++) {
            const target = doorCellOpen[i] ? 1 : 0;
            if (!auto && target === 1 && doorWasOpen[i] === 0) {
                onDoorOpened(i);
            }
            doorWasOpen[i] = target;
            let p = doorPos[i];
            if (auto) {
                p = target;
            } else if (p < target) {
                p = Math.min(target, p + step);
            } else if (p > target) {
                p = Math.max(target, p - step);
            }
            if (p !== doorPos[i]) {
                doorPos[i] = p;
                const q = Math.round(p * SLIDE_Q);
                if (q !== doorQ[i]) {
                    doorQ[i] = q;
                    applyDoorGeom(i);
                }
                dirty = true;
            }
        }
    };
    // Авто-тур по карті (детермінований, див. map/tour.ts): камера їде по ламаній із постійною швидкістю, двері на шляху відкриті
    const tourPoints = TOURS[MAP.name] as [number, number][] | undefined;
    const tour = tourPoints !== undefined ? buildTour(tourPoints) : undefined;
    let floorNode: DomNode | undefined; // підлога й стеля: статичні площини, тон міняється лише при переході між просторами
    let ceilingNode: DomNode | undefined;
    let envZone: ZoneTint | undefined; // зона, тон якої зараз застосовано (undefined = базова палітра)
    let envApplied = "";
    let tourT0 = Date.now();
    let tourLap = 0;
    const lapFps: number[] = [];
    const lapNodes: number[] = [];
    const lapCast: number[] = [];
    const startTour = (): void => {
        tourT0 = Date.now();
        tourLap = 0;
        lapFps.length = 0;
        lapNodes.length = 0;
        lapCast.length = 0;
        if (tour !== undefined) {
            // двері, що лежать на шляху (не далі 0.7 від осі), відкриваємо на весь тур
            for (let i = 0; i < DOOR_CELLS.length; i++) {
                const d = DOOR_CELLS[i];
                const dx = MAP.origin.x + d.col + 0.5;
                const dz = MAP.origin.z + (LEVEL.rows - 1 - d.row) + 0.5;
                for (let sd = 0; sd < tour.total; sd += 0.25) {
                    const p = tour.poseAt(sd);
                    if (Math.hypot(p.x - dx, p.z - dz) <= 0.7) {
                        doorCellOpen[i] = true;
                        break;
                    }
                }
            }
            dirty = true;
        }
    };
    let pX = START.x; // ручна поза гравця: старт із карти
    let pZ = START.z;
    let pYaw = START.yawDeg * DEG;
    let curX = pX; // остання поза камери (для переходу авто -> ручне і для дверей)
    let curZ = pZ;
    let curYaw = pYaw;
    let drawnX = Number.NaN; // поза, для якої вузли востаннє оновлювались (щоб не оновлювати, коли камера стоїть)
    let drawnZ = Number.NaN;
    let drawnYaw = Number.NaN;
    const radius = PLAYER.radiusCells * CORRIDOR_SCALE;
    const blockers: { x: number; z: number; r: number }[] = []; // кола живих ворогів для руху гравця
    const [actionMsg, setActionMsg] = createSignal("");
    let msgToken = 0;
    let flashNode: DomNode | undefined;
    let hurtNode: DomNode | undefined;
    const [vFloor] = createSignal("1");
    const [vScore, setVScore] = createSignal("0");
    const [vLives, setVLives] = createSignal(String(PLAYER_STATS.lives));
    const [vHealth, setVHealth] = createSignal(String(PLAYER_STATS.hp));
    const [vAmmo, setVAmmo] = createSignal(String(PLAYER_STATS.ammo));
    const [hpColor, setHpColor] = createSignal(STATUS_BAR.color);
    const [musicOn, setMusicOn] = createSignal(MUSIC.enabledByDefault);
    // --- Налаштування (config/settings.ts), меню, екран завантаження ---
    const [vals, setVals] = createSignal<MenuValues>(defaultValues(MENU_ITEMS));
    setMusicOn(vals().music !== false);
    const [menuOpen, setMenuOpen] = createSignal(false);
    const [menuSel, setMenuSel] = createSignal(0);
    const [gameStarted, setGameStarted] = createSignal(false);
    const [loadReady, setLoadReady] = createSignal(false);
    const [crosshairOn, setCrosshairOn] = createSignal(vals().crosshair === true);
    const [debugOn, setDebugOn] = createSignal(vals().debugHud !== false);
    const gamePaused = (): boolean => !gameStarted() || menuOpen();
    let immortal = false; // безсмертя: гравець не отримує шкоди
    let sfxScale = Number(vals().sfxVolume ?? 100) / 100; // множник гучності ефектів
    let musicVol = Number(vals().musicVolume ?? MUSIC.volume);
    // прогрес завантаження: кожен постер і звук із onLoadStatus додає 1 до loadedN, коли готовий (або не завантажився)
    let loadedN = 0;
    const trackLoad = (st: string): void => {
        if (st === "ready" || st === "failed") {
            loadedN++;
        }
    };
    let score = 0;
    let lives: number = PLAYER_STATS.lives;

    const say = (text: string): void => {
        const token = ++msgToken;
        setActionMsg(text);
        setTimeout(() => {
            if (token === msgToken) {
                setActionMsg("");
            }
        }, ACTION_MESSAGE_MS);
    };

    /** Звукові ефекти: вузли SoundEffect по файлах; подія з SFX, звук світу гасне з відстанню від камери. */
    const sfxNodes: Record<string, DomNode | undefined> = {};
    const sfxVol: Record<string, number> = {};
    const sfxCounted: Record<string, boolean> = {};
    const sfxPending: Record<string, number> = {}; // файл -> час спроби play, коли звук ще не був завантажений (грає, щойно завантажиться)
    const sfxUrl = (file: string): string => `${COMMON_SFX.includes(file) ? COMMON_URL : THEME_URL}${SFX_BASE}${file}.wav?v=${ASSET_VERSION}`;
    let voiceNode: DomNode | undefined; // спільний вузол для рідкісних звуків поза SFX_CORE
    let voiceFile = "";
    let voiceReady = false;
    let voiceWant = 0; // час запиту відтворення, поки звук вантажиться
    let voiceVol = 50;
    const sfxPlaying: Record<string, number> = {}; // ключ (файл або "~voice") -> час початку: звуки, що зараз грають (канали ефектів)
    const sfxNodeOf = (key: string): DomNode | undefined => (key === "~voice" ? voiceNode : sfxNodes[key]);
    /** Звільняє канал, якщо всі зайняті: зупиняє найстаріший звук (крім того, що збираємось запустити). */
    const freeChannel = (except: string): void => {
        const nowMs = Date.now();
        for (const k of Object.keys(sfxPlaying)) {
            if (nowMs - sfxPlaying[k] > SFX_MAX_LEN_S * 1000) {
                delete sfxPlaying[k]; // finished не прийшов: канал вважаємо вільним
            }
        }
        const keys = Object.keys(sfxPlaying).filter(k => k !== except);
        if (keys.length >= SFX_MAX_CHANNELS) {
            const oldest = keys.reduce((a, b) => (sfxPlaying[a] <= sfxPlaying[b] ? a : b));
            const n = sfxNodeOf(oldest);
            if (n !== undefined) {
                setProp(n, "control", "stop");
            }
            delete sfxPlaying[oldest];
        }
    };
    const playNode = (node: DomNode, vol: number, key: string): void => {
        freeChannel(key);
        sfxPlaying[key] = Date.now();
        setProp(node, "volume", Math.round(vol));
        setProp(node, "control", "stop");
        setProp(node, "control", "play");
    };
    const playVoice = (file: string, vol: number): void => {
        if (voiceNode === undefined) {
            return;
        }
        voiceVol = vol;
        if (voiceFile === file && voiceReady) {
            playNode(voiceNode, vol, "~voice");
            return;
        }
        voiceFile = file;
        voiceReady = false;
        voiceWant = Date.now();
        setProp(voiceNode, "uri", sfxUrl(file));
    };
    const playSfx = (event: string, wx?: number, wz?: number): void => {
        const def = SFX[event];
        if (def === undefined) {
            return;
        }
        if (!musicOn()) {
            return; // режим mute: вимкнено все (і музику, і ефекти)
        }
        let vol = def.volume * sfxScale;
        if (wx !== undefined && wz !== undefined) {
            vol *= Math.max(0, 1 - Math.hypot(wx - curX, wz - curZ) / SFX_HEARD_DIST);
            if (vol < 5) {
                return;
            }
        }
        const file = def.files[Math.floor(Math.random() * def.files.length)];
        console.log(`[v2] sfx play event=${event} file=${file} vol=${Math.round(vol)} scale=${sfxScale}`);
        const node = sfxNodes[file];
        if (node !== undefined) {
            sfxVol[file] = vol;
            playNode(node, vol, file);
        } else {
            playVoice(file, vol);
        }
    };

    const showStats = (): void => {
        const hp = Math.max(0, Math.round(playerHp));
        setVScore(String(score).padStart(6, "0"));
        setVLives(String(lives));
        setVHealth(String(hp));
        setVAmmo(String(playerAmmo));
        setHpColor(hp <= STATUS_BAR.lowHp ? STATUS_BAR.lowHpColor : STATUS_BAR.color);
    };
    showStats();
    const flash = (node: DomNode | undefined, ms: number): void => {
        if (node !== undefined) {
            setProp(node, "visible", true);
            setTimeout(() => setProp(node, "visible", false), ms);
        }
    };
    // Випадкова поява ворогів (режим trickle, doc/enemy-spawning.md)
    const spawnRand = makeRng(ENEMY_SPAWN.seed);
    let spawnNext: number = ENEMY_SPAWN.initialDelayS; // секунд до дозволеної появи
    let spawnAcc = 0;
    let spawnedTotal = 0;
    const pickSpawnType = (): string => {
        const keys = Object.keys(ENEMY_SPAWN.types);
        const sum = keys.reduce((s, k) => s + ENEMY_SPAWN.types[k], 0);
        let r = spawnRand() * sum;
        for (const k of keys) {
            r -= ENEMY_SPAWN.types[k];
            if (r <= 0) {
                return k;
            }
        }
        return keys[0] ?? "soldier";
    };
    /** Здобич з тіла: коли гравець переступив лежаче тіло, один раз за тіло: патрони завжди, з імовірністю малий приз (монети чи здоров'я). */
    const lootCorpses = (px: number, pz: number): void => {
        for (let a = 0; a < ENEMIES.length; a++) {
            const es = enemyState[a];
            if (es.mode !== "dead" || actorActive[a] === 0 || looted[a] === 1 || es.t < ENEMY_LOOT.afterDeathS || fadeAt[a] >= 0) {
                continue;
            }
            if ((actorX[a] - px) ** 2 + (actorZ[a] - pz) ** 2 > ENEMY_LOOT.radiusCells * ENEMY_LOOT.radiusCells) {
                continue;
            }
            looted[a] = 1;
            const l = rollLoot(ENEMY_LOOT, spawnRand, playerHp >= PLAYER_STATS.hp);
            playerAmmo += l.ammo;
            const parts = [`ammo +${l.ammo}`];
            playSfx("pickAmmo");
            if (l.coins > 0) {
                collected.coin = (collected.coin ?? 0) + l.coins;
                score += (ITEM_TYPES.coin?.score ?? 0) * l.coins;
                parts.push(`coins +${l.coins}`);
                playSfx("pickCoin");
            } else if (l.heal > 0) {
                playerHp = Math.min(PLAYER_STATS.hp, playerHp + l.heal);
                parts.push(`health +${l.heal}`);
                playSfx("pickHealth");
            }
            console.log(`[v2] loot corpse=${a} ammo=${l.ammo} coins=${l.coins} heal=${l.heal}`);
            say(`Loot: ${parts.join(", ")}`);
            showStats();
        }
    };
    const trySpawn = (px: number, pz: number): void => {
        const others: { x: number; z: number }[] = [];
        for (let a = 0; a < ENEMIES.length; a++) {
            if (actorActive[a] === 1 && enemyState[a].mode !== "dead") {
                others.push({ x: actorX[a], z: actorZ[a] });
            }
        }
        if (others.length >= ENEMY_SPAWN.maxAlive || (ENEMY_SPAWN.maxTotal > 0 && spawnedTotal >= ENEMY_SPAWN.maxTotal)) {
            return;
        }
        let slot = -1;
        for (let a = 0; a < ENEMIES.length; a++) {
            if (actorActive[a] === 0) {
                slot = a;
                break;
            }
        }
        if (slot < 0) {
            return; // пул зайнятий
        }
        const pick = pickSpawnCell(
            { level: LEVEL, origin: MAP.origin, playerX: px, playerZ: pz, cellSpace: SPACES.cellSpace, playerSpace: spaceAt(SPACES, px, pz), isDoorOpen: isDoorOpenAt, others, rand: spawnRand },
            { minDistCells: ENEMY_SPAWN.minDistCells, maxDistCells: ENEMY_SPAWN.maxDistCells, minGapCells: ENEMY_SPAWN.minGapCells, attempts: ENEMY_SPAWN.attempts }
        );
        if (pick === null) {
            return; // вдалої точки зараз нема: спробуємо наступного тіку
        }
        const type = pickSpawnType();
        ENEMIES[slot] = { type, col: pick.col, row: pick.row, x: pick.x, z: pick.z };
        enemyTypeIdx[slot] = ENEMY_TYPE_KEYS.indexOf(type);
        actorX[slot] = pick.x;
        actorZ[slot] = pick.z;
        const es = createEnemyState(pick.x, pick.z, ENEMY_TYPES[type]?.hp ?? 3);
        if (spawnRand() < ENEMY_SPAWN.alertedChance) {
            es.alerted = true;
            es.mode = "chase";
        }
        enemyState[slot] = es;
        corpseAlpha[slot] = 1;
        looted[slot] = 0;
        fadeAt[slot] = -1;
        deathSpace[slot] = -1;
        actorActive[slot] = 1;
        setActorSpace(SPACES, slot, spaceAt(SPACES, pick.x, pick.z));
        spawnedTotal++;
        spawnNext = ENEMY_SPAWN.intervalS[0] + spawnRand() * (ENEMY_SPAWN.intervalS[1] - ENEMY_SPAWN.intervalS[0]);
        dirty = true;
        console.log(`[v2] spawn slot=${slot} type=${type} at=${pick.col},${pick.row} alerted=${es.alerted} total=${spawnedTotal}`);
    };

    const resetWorld = (): void => {
        playerHp = PLAYER_STATS.hp;
        playerAmmo = PLAYER_STATS.ammo;
        playerDead = false;
        deathT = 0;
        Object.assign(wst, newWeaponState(PISTOL_IDX));
        attackT = -1;
        switchT = -1;
        shownW = PISTOL_IDX;
        pX = START.x;
        pZ = START.z;
        pYaw = START.yawDeg * DEG;
        spawnNext = ENEMY_SPAWN.initialDelayS;
        spawnAcc = 0;
        spawnedTotal = 0;
        ENEMIES.forEach((en, a) => {
            if (a >= N_MAP) {
                enemyState[a] = inactiveState(); // слот під появу: порожній
                actorActive[a] = 0;
                setActorSpace(SPACES, a, -1);
                return;
            }
            enemyState[a] = createEnemyState(en.x, en.z, ENEMY_TYPES[en.type]?.hp ?? 3);
            actorX[a] = en.x;
            actorZ[a] = en.z;
            actorActive[a] = 1;
            corpseAlpha[a] = 1;
            looted[a] = 0;
            fadeAt[a] = -1;
            setActorSpace(SPACES, a, spaceAt(SPACES, en.x, en.z));
        });
        dirty = true;
        showStats();
        say("Respawn");
    };
    const allyBuf: AllyRef[] = []; // союзники поточного ворога (вигляд на пул, без нових об'єктів щокадру)
    const allyPool: AllyRef[] = [];
    /** Дружній вогонь: промах ворога влучив у ворога id (у лоб); без очок і здобичі гравцеві. */
    const hurtAlly = (id: number, damage: number): void => {
        const es = enemyState[id];
        if (hurtEnemy(es, damage)) {
            deathSpace[id] = spaceAt(SPACES, actorX[id], actorZ[id]);
            playSfx("enemyDeath", actorX[id], actorZ[id]);
        } else {
            playSfx("enemyPain", actorX[id], actorZ[id]);
        }
        console.log(`[v2] friendly fire enemy=${id} hp=${es.hp}`);
        dirty = true;
    };
    const onPlayerHit = (damage: number): void => {
        if (playerDead || immortal) {
            return;
        }
        playerHp -= damage;
        flash(hurtNode, 120);
        playSfx(playerHp <= 0 ? "playerDeath" : "playerPain");
        console.log(`[v2] combat playerHit damage=${damage} hp=${playerHp}`);
        if (playerHp <= 0) {
            playerDead = true;
            lives--;
            if (lives <= 0) {
                lives = PLAYER_STATS.lives;
                score = 0;
                say("GAME OVER");
            } else {
                say("YOU DIED");
            }
            console.log(`[v2] combat playerDead lives=${lives}`);
            setTimeout(resetWorld, 2000);
        }
        showStats();
    };

    // Цілі для автоприцілювання: масив оновлюється на місці (без виділення пам'яті щокадру)
    const aimTargets: AimTarget[] = ENEMIES.map(() => ({ x: 0, z: 0, half: 0, assist: 0, alive: false }));
    const enemyDrawn = new Uint8Array(ENEMIES.length); // які вороги намальовані в останньому кадрі: цілитись можна лише в тих, кого видно
    const refreshAimTargets = (): void => {
        for (let a = 0; a < ENEMIES.length; a++) {
            const ty = ENEMY_TYPES[ENEMIES[a].type];
            const t = aimTargets[a];
            t.x = actorX[a];
            t.z = actorZ[a];
            t.half = (ty?.width ?? 0.8) * PLAYER_STATS.hitHalfWidthFactor;
            t.assist = ty?.autoAim ?? 0;
            t.alive = actorActive[a] === 1 && enemyState[a].mode !== "dead" && enemyDrawn[a] === 1;
        }
    };

    // --- Зброя від першої особи (config/weapons.ts, map/weapon-logic.ts): пістолет і ніж, перемикання REV/FWD по колу, автозаміна на ніж без патронів ---
    const wst = newWeaponState(PISTOL_IDX);
    let attackT = -1; // час від початку атаки, с; -1 не атакує
    let attackHit = false;
    let shownW = PISTOL_IDX; // яка зброя зараз показана (може відставати від wst під час анімації заміни)
    let switchT = -1; // анімація заміни: опускання, потім піднімання; -1 нема
    const weaponHasAmmo = (i: number): boolean => !WEAPONS[i].needsAmmo || playerAmmo > 0;
    const attackLen = (i: number): number => WEAPONS[i].attack.reduce((t, f) => t + f[1], 0);

    /** Удар/постріл у момент урону: ціль під прицілом (точне влучання, інакше автоприцілювання) у межах дальності зброї, з прямою видимістю. */
    const weaponHit = (wi: number): void => {
        const def = WEAPONS[wi];
        let msg = def.actionLabel;
        if (!auto) {
            refreshAimTargets();
            const best = pickTarget(aimTargets, curX, curZ, curYaw, AUTO_AIM, i => lineOfSight(LEVEL, MAP.origin, curX, curZ, actorX[i], actorZ[i], isDoorOpenAt), def.rangeCells ?? Infinity);
            if (best >= 0) {
                const es = enemyState[best];
                msg = "Hit";
                if (hurtEnemy(es, def.damage)) {
                    deathSpace[best] = spaceAt(SPACES, actorX[best], actorZ[best]);
                    msg = "Enemy down";
                    playSfx("enemyDeath", actorX[best], actorZ[best]);
                } else {
                    playSfx("enemyPain", actorX[best], actorZ[best]);
                }
                console.log(`[v2] combat hit weapon=${def.id} enemy=${best} hp=${es.hp}`);
                dirty = true;
            }
            showStats();
        }
        say(msg);
    };

    /** OK: початок атаки поточної зброї (пістолет витрачає патрон, без патронів автоматично ніж). */
    const shoot = (): void => {
        if (playerDead || attackT >= 0 || switchT >= 0) {
            return;
        }
        if (wst.temp >= 0) {
            say("No ammo"); // зараз показана порожня зброя
            playSfx("dryFire");
            return;
        }
        const def = WEAPONS[wst.current];
        if (!auto && def.needsAmmo) {
            if (playerAmmo <= 0) {
                autoKnifeIfEmpty(wst, true, 0, KNIFE_IDX);
                say("Out of ammo: knife");
                playSfx("dryFire");
                return;
            }
            playerAmmo--;
            showStats();
        }
        console.log(`[v2] action attack weapon=${def.id} ammo=${playerAmmo}`);
        attackT = 0;
        attackHit = false;
        playSfx(def.sfx);
        if (def.flash) {
            flash(flashNode, SHOOT.flashMs);
        }
    };

    /** REV (dir -1) / FWD (dir 1): наступна зброя по колу; порожня показується на emptyShowS і веде далі повторним натисканням. */
    const weaponStep = (dir: 1 | -1): void => {
        if (playerDead || attackT >= 0) {
            return;
        }
        const r = cycleWeapon(wst, dir, WEAPONS.length, weaponHasAmmo, Date.now() / 1000, WEAPON_VIEW.emptyShowS);
        if (r === "empty") {
            say("No ammo");
            playSfx("dryFire");
        } else if (r === "switched") {
            say(WEAPONS[wst.current].label);
        }
    };

    /** Щокадру: закінчення показу порожньої зброї, автозаміна, хід атаки (урон у hitAtS), анімація заміни. */
    const updateWeapon = (dtS: number): void => {
        const nowS = Date.now() / 1000;
        expireTemp(wst, nowS);
        if (attackT < 0 && !playerDead) {
            if (autoKnifeIfEmpty(wst, WEAPONS[wst.current].needsAmmo, playerAmmo, KNIFE_IDX)) {
                say("Out of ammo: knife");
            } else if (pistolBackIfAmmo(wst, playerAmmo, PISTOL_IDX)) {
                say(WEAPONS[PISTOL_IDX].label);
            }
        }
        if (attackT >= 0) {
            attackT += dtS;
            const def = WEAPONS[shownW];
            if (!attackHit && attackT >= def.hitAtS) {
                attackHit = true;
                weaponHit(shownW);
            }
            if (attackT >= attackLen(shownW)) {
                attackT = -1;
            }
        }
        const want = wst.temp >= 0 ? wst.temp : wst.current;
        if (switchT < 0 && want !== shownW && attackT < 0) {
            switchT = 0;
        }
        if (switchT >= 0) {
            switchT += dtS;
            if (switchT >= WEAPON_VIEW.switchS && shownW !== want) {
                shownW = want;
            }
            if (switchT >= 2 * WEAPON_VIEW.switchS) {
                switchT = -1;
            }
        }
    };

    // вузли кадрів зброї (по постеру на кадр, видимий один), кеш видимості й позиції
    const weaponNodes: (DomNode | undefined)[][] = WEAPONS.map(w => new Array(10).fill(undefined) as (DomNode | undefined)[]);
    let weaponKey = -1; // w * 100 + кадр показаного вузла
    let weaponLastX = Number.NaN;
    let weaponLastY = Number.NaN;
    let bobPhase = 0;
    const drawWeapon = (dtS: number): void => {
        const wi = shownW;
        const def = WEAPONS[wi];
        const w = def.frameW * WEAPON_VIEW.scale;
        const h = def.frameH * WEAPON_VIEW.scale;
        let frame = def.idleFrame;
        if (attackT >= 0) {
            let tt = attackT;
            for (const [f, dur] of def.attack) {
                frame = f;
                if (tt < dur) {
                    break;
                }
                tt -= dur;
            }
        }
        // зміна зброї: опускання вниз, потім піднімання; мертвий гравець: зброя опущена
        let drop = 0;
        if (playerDead) {
            drop = 1;
        } else if (switchT >= 0) {
            const half = WEAPON_VIEW.switchS;
            drop = switchT < half ? switchT / half : 1 - (switchT - half) / half;
        }
        const moving = !playerDead && (hold.moveForward || hold.moveBack) && !auto;
        bobPhase += moving ? dtS * WEAPON_VIEW.bobSpeed : 0;
        const bx = moving ? Math.sin(bobPhase) * WEAPON_VIEW.bobX : 0;
        const by = moving ? Math.abs(Math.cos(bobPhase)) * WEAPON_VIEW.bobY : 0;
        const key = wi * 100 + frame;
        const show = drop < 1;
        const node = weaponNodes[wi][frame];
        if (weaponKey !== key || !show) {
            if (weaponKey >= 0) {
                const old = weaponNodes[Math.floor(weaponKey / 100)][weaponKey % 100];
                if (old !== undefined && (weaponKey !== key || !show)) {
                    setProp(old, "visible", false);
                }
            }
            weaponKey = show ? key : -1;
            if (show && node !== undefined) {
                setProp(node, "visible", true);
                weaponLastX = Number.NaN;
            }
        }
        if (show && node !== undefined) {
            const anchor = def.sightX !== undefined ? def.sightX * WEAPON_VIEW.scale : w / 2; // точка кадру під центром екрана (мушка чи центр)
            const x = Math.round(SCREEN_WIDTH / 2 - anchor + WEAPON_VIEW.offsetX + bx);
            const y = Math.round(WEAPON_VIEW.bottomY - h + drop * h + by);
            if (x !== weaponLastX || y !== weaponLastY) {
                weaponLastX = x;
                weaponLastY = y;
                setProp(node, "translation", [x, y]);
            }
        }
    };

    /** Двері «перед тобою»: найближчі в межах відстані й кута від погляду, звернені видимою стороною до гравця. */
    const openDoor = (silent = false): boolean => {
        const fx = Math.sin(curYaw);
        const fz = Math.cos(curYaw);
        const maxCos = Math.cos((INTERACTION.doorAngleDeg * Math.PI) / 180);
        let best = -1;
        let bestDist = INTERACTION.doorRangeCells * CORRIDOR_SCALE;
        for (let i = 0; i < DOORS.length; i++) {
            const d = DOORS[i];
            const vx = d.x - curX;
            const vz = d.z - curZ;
            const dist = Math.hypot(vx, vz);
            if (dist > bestDist || dist === 0) {
                continue;
            }
            const visibleSide = d.nx * -vx + d.nz * -vz > 0; // гравець з видимого боку дверей
            if (visibleSide && (vx * fx + vz * fz) / dist >= maxCos) {
                best = i;
                bestDist = dist;
            }
        }
        if (best < 0) {
            if (!silent) {
                console.log("[v2] action openDoor: перед тобою дверей немає");
                say("No door ahead");
            }
            return false;
        }
        const id = DOORS[best].id;
        doorCellOpen[id] = !doorCellOpen[id];
        playSfx("door", DOORS[best].x, DOORS[best].z);
        dirty = true;
        traceFrames = 10;
        console.log(`[v2] action openDoor door=${id} open=${doorCellOpen[id]} dist=${bestDist.toFixed(2)}`);
        say(doorCellOpen[id] ? "Door opened" : "Door closed");
        return true;
    };

    /** Підбір призу/бонусу поруч. Призів у картах ще немає, тому завжди false; тут буде пошук у радіусі INTERACTION.pickupRangeCells. */
    /** Автодвері: відчиняє двері, до яких підійшли гравець чи ворог, і зачиняє ті, від яких усі відійшли. */
    const doorFarT = new Float64Array(DOOR_CELLS.length);
    const updateAutoDoors = (dtS: number): void => {
        const openR2 = AUTO_DOORS.openRangeCells * AUTO_DOORS.openRangeCells;
        const closeR2 = AUTO_DOORS.closeRangeCells * AUTO_DOORS.closeRangeCells;
        for (let i = 0; i < DOOR_CELLS.length; i++) {
            const d = DOOR_CELLS[i];
            const dx = MAP.origin.x + d.col + 0.5;
            const dz = MAP.origin.z + (LEVEL.rows - 1 - d.row) + 0.5;
            let near = (curX - dx) ** 2 + (curZ - dz) ** 2; // найближча до дверей істота (квадрат відстані)
            for (let a = 0; a < ENEMIES.length; a++) {
                if (enemyState[a].mode !== "dead") {
                    near = Math.min(near, (actorX[a] - dx) ** 2 + (actorZ[a] - dz) ** 2);
                }
            }
            if (!doorCellOpen[i]) {
                if (near <= openR2) {
                    doorCellOpen[i] = true;
                    playSfx("door", dx, dz);
                    doorFarT[i] = 0;
                    dirty = true;
                    console.log(`[v2] autoDoor open door=${i}`);
                }
            } else if (near > closeR2) {
                doorFarT[i] += dtS;
                if (doorFarT[i] >= AUTO_DOORS.closeDelayS) {
                    doorCellOpen[i] = false;
                    playSfx("door", dx, dz);
                    doorFarT[i] = 0;
                    dirty = true;
                    console.log(`[v2] autoDoor close door=${i}`);
                }
            } else {
                doorFarT[i] = 0;
            }
        }
    };

    /** Підбирає предмет i: лічильник, ефект (патрони, здоров'я), повідомлення. */
    const collectItem = (i: number, how: string, dist: number): void => {
        itemActive[i] = 0;
        const type = ITEMS[i].type;
        collected[type] = (collected[type] ?? 0) + 1;
        score += ITEM_TYPES[type]?.score ?? 0;
        dirty = true;
        console.log(`[v2] action pickUp(${how}) item=${i} type=${type} dist=${dist.toFixed(2)} total=${collected[type]}`);
        if (type === "ammo") {
            playerAmmo += PLAYER_STATS.ammoPerPickup;
        } else if (type === "medkit") {
            playerHp = Math.min(PLAYER_STATS.hp, playerHp + PLAYER_STATS.healPerMedkit);
        }
        playSfx(type === "ammo" ? "pickAmmo" : type === "medkit" ? "pickHealth" : "pickCoin");
        showStats();
        say(`Picked up: ${ITEM_TYPES[type]?.label ?? type} (${collected[type]})`);
    };

    /** Підбір кнопкою: найближчий предмет у радіусі INTERACTION.pickupRangeCells. */
    const pickUp = (): boolean => {
        let best = -1;
        let bestD = INTERACTION.pickupRangeCells * CORRIDOR_SCALE;
        for (let i = 0; i < ITEMS.length; i++) {
            if (itemActive[i] === 0) {
                continue;
            }
            const d = Math.hypot(ITEMS[i].x - curX, ITEMS[i].z - curZ);
            if (d <= bestD) {
                bestD = d;
                best = i;
            }
        }
        if (best < 0) {
            return false;
        }
        collectItem(best, "button", bestD);
        return true;
    };

    /** Автопідбір: предмети з autoPickup, до яких камера підійшла ближче AUTO_PICKUP_RANGE. Аптечка при повному здоров'ї лишається. */
    const autoPickUp = (): void => {
        const r2 = AUTO_PICKUP_RANGE * AUTO_PICKUP_RANGE;
        for (let i = 0; i < ITEMS.length; i++) {
            if (itemActive[i] === 0 || ITEM_TYPES[ITEMS[i].type]?.autoPickup !== true) {
                continue;
            }
            const dx = ITEMS[i].x - curX;
            const dz = ITEMS[i].z - curZ;
            if (dx * dx + dz * dz > r2 || (ITEMS[i].type === "medkit" && playerHp >= PLAYER_STATS.hp)) {
                continue;
            }
            collectItem(i, "auto", Math.sqrt(dx * dx + dz * dz));
        }
    };

    /** Replay: двері перед тобою, інакше приз поруч. */
    const interact = (): void => {
        if (!openDoor(true) && !pickUp()) {
            say("Nothing here");
        }
    };

    /** Музика як SoundEffect (WAV): потоковий Audio застрягав на буферизації; петля по завершенні. */
    let musicNode: DomNode | undefined;
    let musicCounted = false;
    const playMusic = (): void => {
        if (musicNode !== undefined && musicOn() && gameStarted()) {
            setProp(musicNode, "volume", musicVol);
            setProp(musicNode, "control", "stop");
            setProp(musicNode, "control", "play");
        }
    };
    /** Застосовує одне налаштування до двіжка. */
    const muteAllSfx = (): void => {
        for (const k of Object.keys(sfxPlaying)) {
            const n = k === "~voice" ? voiceNode : sfxNodes[k];
            if (n !== undefined) {
                setProp(n, "control", "stop");
            }
            delete sfxPlaying[k];
        }
    };
    const applySetting = (key: string, v: SettingValue): void => {
        if (key === "music") {
            setMusicOn(v === true);
            if (v !== true) {
                muteAllSfx();
            }
            if (musicNode !== undefined) {
                if (v === true) {
                    playMusic();
                } else {
                    setProp(musicNode, "control", "stop");
                }
            }
        } else if (key === "musicVolume") {
            musicVol = Number(v);
            // SoundEffect бере гучність у момент play, на тому, що вже грає, зміна не чутна: перезапускаємо трек
            playMusic();
        } else if (key === "sfxVolume") {
            sfxScale = Number(v) / 100;
            playSfx("pickCoin"); // зразок нової гучності
        } else if (key === "autoAim") {
            AUTO_AIM.weight = Number(v);
            AUTO_AIM.enabled = Number(v) > 0;
        } else if (key === "crosshair") {
            setCrosshairOn(v === true);
        } else if (key === "flashlight") {
            ENV.flashlight.on = v === true;
            envApplied = ""; // перерахувати тон підлоги й стелі
            dirty = true;
        } else if (key === "randomEnemies") {
            ENEMY_SPAWN.enabled = v === true;
        } else if (key === "immortal") {
            immortal = v === true;
        } else if (key === "debugHud") {
            setDebugOn(v === true);
        } else if (key === "weapon") {
            const wi = WEAPONS.findIndex(w => w.label === v);
            if (wi >= 0 && wi !== wst.current && attackT < 0 && !playerDead) {
                if (WEAPONS[wi].needsAmmo && playerAmmo <= 0) {
                    say("No ammo");
                    playSfx("dryFire");
                } else {
                    wst.current = wi; // вибір з меню: ручний (автоніж скидається)
                    wst.temp = -1;
                    wst.autoKnife = false;
                    say(WEAPONS[wi].label);
                }
            }
        }
    };
    /** Реєстр пристрою (getRegistry асинхронний): читаємо збережене при старті, пишемо після кожної зміни. */
    let settingsLoaded = false;
    const loadSavedSettings = (): void => {
        getRegistry()
            .then(reg => {
                const saved = parseSettings(MENU_ITEMS, reg.create(SETTINGS_SECTION).read(SETTINGS_KEY));
                setVals(saved);
                applyAllSettings();
                settingsLoaded = true;
                console.log(`[v2] settings loaded: ${serializeSettings(MENU_ITEMS, saved)}`);
            })
            .catch(e => {
                settingsLoaded = true; // нема реєстру чи помилка: граємо зі значеннями за замовчуванням
                console.log(`[v2] settings read failed: ${String(e)}`);
            });
    };
    const saveSettings = (): void => {
        const raw = serializeSettings(MENU_ITEMS, vals());
        getRegistry()
            .then(reg => {
                reg.create(SETTINGS_SECTION).write(SETTINGS_KEY, raw);
                return reg.flush();
            })
            .catch(e => console.log(`[v2] settings write failed: ${String(e)}`));
    };
    const setSetting = (key: string, v: SettingValue): void => {
        setVals({ ...vals(), [key]: v });
        applySetting(key, v);
        saveSettings();
    };
    const applyAllSettings = (): void => {
        for (const it of MENU_ITEMS) {
            if (it.type !== "action" && it.key !== "weapon") {
                applySetting(it.key, vals()[it.key]);
            }
        }
    };
    const openMenu = (): void => {
        hold.moveForward = hold.moveBack = hold.turnLeft = hold.turnRight = false;
        setVals({ ...vals(), weapon: WEAPONS[wst.current].label });
        setMenuSel(0);
        setMenuOpen(true);
    };
    const closeMenu = (): void => {
        setMenuOpen(false);
        dirty = true;
    };
    const menuActivate = (it: MenuItem): void => {
        if (it.type === "action") {
            if (it.key === "restart") {
                resetWorld();
            }
            closeMenu();
        } else {
            setSetting(it.key, cycleValue(it, vals()[it.key]));
        }
    };
    /** Клавіші в меню: Up/Down рядки (по колу в стовпці), Left/Right стовпці, OK зміна значення чи дія, * закрити. */
    const menuKey = (name: string): void => {
        const sel = menuSel();
        const it = MENU_ITEMS[sel];
        if (name === "up") {
            setMenuSel(moveRow(sel, -1, MENU_COLUMNS)); // по рядках стовпця, по колу
        } else if (name === "down") {
            setMenuSel(moveRow(sel, 1, MENU_COLUMNS));
        } else if (name === "left" || name === "right") {
            setMenuSel(moveColumn(sel, name === "right" ? 1 : -1, MENU_COLUMNS, MENU_LAYOUT.rows.map(r => r.y))); // між стовпцями
        } else if (name === "OK") {
            menuActivate(it);
        } else if (name === "options" || name === "back") {
            closeMenu(); // Back у меню повертає в гру (BaseAppScene.brs віддає Back системі лише коли меню закрите)
        }
    };
    const startGame = (): void => {
        setGameStarted(true);
        props.loading.done();
        playMusic();
        dirty = true;
        console.log("[v2] game started");
    };

    const toggleMusic = (): void => {
        setVals({ ...vals(), music: !musicOn() });
        setMusicOn(!musicOn());
        saveSettings();
        if (!musicOn()) {
            muteAllSfx();
        }
        if (musicNode !== undefined) {
            if (musicOn()) {
                playMusic();
            } else {
                setProp(musicNode, "control", "stop");
            }
        }
        playSfx("menuToggle");
        say(musicOn() ? "Sound: ON" : "Sound: OFF");
        console.log(`[v2] action toggleMusic on=${musicOn()}`);
    };

    const toggleCamera = (): void => {
        auto = !auto;
        if (auto) {
            startTour();
        } else {
            pX = curX;
            pZ = curZ;
            pYaw = curYaw;
        }
        console.log(`[v2] action toggleCamera mode=${auto ? "auto" : "manual"}`);
    };

    const runPress = (action: PressAction): void => {
        if (action === "interact") {
            interact();
        } else if (action === "shoot") {
            shoot();
        } else if (action === "openDoor") {
            openDoor();
        } else if (action === "weaponPrev") {
            weaponStep(-1);
        } else if (action === "weaponNext") {
            weaponStep(1);
        } else if (action === "toggleMusic") {
            toggleMusic();
        } else {
            toggleCamera();
        }
    };

    // Обробка клавіші: signal-и (menuOpen, gameStarted, vals тощо) читаються в untrack, інакше ефект перезапускався б при їх зміні й повторював стару клавішу
    const handleKey = (v: string): void => {
        const parts = v.split(":");
        const name = parts[0];
        const down = parts[1] === "1";
        const repeat = down && isDown[name] === true; // автоповтор утримання: не нове натискання
        isDown[name] = down;

        if (!gameStarted()) {
            // екран завантаження: OK починає гру, коли ресурси готові
            if (down && !repeat && name === "OK" && loadReady()) {
                startGame();
            }
            return;
        }
        if (menuOpen()) {
            if (down && (!repeat || name === "left" || name === "right" || name === "up" || name === "down")) {
                menuKey(name);
            }
            return;
        }
        const holdAction = HOLD_BINDINGS[name] as HoldAction | undefined;
        if (holdAction !== undefined) {
            hold[holdAction] = down;
        }
        if (!down || repeat) {
            return;
        }
        if (name === "options") {
            openMenu();
            return;
        }
        const now = Date.now();
        const pressAction = PRESS_BINDINGS[name] as PressAction | undefined;
        if (pressAction !== undefined) {
            runPress(pressAction);
        }
        for (const dt of DOUBLE_TAP_BINDINGS) {
            if (dt.key !== name) {
                continue;
            }
            const prev = lastPress[name] ?? 0;
            if (prev > 0 && now - prev <= dt.maxIntervalMs) {
                lastPress[name] = 0; // потрійне натискання не повторює дію
                runPress(dt.action);
            } else {
                lastPress[name] = now;
            }
        }
    };
    createEffect(() => {
        const e = inputs.keyEvent as { key?: string; press?: boolean } | undefined;
        if (!e || e.key === undefined) {
            return;
        }
        const v = `${e.key}:${e.press === true ? "1" : "0"}`;
        untrack(() => handleKey(v));
    });
    // Клавіші, які вузол забирає (системі їх не віддаємо, тож клік не лунає); back віддаємо системі (вихід із застосунку), крім відкритого меню
    createEffect(() => {
        const keys: Record<string, boolean> = { OK: true, up: true, down: true, left: true, right: true, play: true, fwd: true, rev: true, replay: true, options: true, info: true };
        if (menuOpen()) {
            keys.back = true;
        }
        props.outputs.handledKeys(keys);
    });

    // скільки подій готовності чекаємо на екрані завантаження (постери стін, предметів, ворогів, зброї, панелі; звуки; музика)
    const totalLoadCount = (): number =>
        NODES + 2 + ITEM_TYPE_KEYS.length * ITEM_SLOTS_PER_TYPE * (2 * ITEM_STRIPS + 2) + ENEMY_TYPE_KEYS.length * ENEMY_SLOT_COUNT * NF * ENEMY_STRIPS + WEAPONS.length * 10 + 1 + SFX_CORE.length + 1;
    let running = true;
    let lastFrame = Date.now();
    const t0 = Date.now();
    let secStart = t0;
    let framesThisSec = 0;
    let tSet = 0;
    let tCast = 0; // з tSet: час променів видимості, мс за секунду
    let visibleCount = 0;
    const cellsPerLevel: number[] = new Array(NL).fill(0);

    const ready = (): boolean => nodes.every(a => a.every(b => b.every(n => n !== undefined)));

    const hideCell = (ci: number): void => {
        cur[ci] = -1; // слоти звільняє облік usedNow/usedPrev наприкінці кадру
    };

    /** Ховає вузли слотів [from, to) рівня. */
    const hideSlots = (ni: number, level: number, from: number, to: number): void => {
        const cap = capOf(ni, level);
        const n = LEVELS[level].n;
        const sh = shown[ni][level];
        const nd = nodes[ni][level];
        for (let s = from; s < to; s++) {
            for (let k = 0; k < n; k++) {
                const si = k * cap + s;
                if (sh[si]) {
                    setProp(nd[si] as DomNode, "visible", false);
                    sh[si] = false;
                }
            }
        }
    };

    /** Малює комірку на рівні `level` (межі рівномірні за світовою довжиною). */
    const bLeft = new Float64Array(40);
    const bZ = new Float64Array(40);
    const bOk = new Uint8Array(40);
    const drawCell = (ci: number, wantLevel: number, sr: number, x0: number, z0: number, x1: number, z1: number, slideQ = 0, side: 1 | -1 = 1): void => {
        const ni = CELL_NAME[ci];
        // Якщо пул потрібного рівня повний, грань падає на грубіший рівень, потім на тонший; викидається лише без місця взагалі
        let level = wantLevel;
        while (level < NL && usedNow[ni][level] >= capOf(ni, level)) {
            level++;
        }
        if (level >= NL) {
            level = wantLevel - 1;
            while (level >= 0 && usedNow[ni][level] >= capOf(ni, level)) {
                level--;
            }
            if (level < 0) {
                overflow++;
                return;
            }
        }
        const n = LEVELS[level].n;
        const slot = usedNow[ni][level];
        const cap = capOf(ni, level);
        usedNow[ni][level] = slot + 1;
        const nd = nodes[ni][level];
        const sh = shown[ni][level];
        for (let j = 0; j <= n; j++) {
            const u = j / n;
            const sx = x0 + (x1 - x0) * u;
            const sz = z0 + (z1 - z0) * u;
            bZ[j] = sz;
            bOk[j] = sz > NEAR_PLANE ? 1 : 0;
            bLeft[j] = sz > NEAR_PLANE ? CX + (sx / sz) * FOV : 0;
        }
        for (let k = 0; k < n; k++) {
            const si = k * cap + slot;
            const node = nd[si] as DomNode;
            const j = slideQ > 0 ? slideSlot(k, n, side, slideQ) : k; // слот, де малюється смуга k (двері їдуть, смуги в стіні вилучені)
            if (j < 0) {
                if (sh[si]) {
                    setProp(node, "visible", false);
                    sh[si] = false;
                }
                continue;
            }
            const prevOk = bOk[j] === 1;
            const ok = bOk[j + 1] === 1;
            const prevLeft = bLeft[j];
            const left = bLeft[j + 1];
            const prevZ = bZ[j];
            const sz = bZ[j + 1];
            // Цілі піксельні межі смуги: сусідні смуги стикаються без щілин і накладань
            const strL = Math.round(prevLeft);
            const strR = Math.round(left);
            // Видима частина смуги: найбільший перетин із видимими підінтервалами грані (що закрито ближчими, не малюється)
            let vl = 0;
            let vr = 0;
            if (ok && prevOk && strR > strL && strR > 0 && strL < SCREEN_WIDTH) {
                let best = 0.99;
                const ivBase = sr * MAX_IV;
                for (let q = 0; q < spanRes.ivCount[sr]; q++) {
                    // до краю екрана смугу не обрізаємо (вузол виходить за екран, текстура не стискається); обрізаємо лише по межі ближньої грані
                    const ivs = spanRes.ivS[ivBase + q];
                    const ive = spanRes.ivE[ivBase + q];
                    const lo = ivs <= 0.5 ? strL : Math.max(Math.round(ivs), strL);
                    const hi = ive >= SCREEN_WIDTH - 0.5 ? strR : Math.min(Math.round(ive), strR);
                    if (hi - lo > best) {
                        best = hi - lo;
                        vl = lo;
                        vr = hi;
                    }
                }
            }
            if (vr > vl) {
                if (!sh[si]) {
                    setProp(node, "visible", true);
                    sh[si] = true;
                }
                const hI = Math.round((FOV * ROOM_HEIGHT_WORLD * WALL_CELL) / ((prevZ + sz) / 2));
                const yI = Math.round(CY - hI / 2 - (camDrop * FOV) / ((prevZ + sz) / 2)); // камера нижче: стіна зсувається вгору на camDrop * FOV / z
                // останню смугу грані (не зрізану ближньою) розширюємо на піксель вправо: закриває можливу щілину між гранями
                const wI = vr - vl + (j === n - 1 && vr === strR ? 1 : 0);
                const cv = lastVals[ni][level];
                const cb = si * 4;
                if (cv[cb + 2] !== wI) {
                    cv[cb + 2] = wI;
                    setProp(node, "width", wI);
                    writes++;
                } else {
                    skips++;
                }
                if (cv[cb + 3] !== hI) {
                    cv[cb + 3] = hI;
                    setProp(node, "height", hI);
                    writes++;
                } else {
                    skips++;
                }
                if (cv[cb] !== vl || cv[cb + 1] !== yI) {
                    cv[cb] = vl;
                    cv[cb + 1] = yI;
                    setProp(node, "translation", [vl, yI]);
                    writes++;
                } else {
                    skips++;
                }
                visibleCount++;
            } else if (sh[si]) {
                setProp(node, "visible", false);
                sh[si] = false;
            }
        }
    };

    // --- Призи: для кожного типу ITEM_SLOTS_PER_TYPE слотів, у слоті ITEM_STRIPS смуг спрайта й одна тінь (uri незмінні) ---
    const ITEM_TYPE_KEYS = Object.keys(ITEM_TYPES);
    const itemTypeIdx = ITEMS.map(it => ITEM_TYPE_KEYS.indexOf(it.type));
    // Два шари смуг предметів: 0..NT-1 малюються ДО ворогів (предмет за ворогом), NT..2NT-1 ПІСЛЯ них (предмет ближче за ворога, що його перекриває):
    // порядок у дереві фіксований, тож глибину між предметами й ворогами вирішує вибір шару (див. drawItems). Тіні спільні для обох шарів і лежать під усім.
    const NT = ITEM_TYPE_KEYS.length;
    const LAYER_KEYS = [...ITEM_TYPE_KEYS, ...ITEM_TYPE_KEYS];
    const SH_SLOTS = ITEM_SLOTS_PER_TYPE * 2;
    const itemStripNodes: (DomNode | undefined)[][][] = LAYER_KEYS.map(() => Array.from({ length: ITEM_SLOTS_PER_TYPE }, () => new Array(ITEM_STRIPS).fill(undefined)));
    const itemShadowNodes: (DomNode | undefined)[][] = ITEM_TYPE_KEYS.map(() => new Array(SH_SLOTS).fill(undefined));
    const itemStripShown: boolean[][][] = LAYER_KEYS.map(() => Array.from({ length: ITEM_SLOTS_PER_TYPE }, () => new Array(ITEM_STRIPS).fill(false)));
    const itemShadowShown: boolean[][] = ITEM_TYPE_KEYS.map(() => new Array(SH_SLOTS).fill(false));
    const itemStripVals: Int32Array[][] = LAYER_KEYS.map(() => Array.from({ length: ITEM_SLOTS_PER_TYPE }, () => new Int32Array(ITEM_STRIPS * 4).fill(NO_VAL)));
    const itemShadowVals: Int32Array[][] = ITEM_TYPE_KEYS.map(() => Array.from({ length: SH_SLOTS }, () => new Int32Array(4).fill(NO_VAL)));
    const itemUsed: number[] = LAYER_KEYS.map(() => 0);
    const itemUsedPrev: number[] = LAYER_KEYS.map(() => 0);
    const itemShadowUsed: number[] = ITEM_TYPE_KEYS.map(() => 0);
    const itemShadowUsedPrev: number[] = ITEM_TYPE_KEYS.map(() => 0);
    // вороги у видимості цього кадру (для вибору шару предмета): глибина, екранний центр, півширина
    const eZ = new Float64Array(ENEMIES.length);
    const eSx = new Float64Array(ENEMIES.length);
    const eHw = new Float64Array(ENEMIES.length);
    let clipLo = 0;
    let clipHi = 0;
    /** Найбільший перетин [l, r] із видимими підінтервалами спрайта sr (до краю екрана не обрізаємо). */
    const clipToSprite = (sr: number, l: number, r: number): boolean => {
        let best = 0.99;
        clipLo = 0;
        clipHi = 0;
        const base = sr * MAX_IV;
        for (let q = 0; q < spanRes.spriteIvCount[sr]; q++) {
            const ivs = spanRes.spriteIvS[base + q];
            const ive = spanRes.spriteIvE[base + q];
            const lo = ivs <= 0.5 ? l : Math.max(Math.round(ivs), l);
            const hi = ive >= SCREEN_WIDTH - 0.5 ? r : Math.min(Math.round(ive), r);
            if (hi - lo > best) {
                best = hi - lo;
                clipLo = lo;
                clipHi = hi;
            }
        }
        return clipHi > clipLo;
    };
    const putItem = (node: DomNode, vals: Int32Array, base: number, x: number, y: number, w: number, h: number): void => {
        if (vals[base + 2] !== w) {
            vals[base + 2] = w;
            setProp(node, "width", w);
            eSets += inEnemyDraw ? 1 : 0;
        }
        if (vals[base + 3] !== h) {
            vals[base + 3] = h;
            setProp(node, "height", h);
            eSets += inEnemyDraw ? 1 : 0;
        }
        if (vals[base] !== x || vals[base + 1] !== y) {
            vals[base] = x;
            vals[base + 1] = y;
            setProp(node, "translation", [x, y]);
            eSets += inEnemyDraw ? 1 : 0;
        }
    };
    const drawItems = (nowMs: number, cyv: number, syv: number, camX: number, camZ: number): void => {
        itemUsed.fill(0);
        itemShadowUsed.fill(0);
        let animated = false;
        // ворогів у видимості збираємо заздалегідь: предмет, що ближче за ворога, який його перекриває, іде в шар ПІСЛЯ ворогів
        let ne = 0;
        for (let r = 0; r < spanRes.spriteCount; r++) {
            const id = spanRes.spriteIds[r];
            if (id < ITEMS.length) {
                continue;
            }
            const a = id - ITEMS.length;
            const ex = actorX[a] - camX;
            const ez = actorZ[a] - camZ;
            const zz = ex * syv + ez * cyv;
            if (zz > NEAR_PLANE) {
                eZ[ne] = zz;
                eSx[ne] = CX + ((ex * cyv - ez * syv) / zz) * FOV;
                eHw[ne] = (actorHalf[a] / zz) * FOV;
                ne++;
            }
        }
        for (let r = spanRes.spriteCount - 1; r >= 0; r--) {
            // від дальнього до ближнього: слоти заповнюються в цьому порядку, ближчі малюються пізніше
            const it = spanRes.spriteIds[r];
            if (it >= ITEMS.length) {
                continue; // ворог, його малює drawEnemies
            }
            const t0 = itemTypeIdx[it];
            if (t0 < 0) {
                continue;
            }
            const ty = ITEM_TYPES[ITEMS[it].type];
            const dx = ITEMS[it].x - camX;
            const dz = ITEMS[it].z - camZ;
            const zs = dx * syv + dz * cyv;
            if (zs <= NEAR_PLANE || zs > ITEM_MAX_DIST) {
                continue;
            }
            const sxc = CX + ((dx * cyv - dz * syv) / zs) * FOV;
            const wPx = (FOV * ty.width) / zs;
            // шар: предмет ПІСЛЯ ворогів, якщо його перекриває (по x) ворог, що далі за нього, і немає перекриваючого ворога ближче за нього
            let front = false;
            let hasNear = false;
            for (let e = 0; e < ne; e++) {
                if (Math.abs(sxc - eSx[e]) < wPx / 2 + eHw[e]) {
                    if (eZ[e] > zs) {
                        front = true;
                    } else {
                        hasNear = true;
                    }
                }
            }
            const t = t0 + (front && !hasNear ? NT : 0); // індекс шару
            const slot = itemUsed[t];
            const ss = itemShadowUsed[t0];
            if (slot >= ITEM_SLOTS_PER_TYPE || ss >= SH_SLOTS) {
                continue;
            }
            itemUsed[t]++;
            itemShadowUsed[t0]++;
            const hPx = (FOV * ty.height) / zs;
            const bob = ty.bobAmp > 0 ? ty.bobAmp * Math.sin((2 * Math.PI * nowMs) / 1000 / ty.bobPeriodS + it * 1.7) : 0;
            if (ty.bobAmp > 0) {
                animated = true;
            }
            const yFloor = CY + (FOV * (CAM_H - camDrop)) / zs;
            const yContact = yFloor - ((ty.lift + bob) * FOV) / zs;
            const top = Math.round(yContact + (1 - ITEM_BASE_ROW) * hPx - hPx);
            const hI = Math.round(hPx);
            // тінь: плоский еліпс на підлозі під предметом (спільні слоти типу для обох шарів)
            const sNode = itemShadowNodes[t0][ss];
            if (sNode !== undefined) {
                const wS = wPx * ITEM_SHADOW.widthFactor;
                const d = ITEM_SHADOW.depthFactor * ty.width;
                const yN = CY + (FOV * (CAM_H - camDrop)) / Math.max(NEAR_PLANE + 0.01, zs - d / 2);
                const yF = CY + (FOV * (CAM_H - camDrop)) / (zs + d / 2);
                const sl = Math.round(sxc - wS / 2);
                const srr = Math.round(sxc + wS / 2);
                if (srr > 0 && sl < SCREEN_WIDTH && clipToSprite(r, sl, srr)) {
                    if (!itemShadowShown[t0][ss]) {
                        setProp(sNode, "visible", true);
                        itemShadowShown[t0][ss] = true;
                    }
                    putItem(sNode, itemShadowVals[t0][ss], 0, clipLo, Math.round(yF), clipHi - clipLo, Math.max(2, Math.round(yN - yF)));
                } else if (itemShadowShown[t0][ss]) {
                    setProp(sNode, "visible", false);
                    itemShadowShown[t0][ss] = false;
                }
            }
            // спрайт: ITEM_STRIPS смуг, кожна обрізається по видимих інтервалах
            const left0 = sxc - wPx / 2;
            for (let k = 0; k < ITEM_STRIPS; k++) {
                const node = itemStripNodes[t][slot][k];
                if (node === undefined) {
                    continue;
                }
                const l = Math.round(left0 + (k * wPx) / ITEM_STRIPS);
                const rr = Math.round(left0 + ((k + 1) * wPx) / ITEM_STRIPS);
                if (rr > l && rr > 0 && l < SCREEN_WIDTH && clipToSprite(r, l, rr)) {
                    if (!itemStripShown[t][slot][k]) {
                        setProp(node, "visible", true);
                        itemStripShown[t][slot][k] = true;
                    }
                    putItem(node, itemStripVals[t][slot], k * 4, clipLo, top, clipHi - clipLo, hI);
                    visibleCount++;
                } else if (itemStripShown[t][slot][k]) {
                    setProp(node, "visible", false);
                    itemStripShown[t][slot][k] = false;
                }
            }
        }
        // слоти, які були в попередньому кадрі, а тепер вільні, ховаємо
        for (let t = 0; t < LAYER_KEYS.length; t++) {
            for (let slot = itemUsed[t]; slot < itemUsedPrev[t]; slot++) {
                for (let k = 0; k < ITEM_STRIPS; k++) {
                    const node = itemStripNodes[t][slot][k];
                    if (node !== undefined && itemStripShown[t][slot][k]) {
                        setProp(node, "visible", false);
                        itemStripShown[t][slot][k] = false;
                    }
                }
            }
            itemUsedPrev[t] = itemUsed[t];
        }
        for (let t = 0; t < ITEM_TYPE_KEYS.length; t++) {
            for (let slot = itemShadowUsed[t]; slot < itemShadowUsedPrev[t]; slot++) {
                const sNode = itemShadowNodes[t][slot];
                if (sNode !== undefined && itemShadowShown[t][slot]) {
                    setProp(sNode, "visible", false);
                    itemShadowShown[t][slot] = false;
                }
            }
            itemShadowUsedPrev[t] = itemShadowUsed[t];
        }
        if (animated) {
            dirty = true; // погойдування: кадр перемальовується й коли камера стоїть
        }
    };

    // --- Вороги: ENEMY_SLOT_COUNT слотів на тип; у слоті по ENEMY_STRIPS смуг на кожен із кадрів (ENEMY_FRAMES), показується один кадр ---
    const ENEMY_TYPE_KEYS = Object.keys(ENEMY_TYPES);
    const enemyTypeIdx = ENEMIES.map(en => ENEMY_TYPE_KEYS.indexOf(en.type));
    const NF = ENEMY_FRAMES.length;
    const enemyNodes: (DomNode | undefined)[][][][] = ENEMY_TYPE_KEYS.map(() => Array.from({ length: ENEMY_SLOT_COUNT }, () => Array.from({ length: NF }, () => new Array(ENEMY_STRIPS).fill(undefined))));
    const enemyShown: boolean[][][][] = ENEMY_TYPE_KEYS.map(() => Array.from({ length: ENEMY_SLOT_COUNT }, () => Array.from({ length: NF }, () => new Array(ENEMY_STRIPS).fill(false))));
    const enemyVals: Int32Array[][][] = ENEMY_TYPE_KEYS.map(() => Array.from({ length: ENEMY_SLOT_COUNT }, () => Array.from({ length: NF }, () => new Int32Array(ENEMY_STRIPS * 4).fill(NO_VAL))));
    const enemyShadowNodes: (DomNode | undefined)[][] = ENEMY_TYPE_KEYS.map(() => new Array(ENEMY_SLOT_COUNT).fill(undefined));
    const enemyShadowShown: boolean[][] = ENEMY_TYPE_KEYS.map(() => new Array(ENEMY_SLOT_COUNT).fill(false));
    const enemyShadowVals: Int32Array[][] = ENEMY_TYPE_KEYS.map(() => Array.from({ length: ENEMY_SLOT_COUNT }, () => new Int32Array(4).fill(NO_VAL)));
    const enemyFrameShown: number[][] = ENEMY_TYPE_KEYS.map(() => new Array(ENEMY_SLOT_COUNT).fill(-1)); // який кадр слота зараз показаний
    const enemyOpa: Float64Array[][][] = ENEMY_TYPE_KEYS.map(() => Array.from({ length: ENEMY_SLOT_COUNT }, () => Array.from({ length: NF }, () => new Float64Array(ENEMY_STRIPS).fill(1)))); // кеш прозорості смуг
    const enemyShadowOpa: number[][] = ENEMY_TYPE_KEYS.map(() => new Array(ENEMY_SLOT_COUNT).fill(1));
    const enemyUsed: number[] = ENEMY_TYPE_KEYS.map(() => 0);
    const enemyUsedPrev: number[] = ENEMY_TYPE_KEYS.map(() => 0);
    // Демонстраційний цикл (етап 1): послідовність кадрів і тривалість, с; для кожного ворога зі зсувом у часі
    const fi = (n: (typeof ENEMY_FRAMES)[number]): number => enemyFrameIndex(n);
    const DEMO: [number, number][] = [
        [fi("idle"), 1.0],
        ...ENEMY_WALK_FRAMES.map((f): [number, number] => [f, 0.09]),
        ...ENEMY_WALK_FRAMES.map((f): [number, number] => [f, 0.09]),
        ...(["shoot1", "shoot2", "shoot3", "shoot4"] as const).map((n): [number, number] => [fi(n), n === "shoot3" ? 0.12 : 0.15]),
        [fi("idle"), 0.6],
        [fi(ENEMY_PAIN_FRAME), 0.35],
        ...ENEMY_DEATH_FRAMES.map((n): [number, number] => [fi(n), ENEMY_DEATH_FRAME_S]),
        [fi("corpse"), 2.0]
    ];
    const DEMO_TOTAL = DEMO.reduce((a, d) => a + d[1], 0);
    const demoFrame = (nowMs: number, a: number): number => {
        let t = ((nowMs / 1000 + a * 1.7) % DEMO_TOTAL + DEMO_TOTAL) % DEMO_TOTAL;
        for (const [f, dur] of DEMO) {
            if (t < dur) {
                return f;
            }
            t -= dur;
        }
        return 0;
    };
    const STAND_IDX = enemyFrameIndex(ENEMY_STAND_FRAME);
    const SHOOT_SEQ = ENEMY_SHOOT_TIMELINE.map(x => ({ idx: enemyFrameIndex(x.frame), dur: x.dur }));
    /** Кадр ворога: у ручному режимі за станом ШІ, в автотурі демонстраційний цикл (для порівнянних замірів). */
    const enemyFrameOf = (nowMs: number, a: number): number => {
        if (auto) {
            return demoFrame(nowMs, a);
        }
        const es = enemyState[a];
        if (es.mode === "dead") {
            return enemyFrameIndex(ENEMY_DEATH_FRAMES[Math.min(ENEMY_DEATH_FRAMES.length - 1, Math.floor(es.t / ENEMY_DEATH_FRAME_S))]);
        }
        if (es.mode === "pain") {
            return enemyFrameIndex(ENEMY_PAIN_FRAME);
        }
        if (es.mode === "attack") {
            let tt = es.t;
            for (const sq of SHOOT_SEQ) {
                if (tt < sq.dur) {
                    return sq.idx;
                }
                tt -= sq.dur;
            }
            return STAND_IDX;
        }
        if (es.mode === "chase" && es.moving) {
            return ENEMY_WALK_FRAMES[Math.floor(es.walkT / ENEMY_WALK_FRAME_S) % ENEMY_WALK_FRAMES.length];
        }
        return STAND_IDX;
    };
    const hideEnemyFrame = (t: number, slot: number, f: number): void => {
        for (let k = 0; k < ENEMY_STRIPS; k++) {
            const nd = enemyNodes[t][slot][f][k];
            if (nd !== undefined && enemyShown[t][slot][f][k]) {
                setProp(nd, "visible", false);
                enemyShown[t][slot][f][k] = false;
            }
        }
    };
    const enemyPick = ENEMY_TYPE_KEYS.map(() => 0);
    const spriteKeep = new Uint8Array(1024);
    const drawEnemies = (nowMs: number, cyv: number, syv: number, camX: number, camZ: number): void => {
        enemyUsed.fill(0);
        enemyPick.fill(0);
        enemyDrawn.fill(0);
        eCalls++;
        inEnemyDraw = true;
        // слоти дістаються НАЙБЛИЖЧИМ ворогам (spans дає від ближнього до дальнього); далі малюємо від дальнього до ближнього, щоб порядок накладання лишився
        const n = Math.min(spanRes.spriteCount, spriteKeep.length);
        for (let r = 0; r < n; r++) {
            spriteKeep[r] = 0;
            const id = spanRes.spriteIds[r];
            if (id < ITEMS.length) {
                continue;
            }
            const a = id - ITEMS.length;
            const t = enemyTypeIdx[a];
            if (t < 0 || enemyPick[t] >= ENEMY_SLOT_COUNT) {
                continue;
            }
            const zs0 = (actorX[a] - camX) * syv + (actorZ[a] - camZ) * cyv;
            if (zs0 <= NEAR_PLANE || zs0 > ENEMY_MAX_DIST) {
                continue;
            }
            spriteKeep[r] = 1;
            enemyPick[t]++;
        }
        for (let r = n - 1; r >= 0; r--) {
            if (spriteKeep[r] === 0) {
                continue;
            }
            const id = spanRes.spriteIds[r];
            const a = id - ITEMS.length;
            const t = enemyTypeIdx[a];
            const ty = ENEMY_TYPES[ENEMIES[a].type];
            const dx = actorX[a] - camX;
            const dz = actorZ[a] - camZ;
            const zs = dx * syv + dz * cyv;
            const slot = enemyUsed[t]++;
            enemyDrawn[a] = 1;
            const frame = enemyFrameOf(nowMs, a);
            const sxc = CX + ((dx * cyv - dz * syv) / zs) * FOV;
            const finfo = ENEMY_FRAME_INFO[frame];
            const wPx = (FOV * ty.width * (finfo.canvasW / 128)) / zs; // масштаб однаковий для всіх кадрів: 128 px полотна = ty.width
            const hPx = (FOV * ty.height * (finfo.canvasH / 256)) / zs;
            const bobW = 0; // у кадрах ходьби власне погойдування намальоване
            const yFloor = CY + (FOV * (CAM_H - camDrop)) / Math.max(NEAR_PLANE + 0.01, zs - Math.min(finfo.nearOffset, zs * 0.5)) - (bobW * FOV) / zs;
            const decal = finfo.decal;
            // лежачий труп: декаль на підлозі з перспективою (ширина 1/z, глибина 1/z²), стоячі кадри: білборд
            const dRect = decal ? floorDecalRect(zs, sxc, ENEMY_DECAL.width, ENEMY_DECAL.depth, CAM_H - camDrop, FOV, CY, NEAR_PLANE) : undefined;
            const wDraw = dRect !== undefined ? dRect.width : wPx;
            // декаль: не тоншою за minTilt від природної висоти, ближній край (низ) лишається на місці
            const dH = dRect !== undefined ? Math.max(dRect.height, dRect.width * (finfo.canvasH / finfo.canvasW) * ENEMY_DECAL.minTilt) : 0;
            const top = dRect !== undefined ? Math.round(dRect.top + dRect.height - dH) : Math.round(yFloor - ENEMY_BASE_ROW * hPx);
            const hI = dRect !== undefined ? Math.round(dH) : Math.round(hPx);
            // тінь на підлозі під ногами (для декалі не потрібна)
            const sNode = decal ? undefined : enemyShadowNodes[t][slot];
            if (decal && enemyShadowShown[t][slot] && enemyShadowNodes[t][slot] !== undefined) {
                setProp(enemyShadowNodes[t][slot] as DomNode, "visible", false);
                enemyShadowShown[t][slot] = false;
            }
            if (sNode !== undefined) {
                const wS = wPx * 0.8;
                const d = 0.6;
                const yN = CY + (FOV * (CAM_H - camDrop)) / Math.max(NEAR_PLANE + 0.01, zs - d / 2);
                const yF = CY + (FOV * (CAM_H - camDrop)) / (zs + d / 2);
                const sl = Math.round(sxc - wS / 2);
                const srr = Math.round(sxc + wS / 2);
                if (srr > 0 && sl < SCREEN_WIDTH && clipToSprite(r, sl, srr)) {
                    if (!enemyShadowShown[t][slot]) {
                        setProp(sNode, "visible", true);
                        enemyShadowShown[t][slot] = true;
                    }
                    putItem(sNode, enemyShadowVals[t][slot], 0, clipLo, Math.round(yF), clipHi - clipLo, Math.max(2, Math.round(yN - yF)));
                    if (enemyShadowOpa[t][slot] !== corpseAlpha[a]) {
                        setProp(sNode, "opacity", corpseAlpha[a]);
                        enemyShadowOpa[t][slot] = corpseAlpha[a];
                    }
                } else if (enemyShadowShown[t][slot]) {
                    setProp(sNode, "visible", false);
                    enemyShadowShown[t][slot] = false;
                }
            }
            // кадр змінився: ховаємо смуги попереднього
            const prevF = enemyFrameShown[t][slot];
            if (prevF !== frame) {
                if (prevF >= 0) {
                    hideEnemyFrame(t, slot, prevF);
                }
                enemyFrameShown[t][slot] = frame;
            }
            const left0 = sxc - wDraw / 2;
            for (let k = 0; k < ENEMY_STRIPS; k++) {
                const node = enemyNodes[t][slot][frame][k];
                if (node === undefined) {
                    continue;
                }
                const l = Math.round(left0 + (k * wDraw) / ENEMY_STRIPS);
                const rr = Math.round(left0 + ((k + 1) * wDraw) / ENEMY_STRIPS);
                if (rr > l && rr > 0 && l < SCREEN_WIDTH && clipToSprite(r, l, rr)) {
                    if (!enemyShown[t][slot][frame][k]) {
                        setProp(node, "visible", true);
                        enemyShown[t][slot][frame][k] = true;
                    }
                    putItem(node, enemyVals[t][slot][frame], k * 4, clipLo, top, clipHi - clipLo, hI);
                    if (enemyOpa[t][slot][frame][k] !== corpseAlpha[a]) {
                        setProp(node, "opacity", corpseAlpha[a]);
                        enemyOpa[t][slot][frame][k] = corpseAlpha[a];
                    }
                    visibleCount++;
                } else if (enemyShown[t][slot][frame][k]) {
                    setProp(node, "visible", false);
                    enemyShown[t][slot][frame][k] = false;
                }
            }
        }
        for (let t = 0; t < ENEMY_TYPE_KEYS.length; t++) {
            for (let slot = enemyUsed[t]; slot < enemyUsedPrev[t]; slot++) {
                const f = enemyFrameShown[t][slot];
                if (f >= 0) {
                    hideEnemyFrame(t, slot, f);
                }
                enemyFrameShown[t][slot] = -1;
                const sNode = enemyShadowNodes[t][slot];
                if (sNode !== undefined && enemyShadowShown[t][slot]) {
                    setProp(sNode, "visible", false);
                    enemyShadowShown[t][slot] = false;
                }
            }
            enemyUsedPrev[t] = enemyUsed[t];
        }
        inEnemyDraw = false;
        if (spanRes.spriteCount > ITEMS.length) {
            dirty = true; // вороги анімуються: кадр перемальовується й коли камера стоїть
        }
    };

    // Вимір стрибка кадру (для відкриття дверей): найдовша робота кадру й найбільший проміжок між кадрами за секунду;
    // після відкриття дверей перші кадри логуються окремо
    let maxWork = 0;
    let maxGap = 0;
    let prevStart = 0;
    let traceFrames = 0;
    const frame = (): void => {
        if (!running || !ready()) {
            return;
        }
        const now = Date.now();
        const gapMs = prevStart === 0 ? 0 : now - prevStart;
        prevStart = now;
        const t = (now - t0) / 1000;

        const dt = gamePaused() ? 0 : Math.min(0.1, (now - lastFrame) / 1000);
        lastFrame = now;
        if (!gameStarted()) {
            // прогрес екрана завантаження: art = готові ресурси / усі (readyFraction уже вважається повним), settings, scene
            const waited = (now - t0) / 1000;
            const ratio = loadedN / Math.max(1, totalLoadCount());
            const artDone = ratio >= LOADING.readyFraction || waited > LOADING.maxWaitS;
            props.loading.report({ art: artDone ? 1 : Math.min(1, ratio / LOADING.readyFraction), settings: settingsLoaded ? 1 : 0, scene: ready() ? 1 : 0 });
            if (!loadReady() && artDone && settingsLoaded && ready()) {
                setLoadReady(true);
                console.log(`[v2] loading done loaded=${loadedN}/${totalLoadCount()} waited=${waited.toFixed(1)}s`);
                if (LOADING.waitForKey) {
                    props.loading.setPrompt(LOADING.readyText);
                } else {
                    startGame();
                }
            }
        }
        updateDoors(dt);
        updateWeapon(dt);
        // Смерть гравця: камера плавно опускається до підлоги (DEATH_CAM), ручне керування заблоковане
        if (playerDead) {
            deathT += dt;
            const k = Math.min(1, deathT / DEATH_CAM.seconds);
            camDrop = CAM_H * DEATH_CAM.dropFraction * (k * k * (3 - 2 * k));
            dirty = true;
        } else if (camDrop !== 0) {
            camDrop = 0;
            dirty = true;
        }

        let camX: number;
        let camZ: number;
        let yaw: number;
        if (auto && tour !== undefined) {
            // Тур по карті: поза залежить лише від часу від початку туру (детерміновано, не від частоти кадрів)
            const secs = (now - tourT0) / 1000;
            const sPath = secs * TOUR_SPEED_CELLS_PER_S;
            const p = tour.poseAt(sPath);
            camX = p.x;
            camZ = p.z;
            yaw = p.yaw + (TOUR_LOOK_AMP_DEG * DEG) * Math.sin((2 * Math.PI * secs) / TOUR_LOOK_PERIOD_S);
            const lap = Math.floor(sPath / tour.total);
            if (lap !== tourLap) {
                if (lapFps.length > 0) {
                    const avg = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
                    console.log(`[v2] tourLap=${tourLap} secs=${lapFps.length} fpsAvg=${avg(lapFps).toFixed(1)} fpsMin=${Math.min(...lapFps)} fpsMax=${Math.max(...lapFps)} nodesAvg=${avg(lapNodes).toFixed(0)} nodesMax=${Math.max(...lapNodes)} castAvg=${avg(lapCast).toFixed(0)}`);
                }
                lapFps.length = 0;
                lapNodes.length = 0;
                lapCast.length = 0;
                tourLap = lap;
            }
        } else if (auto) {
            // Камера їде сама (старий режим для коридору): вперед-назад, хитається по X, поворот yaw
            const zMid = (CORRIDOR_CAM_Z_MAX + CORRIDOR_CAM_Z_MIN) / 2;
            const zAmp = (CORRIDOR_CAM_Z_MAX - CORRIDOR_CAM_Z_MIN) / 2;
            camZ = zMid + zAmp * Math.sin((2 * Math.PI * t) / CORRIDOR_CAM_Z_PERIOD_S - Math.PI / 2);
            camX = CORRIDOR_CAM_X_AMP * Math.sin((2 * Math.PI * t) / 7);
            yaw = CORRIDOR_CAM_YAW_AMP_DEG * DEG * Math.sin((2 * Math.PI * t) / 9);
        } else {
            // Ручне керування: поворот і рух уздовж погляду, колізії зі стінами (по осях окремо, тому ковзання вздовж стіни)
            const ctl = !playerDead;
            const turnIn = (hold.turnRight && ctl ? 1 : 0) - (hold.turnLeft && ctl ? 1 : 0);
            if (turnIn !== 0 && AUTO_AIM.enabled && AUTO_AIM.weight > 0) {
                refreshAimTargets();
            }
            // поворот з автоприцілюванням: приціл м'яко підводиться до ворога біля центру екрана (лише під час повороту)
            pYaw += aimAssistTurn(aimTargets, pX, pZ, pYaw, turnIn, PLAYER.turnDegPerS * DEG, dt, AUTO_AIM, i => lineOfSight(LEVEL, MAP.origin, pX, pZ, actorX[i], actorZ[i], isDoorOpenAt));
            const mv = ctl ? (hold.moveForward ? 1 : 0) - (hold.moveBack ? 1 : 0) : 0;
            if (mv !== 0) {
                const step = mv * PLAYER.moveSpeedCellsPerS * CORRIDOR_SCALE * dt;
                // живі вороги це кола-перешкоди (радіус тіла); мертві не блокують
                blockers.length = 0;
                for (let a = 0; a < ENEMIES.length; a++) {
                    if (actorActive[a] === 1 && enemyState[a].mode !== "dead") {
                        blockers.push({ x: actorX[a], z: actorZ[a], r: ENEMY_TYPES[ENEMIES[a].type]?.bodyRadius ?? 0.75 });
                    }
                }
                const moved = moveWithCollision(LEVEL, MAP.origin, { x: pX, z: pZ }, { x: pX + Math.sin(pYaw) * step, z: pZ + Math.cos(pYaw) * step }, { radius, isDoorOpen: isDoorOpenAt, circles: blockers });
                pX = moved.x;
                pZ = moved.z;
            }
            camX = pX;
            camZ = pZ;
            yaw = pYaw;
        }
        curX = camX;
        curZ = camZ;
        curYaw = yaw;
        if (!auto && !playerDead) {
            autoPickUp();
            if (AUTO_DOORS.enabled) {
                updateAutoDoors(dt);
            }
            const ctx = { level: LEVEL, origin: MAP.origin, playerX: camX, playerZ: camZ, playerBlockR: 0, isDoorOpen: isDoorOpenAt, rand: Math.random, onPlayerHit, allies: allyBuf, onAllyHit: hurtAlly, openDoor: (col: number, row: number): void => {
                const di = DOOR_CELLS.findIndex(d => d.col === col && d.row === row);
                if (di >= 0 && !doorCellOpen[di]) {
                    doorCellOpen[di] = true;
                    playSfx("door", MAP.origin.x + col + 0.5, MAP.origin.z + (LEVEL.rows - 1 - row) + 0.5);
                    dirty = true;
                }
            } };
            for (let a = 0; a < ENEMIES.length; a++) {
                const es = enemyState[a];
                // інші живі ворогі: лінія вогню, колізії, розхід на фланги
                let nAllies = 0;
                for (let b = 0; b < ENEMIES.length; b++) {
                    if (b !== a && actorActive[b] === 1 && enemyState[b].mode !== "dead") {
                        const r = allyPool[nAllies] ?? (allyPool[nAllies] = { id: 0, x: 0, z: 0 });
                        allyBuf[nAllies++] = r;
                        r.id = b;
                        r.x = actorX[b];
                        r.z = actorZ[b];
                    }
                }
                allyBuf.length = nAllies;
                if (es.mode === "dead" && actorActive[a] === 1) {
                    if (fadeAt[a] < 0 && es.t >= ENEMY_CORPSE.minS && (ENEMY_CORPSE.mode === "leaveSpace" ? spaceAt(SPACES, camX, camZ) !== deathSpace[a] : ENEMY_CORPSE.mode === "timer" ? es.t > ENEMY_CORPSE.afterS : false)) {
                        fadeAt[a] = es.t; // умова зникнення виконана: починаємо розчиняти
                    }
                    if (fadeAt[a] >= 0) {
                        const k = ENEMY_CORPSE.fadeS > 0 ? (es.t - fadeAt[a]) / ENEMY_CORPSE.fadeS : 1;
                        if (k >= 1) {
                            actorActive[a] = 0; // розчинилось: тіло зникає зі сцени
                        } else {
                            corpseAlpha[a] = Math.round((1 - k) * 20) / 20;
                        }
                        dirty = true;
                    }
                }
                if (es.mode === "dead" && es.t > ENEMY_DEATH_FRAMES.length * ENEMY_DEATH_FRAME_S + 0.5) {
                    es.t += dt; // час після смерті йде далі (для зникнення тіла); крок ШІ мертвому не потрібен
                    continue; // лежить, анімація закінчилась
                }
                const ox = es.x;
                const oz = es.z;
                const wasAlerted = es.alerted;
                // ворог теж не заходить у гравця: відстань між центрами не менша за bodyRadius + радіус гравця (кола, симетрично до руху гравця)
                ctx.playerBlockR = (ENEMY_TYPES[ENEMIES[a].type]?.bodyRadius ?? 0.75) + radius - ENEMY_AI.radius;
                stepEnemy(es, ctx, ENEMY_AI, dt);
                if (!wasAlerted && es.alerted) {
                    playSfx("enemyNotice", es.x, es.z);
                }
                if (shotSoundDue(es, ENEMY_AI)) {
                    playSfx("enemyShot", es.x, es.z);
                }
                if (es.x !== ox || es.z !== oz) {
                    actorX[a] = es.x;
                    actorZ[a] = es.z;
                    const sp = spaceAt(SPACES, es.x, es.z);
                    if (sp >= 0) {
                        setActorSpace(SPACES, a, sp);
                    }
                }
                if (es.alerted || es.mode === "dead") {
                    dirty = true; // ворог рухається або анімується: перемальовуємо кожен кадр
                }
            }
            if (ENEMY_LOOT.enabled) {
                lootCorpses(camX, camZ);
            }
            if (ENEMY_SPAWN.enabled && ENEMY_SPAWN.mode === "trickle") {
                spawnNext -= dt;
                spawnAcc += dt;
                if (spawnAcc >= ENEMY_SPAWN.tickS) {
                    spawnAcc = 0;
                    if (spawnNext <= 0) {
                        trySpawn(camX, camZ);
                    }
                }
            }
        }
        const cy = Math.cos(yaw);
        const sy = Math.sin(yaw);

        // Камера стоїть (ручний режим, клавіші не натиснуті): геометрія не змінилась, вузли не оновлюємо
        const idle = !auto && !dirty && camX === drawnX && camZ === drawnZ && yaw === drawnYaw;
        const tA = Date.now();
        if (!idle) {
        drawnX = camX;
        drawnZ = camZ;
        drawnYaw = yaw;
        dirty = false;
        visibleCount = 0;
        cellsPerLevel.fill(0);
        for (const row of usedNow) {
            row.fill(0);
        }
        overflow = 0;
        const tC = Date.now();
        const spanOpts = { cx: CX, fov: FOV, width: SCREEN_WIDTH, near: NEAR_PLANE, maxDist: VIS_MAX_DIST, minPx: 1, hidden: doorOpen, itemHalf, itemActive, actorX, actorZ, actorHalf, actorActive };
        const camSpace = spaceAt(SPACES, camX, camZ);
        for (let a = 0; a < ENEMIES.length; a++) {
            const fi = ENEMY_FRAME_INFO[enemyFrameOf(now, a)];
            actorHalf[a] = (fi.decal ? ENEMY_DECAL.width : (ENEMY_TYPES[ENEMIES[a].type]?.width ?? 0.8) * (fi.canvasW / 128)) / 2;
        }
        // тон підлоги й стелі за зоною камери (змінюється лише при переході в іншу зону)
        // Тон за зоною камери, але від моменту відкриття дверей і до їх закриття чи переходу камери в простір за ними: за зоною простору за дверима.
        if (tintDoor >= 0 && (!doorCellOpen[tintDoor] || auto || camSpace === tintSpace || (camSpace !== tintFrom && camSpace !== doorOwn[tintDoor]))) {
            tintDoor = -1;
        }
        const zoneNow = tintDoor >= 0 ? ZONE_OF_SPACE.get(tintSpace) : camSpace >= 0 ? ZONE_OF_SPACE.get(camSpace) : undefined;
        if (zoneNow !== envZone || envApplied === "") {
            envZone = zoneNow;
            const tint = resolveTint(zoneNow, ENV.flashlight.on);
            envApplied = `${tint.floor}/${tint.ceiling}`;
            if (floorNode !== undefined) {
                setProp(floorNode, "blendColor", tint.floor);
            }
            if (ceilingNode !== undefined && ENV.ceilingEnabled) {
                setProp(ceilingNode, "blendColor", tint.ceiling);
            }
        }
        if (camSpace >= 0) {
            spanVisibleSpaces(GEOM, SPACES, camSpace, camX, camZ, yaw, spanOpts, spanRes);
        } else {
            spanVisible(GEOM, camX, camZ, yaw, spanOpts, spanRes); // камера поза прохідною коміркою: повний перебір
        }
        tCast += Date.now() - tC;
        // грані, що були видимі, а тепер ні: скинути рівень (гістерезис діє лише для постійно видимих)
        seen.fill(0);
        for (let i = 0; i < spanRes.count; i++) {
            seen[spanRes.faces[i]] = 1;
        }
        for (let i = 0; i < prevCount; i++) {
            if (seen[prevFaces[i]] === 0) {
                cur[prevFaces[i]] = -1;
            }
        }
        // від дальньої грані до ближньої (spans повертає від ближньої): слоти пулу заповнюються в цьому порядку
        for (let fi = spanRes.count - 1; fi >= 0; fi--) {
            const ci = spanRes.faces[fi];
            prevFaces[fi] = ci;
            prevFaces[spanRes.count - 1 - fi] = ci;
            {
                const w = WALLS[FACE_WALL[ci]];
                const c = FACE_POS[ci];
                const dax = w.ax - camX;
                const daz = w.az - camZ;
                const dbx = w.bx - camX;
                const dbz = w.bz - camZ;
                const Ax = dax * cy - daz * sy;
                const Az = dax * sy + daz * cy;
                const Bx = dbx * cy - dbz * sy;
                const Bz = dbx * sy + dbz * cy;
                const facing = (Bx - Ax) * Az - (Bz - Az) * Ax > 0; // видима сторона звернена до камери
                const N = w.cells;
                if (!facing || doorOpen(ci)) {
                    hideCell(ci);
                    continue;
                }
                const t0c = c / N;
                const t1c = (c + 1) / N;
                const x0 = Ax + (Bx - Ax) * t0c;
                const z0 = Az + (Bz - Az) * t0c;
                const x1 = Ax + (Bx - Ax) * t1c;
                const z1 = Az + (Bz - Az) * t1c;
                if (z0 < NEAR_PLANE && z1 < NEAR_PLANE) {
                    hideCell(ci);
                    continue;
                }

                // Вибір рівня: найгрубіший, при якому ступінь <= ліміту. Якщо кінець за near plane, найтонший.
                let desired = 0;
                if (z0 > NEAR_PLANE && z1 > NEAR_PLANE) {
                    const dh = Math.abs((FOV * ROOM_HEIGHT_WORLD) / z0 - (FOV * ROOM_HEIGHT_WORLD) / z1);
                    desired = 0;
                    for (let L = NL - 1; L >= 0; L--) {
                        if (dh / LEVELS[L].n <= STEP_MAX_PX) {
                            desired = L;
                            break;
                        }
                    }
                    // гістерезис: на грубіший рівень лише коли ступінь помітно менший за ліміт
                    const curL = cur[ci];
                    if (curL >= 0 && desired > curL) {
                        let L = curL;
                        while (L < desired && dh / LEVELS[L + 1].n <= STEP_MAX_PX * STEP_HYST) {
                            L++;
                        }
                        desired = L;
                    }
                }
                // Грань частково закрита ближчою (видима лише частина екранного інтервалу): обрізка смуги стискає її текстуру. Щоб стискалась лише
                // крайня тонка смуга, а не вся комірка (плоска стіна навпроти камери має один рівень n=1), такі грані ріжемо на смуги <= CLIP_STRIP_MAX_PX.
                const full = Math.min(Math.max(spanRes.sx0[fi], spanRes.sx1[fi]), SCREEN_WIDTH) - Math.max(Math.min(spanRes.sx0[fi], spanRes.sx1[fi]), 0);
                if (spanRes.visPx[fi] < full - 2) {
                    const need = Math.ceil(full / CLIP_STRIP_MAX_PX);
                    let fine = 0;
                    for (let L = NL - 1; L >= 0; L--) {
                        if (LEVELS[L].n >= need) {
                            fine = L;
                            break;
                        }
                    }
                    desired = Math.min(desired, fine);
                }
                const slideQ = FACE_DOOR[ci] >= 0 ? doorQ[FACE_DOOR[ci]] : 0;
                if (slideQ > 0) {
                    desired = 0; // двері в русі малюються найтоншим рівнем: смуги зсуваються на ціле число слотів
                }
                cur[ci] = desired;
                cellsPerLevel[desired]++;
                drawCell(ci, desired, fi, x0, z0, x1, z1, slideQ, FACE_SIDE[ci] >= 0 ? 1 : -1);
            }
        }
        prevCount = spanRes.count;
        drawItems(now, cy, sy, camX, camZ);
        drawEnemies(now, cy, sy, camX, camZ);
        }
        if (!idle) {
            for (let ni = 0; ni < NAMES.length; ni++) {
                for (let L = 0; L < NL; L++) {
                    hideSlots(ni, L, usedNow[ni][L], usedPrev[ni][L]);
                    usedPrev[ni][L] = usedNow[ni][L];
                }
            }
            if (overflow > 0) {
                console.log(`[v2] УВАГА: ${overflow} граней не вмістились у пул вузлів`);
            }
        }
        tSet += Date.now() - tA;

        // Другий рядок HUD (4 рази на секунду): точна поза (x, z, yaw у градусах, нормалізований до -180..180), видимі грані, пул, двері
        if (now - hud2At >= 250) {
            hud2At = now;
            let yd = (yaw / DEG) % 360;
            if (yd > 180) {
                yd -= 360;
            } else if (yd <= -180) {
                yd += 360;
            }
            const opened = DOOR_CELLS.filter((_, i) => doorCellOpen[i]).map(d => `${d.col},${d.row}`).join(" ");
            setHud2(`POS ${camX.toFixed(2)} ${camZ.toFixed(2)}  YAW ${yd.toFixed(1)}  DOORS ${opened || "-"}  SPR ${spanRes.spriteCount}/${itemUsed.reduce((x, y) => x + y, 0)}  ENEMY ${enemyState.filter((e, a) => e.mode !== "dead" && actorActive[a] === 1).length} (+${spawnedTotal})  LOOT ${Object.entries(collected).map(([k, v]) => `${k} ${v}`).join(" ") || "-"} (${itemActive.reduce((a, b) => a + b, 0)} left)`);
        }

        drawWeapon(dt);
        framesThisSec++;
        if (now - secStart >= 1000) {
            const lv = cellsPerLevel.join("/");
            setHud(`FPS ${framesThisSec}  NODES ${visibleCount}  LOD ${LEVEL_STRIPS.join("/")}=${lv}  FACES ${spanRes.count}  OVF ${overflow}`);
            {
                // діагностика ворогів: id:режим/t/пауза/ходить/фланг/dist (лише живі й активні)
                const parts: string[] = [];
                for (let e = 0; e < ENEMIES.length; e++) {
                    const q = enemyState[e];
                    if (actorActive[e] === 1 && q.mode !== "dead") {
                        parts.push(`${e}:${q.mode}/t${q.t.toFixed(2)}/cd${q.cooldown.toFixed(2)}/${q.moving ? "mv" : "st"}/${q.flank ? "fl" : "-"}/d${Math.hypot(q.x - camX, q.z - camZ).toFixed(1)}`);
                    }
                }
                console.log(`[v2] enemies ${parts.join(" ")} eCalls=${eCalls} eSets=${eSets} shown=${enemyFrameShown[0].join(",")}`);
                eCalls = 0;
                eSets = 0;
            }
            console.log(`[v2] sfxBusy=${Object.keys(sfxPlaying).length} fps=${framesThisSec} setMs=${tSet} castMs=${tCast} maxWork=${maxWork} maxGap=${maxGap} writes=${writes} skips=${skips} visible=${visibleCount}/${NODES} levels=${lv} camZ=${camZ.toFixed(2)} yaw=${(yaw / DEG).toFixed(1)} camX=${camX.toFixed(2)} mode=${auto ? "auto" : "manual"}`);
            if (auto && tour !== undefined) {
                lapFps.push(framesThisSec);
                lapNodes.push(visibleCount);
                lapCast.push(tCast);
            }
            framesThisSec = 0;
            tSet = 0;
            tCast = 0;
            maxWork = 0;
            maxGap = 0;
            writes = 0;
            skips = 0;
            secStart = now;
        }
        const workMs = Date.now() - now;
        maxWork = Math.max(maxWork, workMs);
        maxGap = Math.max(maxGap, gapMs);
        if (traceFrames > 0) {
            traceFrames--;
            console.log(`[v2] doorTrace work=${workMs}ms gap=${gapMs}ms visibleNodes=${visibleCount} faces=${spanRes.count} idle=${idle}`);
        }
        setTimeout(frame, FRAME_INTERVAL_MS);
    };

    onMount(() => {
        loadSavedSettings();
        setTimeout(frame, FRAME_INTERVAL_MS);
    });
    onCleanup(() => {
        running = false;
    });

    const uiFont = (size: number) => <font uri={STATUS_BAR.font} size={size} />;

    return (
        <group scale={[UI_SCALE, UI_SCALE]}>
            {/* Порядок малювання = порядок у дереві, тож він має наближати «далеке першим, ближче поверх»:
                1) пули дверей першими (площина дверей завжди позаду ближчих стін і стінок ніші);
                2) далі від грубого рівня (далекі грані) до тонкого (ближні), у межах рівня за текстурами;
                3) у межах пулу слоти заповнюються від дальньої грані до ближньої (сортування в кадрі). */}
            {/* Підлога й стеля: статичні площини під стінами (перші в дереві), градієнт × тон простору (ENV, config/environment.ts) */}
            <poster
                ref={(n: DomNode) => {
                    ceilingNode = n;
                }}
                visible={ENV.ceilingEnabled}
                uri={`${THEME_URL}${ENV.ceilingTexture}?v=${ASSET_VERSION}`}
                onLoadStatus={trackLoad}
                translation={[0, 0]}
                width={SCREEN_WIDTH}
                height={CY}
                blendColor={resolveTint(undefined, ENV.flashlight.on).ceiling}
            />
            <poster
                ref={(n: DomNode) => {
                    floorNode = n;
                }}
                uri={`${THEME_URL}${ENV.floorTexture}?v=${ASSET_VERSION}`}
                onLoadStatus={trackLoad}
                translation={[0, CY]}
                width={SCREEN_WIDTH}
                height={SCREEN_HEIGHT - CY}
                blendColor={resolveTint(undefined, ENV.flashlight.on).floor}
            />
            {POOL_ORDER.map(({ ni, L }) => {
                const l = LEVELS[L];
                const cap = capOf(ni, L);
                return (
                    <group>
                        {Array.from({ length: l.n * cap }, (_, i) => (
                            <poster
                                ref={(n: DomNode) => {
                                    nodes[ni][L][i] = n;
                                }}
                                visible={false}
                                width={l.w}
                                height={WALL_TEX_H_PX}
                                uri={levelUri(NAMES[ni], L, Math.floor(i / cap))}
                                onLoadStatus={trackLoad}
                            />
                        ))}
                    </group>
                );
            })}
            {/* Тіні предметів на підлозі (під усім, спільні для обох шарів), далі тіні ворогів */}
            <group>
                {ITEM_TYPE_KEYS.map((_, t) =>
                    Array.from({ length: SH_SLOTS }, (_s, slot) => (
                        <poster
                            ref={(n: DomNode) => {
                                itemShadowNodes[t][slot] = n;
                            }}
                            visible={false}
                            width={64}
                            height={32}
                            uri={`${THEME_URL}${ITEM_SHADOW.texture}?v=${ASSET_VERSION}`}
                            onLoadStatus={trackLoad}
                        />
                    ))
                )}
            </group>
            {/* Вороги: тіні, потім смуги кадрів (кожен кадр свій набір вузлів, показується один) */}
            <group>
                {ENEMY_TYPE_KEYS.map((_, t) =>
                    Array.from({ length: ENEMY_SLOT_COUNT }, (_s, slot) => (
                        <poster
                            ref={(n: DomNode) => {
                                enemyShadowNodes[t][slot] = n;
                            }}
                            visible={false}
                            width={64}
                            height={32}
                            uri={`${THEME_URL}${ITEM_SHADOW.texture}?v=${ASSET_VERSION}`}
                        />
                    ))
                )}
            </group>
            {/* Смуги предметів, шар 0: ДО ворогів (предмет за ворогом) */}
            <group>
                {ITEM_TYPE_KEYS.map((type, t0) =>
                    Array.from({ length: ITEM_SLOTS_PER_TYPE }, (_s, slot) =>
                        Array.from({ length: ITEM_STRIPS }, (_k, k) => (
                            <poster
                                ref={(n: DomNode) => {
                                    itemStripNodes[t0 + 0][slot][k] = n;
                                }}
                                visible={false}
                                width={128 / ITEM_STRIPS}
                                height={128}
                                uri={`${THEME_URL}textures/items/strips/${type}_128_w${128 / ITEM_STRIPS}/${type}_128_strip${String(k).padStart(2, "0")}.webp?v=${ASSET_VERSION}`}
                                onLoadStatus={trackLoad}
                            />
                        ))
                    )
                )}
            </group>
            <group>
                {ENEMY_TYPE_KEYS.map((type, t) =>
                    Array.from({ length: ENEMY_SLOT_COUNT }, (_s, slot) =>
                        ENEMY_FRAMES.map((fname, f) =>
                            Array.from({ length: ENEMY_STRIPS }, (_k, k) => (
                                <poster
                                    ref={(n: DomNode) => {
                                        enemyNodes[t][slot][f][k] = n;
                                    }}
                                    visible={false}
                                    width={ENEMY_FRAME_INFO[f].canvasW / ENEMY_STRIPS}
                                    height={ENEMY_FRAME_INFO[f].canvasH}
                                    uri={`${THEME_URL}textures/enemies/${type}/strips/${type}_${fname}_w${ENEMY_FRAME_INFO[f].canvasW / ENEMY_STRIPS}/${type}_${fname}_strip${String(k).padStart(2, "0")}.webp?v=${ASSET_VERSION}`}
                                    onLoadStatus={trackLoad}
                                />
                            ))
                        )
                    )
                )}
            </group>
            {/* Смуги предметів, шар 1: ПІСЛЯ ворогів (предмет ближче за ворога, що його перекриває) */}
            <group>
                {ITEM_TYPE_KEYS.map((type, t0) =>
                    Array.from({ length: ITEM_SLOTS_PER_TYPE }, (_s, slot) =>
                        Array.from({ length: ITEM_STRIPS }, (_k, k) => (
                            <poster
                                ref={(n: DomNode) => {
                                    itemStripNodes[t0 + NT][slot][k] = n;
                                }}
                                visible={false}
                                width={128 / ITEM_STRIPS}
                                height={128}
                                uri={`${THEME_URL}textures/items/strips/${type}_128_w${128 / ITEM_STRIPS}/${type}_128_strip${String(k).padStart(2, "0")}.webp?v=${ASSET_VERSION}`}
                                onLoadStatus={trackLoad}
                            />
                        ))
                    )
                )}
            </group>
            {WEAPONS.map((wp, wi) =>
                Array.from({ length: 10 }, (_f, fi2) => (
                    <poster
                        ref={(n: DomNode) => {
                            weaponNodes[wi][fi2] = n;
                        }}
                        visible={false}
                        width={Math.round(wp.frameW * WEAPON_VIEW.scale)}
                        height={Math.round(wp.frameH * WEAPON_VIEW.scale)}
                        uri={`${THEME_URL}${WEAPON_BASE}${wp.id}_${fi2}.webp?v=${ASSET_VERSION}`}
                        onLoadStatus={trackLoad}
                    />
                ))
            )}
            <rectangle
                ref={(n: DomNode) => {
                    flashNode = n;
                }}
                color={SHOOT.flashColor}
                width={SCREEN_WIDTH}
                height={SCREEN_HEIGHT}
                visible={false}
            />
            <rectangle
                ref={(n: DomNode) => {
                    hurtNode = n;
                }}
                color="0xFF000077"
                width={SCREEN_WIDTH}
                height={SCREEN_HEIGHT}
                visible={false}
            />
            {crosshairOn() && <rectangle color="0xFFFFFFCC" width={24} height={2} translation={[CX - 12, CY - 1]} />}
            {crosshairOn() && <rectangle color="0xFFFFFFCC" width={2} height={24} translation={[CX - 1, CY - 12]} />}
            <label
                color="0xFFFF55FF"
                font="font:LargeSystemFont"
                text={actionMsg()}
                horizAlign="center"
                translation={[0, SCREEN_HEIGHT - STATUS_BAR.height - 70]}
                width={SCREEN_WIDTH}
                height={60}
            />
            {SFX_CORE.map(file => (
                <soundEffect
                    ref={(n: DomNode) => {
                        sfxNodes[file] = n;
                    }}
                    uri={sfxUrl(file)}
                    volume={50}
                    onState={(st: string) => {
                        if (st === "notready") {
                            sfxPending[file] = Date.now(); // звук був витіснений: зіграє, щойно перезавантажиться
                            delete sfxPlaying[file];
                        } else if (st === "playing") {
                            delete sfxPending[file];
                        } else if (st === "finished" || st === "stopped") {
                            delete sfxPlaying[file];
                        } else if (st === "toomanysounds") {
                            // Roku не знайшов каналу (музика + ефекти): звільняємо найстаріший і граємо вдруге
                            delete sfxPlaying[file];
                            const node = sfxNodes[file];
                            if (node !== undefined) {
                                playNode(node, sfxVol[file] ?? 50, file);
                            }
                        }
                    }}
                    onLoadStatus={(st: string) => {
                        if (!sfxCounted[file] && (st === "ready" || st === "failed")) {
                            sfxCounted[file] = true; // у прогрес рахуємо перше завантаження, перезавантаження після витіснення ні
                            trackLoad(st);
                        }
                        // звук був витіснений і перезавантажився: якщо його щойно просили зіграти, граємо зараз
                        const node = sfxNodes[file];
                        if (st === "ready" && node !== undefined && sfxPending[file] !== undefined && Date.now() - sfxPending[file] < 2000) {
                            delete sfxPending[file];
                            playNode(node, sfxVol[file] ?? 50, file);
                        }
                    }}
                />
            ))}
            <soundEffect
                ref={(n: DomNode) => {
                    voiceNode = n;
                }}
                volume={50}
                onState={(st: string) => {
                    if (st === "finished" || st === "stopped" || st === "notready") {
                        delete sfxPlaying["~voice"];
                    }
                }}
                onLoadStatus={(st: string) => {
                    if (st === "ready") {
                        voiceReady = true;
                        if (voiceNode !== undefined && voiceWant > 0 && Date.now() - voiceWant < 2000) {
                            voiceWant = 0;
                            playNode(voiceNode, voiceVol, "~voice");
                        }
                    }
                }}
            />
            {/* Експеримент: беззвучний Audio у циклі з pkg:/ (як у crazino грає Audio) — чи глушить він системний клік */}
            <audio
                ref={(n: DomNode) => {
                    setProp(n, "control", "play");
                }}
                loop={true}
                content={<contentNode url="pkg:/sound/silence.wav" streamFormat="wav" />}
                onState={(st: string) => console.log(`[v2] probeAudio state=${st}`)}
            />
            <soundEffect
                ref={(n: DomNode) => {
                    musicNode = n;
                }}
                uri={`${THEME_URL}${MUSIC.uri}?v=${ASSET_VERSION}`}
                volume={musicVol}
                onLoadStatus={(st: string) => {
                    console.log(`[v2] music loadStatus=${st}`);
                    if (!musicCounted && (st === "ready" || st === "failed")) {
                        musicCounted = true;
                        trackLoad(st);
                    }
                    if (st === "ready") {
                        playMusic();
                    }
                }}
                onState={(st: string) => {
                    console.log(`[v2] music state=${st}`);
                    if (st === "finished") {
                        playMusic(); // петля: SoundEffect не зациклюється сам
                    }
                }}
            />
            <poster onLoadStatus={trackLoad} uri={`${THEME_URL}${STATUS_BAR.uri}?v=${ASSET_VERSION}`} width={STATUS_BAR.width} height={STATUS_BAR.height} translation={[0, SCREEN_HEIGHT - STATUS_BAR.height]} />
            {(
                [
                    ["floor", vFloor],
                    ["score", vScore],
                    ["lives", vLives],
                    ["health", vHealth],
                    ["ammo", vAmmo]
                ] as const
            ).map(([k, v]) => (
                <label
                    color={k === "health" ? hpColor() : STATUS_BAR.color}
                    font={<font uri={STATUS_BAR.font} size={STATUS_BAR.fontSize} />}
                    text={v()}
                    horizAlign="center"
                    translation={[STATUS_BAR.fields[k].cx - STATUS_BAR.fields[k].w / 2, SCREEN_HEIGHT - STATUS_BAR.height + STATUS_BAR.valueTop]}
                    width={STATUS_BAR.fields[k].w}
                    height={60}
                />
            ))}
            <label visible={debugOn()} color="0xFFFFFFFF" font="font:MediumSystemFont" text={hud()} translation={[40, 30]} width={1250} height={50} />
            <label visible={debugOn()} color="0xFFFFFFFF" font="font:MediumSystemFont" text={hud2()} translation={[40, 62]} width={1250} height={40} />
            {/* Меню налаштувань у два стовпці (блоки GAME, AUDIO | AIMING, DISPLAY, GAMEPLAY): пауза, Up/Down вибір, Left/Right зміна, OK підтвердження, * закрити (config/settings.ts).
                Арт у пакеті (loadSync), картинки прибираються зі сцени, коли меню закрите. */}
            <Show when={menuOpen()}>
                <group id="settings-menu">
                    <poster loadSync uri={LOADING_ART.frameBg} width={1280} height={720} loadDisplayMode="scaleToFill" />
                    <poster loadSync uri={LOADING_ART.titlePanel} width={Math.round(241 * 2.4)} height={Math.round(41 * 2.4)} translation={[Math.round((1280 - 241 * 2.4) / 2), 46]} loadDisplayMode="scaleToFill" />
                    <label font={uiFont(56)} color="0xFFFFFFFF" text="SETTINGS" horizAlign="center" translation={[0, 56]} width={1280} height={80} />
                    {MENU_LAYOUT.headings.map(h => (
                        <label font={uiFont(30)} color="0xFFC040FF" text={h.title} translation={[h.x, h.y]} width={MENU_GEOMETRY.columnW} height={MENU_GEOMETRY.headingH} />
                    ))}
                    {MENU_ITEMS.map((it, i) => (
                        <group translation={[MENU_LAYOUT.rows[i].x, MENU_LAYOUT.rows[i].y]}>
                            <rectangle visible={menuSel() === i} color="0x5AB0FF66" width={MENU_GEOMETRY.columnW} height={MENU_GEOMETRY.rowH - 4} />
                            <label font={uiFont(32)} color={menuSel() === i ? "0xFFEE66FF" : "0xFFFFFFFF"} text={it.label} translation={[14, 0]} width={MENU_GEOMETRY.columnW - 150} height={MENU_GEOMETRY.rowH - 4} vertAlign="center" />
                            <label font={uiFont(32)} color={menuSel() === i ? "0xFFEE66FF" : "0xFFFFFFFF"} text={it.type === "action" ? "" : formatValue(it, vals()[it.key])} horizAlign="right" translation={[MENU_GEOMETRY.columnW - 164, 0]} width={150} height={MENU_GEOMETRY.rowH - 4} vertAlign="center" />
                        </group>
                    ))}
                    <label font={uiFont(28)} color="0xFFFFFFCC" text={MENU_HELP} horizAlign="center" translation={[0, 626]} width={1280} height={36} />
                </group>
            </Show>
        </group>
    );
};

const MAP_URL = `${THEME_URL}maps/${MAP_NAME}.json?v=${ASSET_VERSION}`;

/** Точка входу: вантажить карту з CDN, при невдачі бере вбудовану, потім показує сцену. */
const Corridor: AnchorNodeImplementation<typeof CorridorDescriptor> = (inputs, outputs) => {
    const [loaded, setLoaded] = createSignal<{ map: CompiledMap; source: string } | undefined>(undefined);
    // Єдиний екран завантаження з першого кадру: запит карти повзе (creep), далі звітують ресурси й сцена (models/appLoading.ts)
    const loading = createAppLoading();
    loading.begin();
    onMount(() => {
        const t = Date.now();
        const timer = setInterval(() => loading.report({ map: creep(Date.now() - t) }), 100);
        void loadMap(MAP_URL, KNOWN_TEXTURES, url => fetch(url), 8000, KNOWN_ITEMS, KNOWN_ENEMIES).then(r => {
            clearInterval(timer);
            loading.report({ map: 1 });
            if (r.map !== undefined) {
                console.log(`[v2] map CDN ok: ${r.map.name} за ${Date.now() - t} мс (${MAP_URL})`);
                setLoaded({ map: r.map, source: "CDN" });
            } else {
                console.log(`[v2] map CDN ПОМИЛКА: ${r.error ?? "?"}; беру вбудовану ${EMBEDDED_MAP.name}`);
                setLoaded({ map: EMBEDDED_MAP, source: `вбудована (CDN: ${r.error ?? "?"})` });
            }
        });
    });
    return (
        <group>
            <Show when={loaded()}>{l => <World inputs={inputs} outputs={outputs} map={l().map} source={l().source} loading={loading} />}</Show>
            <LoadingScreen visible={loading.visible()} percent={loading.percent()} title={LOADING.title} errorText={loading.error()} prompt={loading.prompt()} />
        </group>
    );
};

export default defineAnchorNode(CorridorDescriptor, Corridor);
