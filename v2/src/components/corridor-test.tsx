// Крок 4: коридор. Камера їздить вперед-назад із поворотом (yaw) і хитанням по X.
// Кожна комірка стіни має вузли для ПЯТИ рівнів поділу: 16, 8, 4, 2 смуги (ширини 4/8/16/32 px) і 1 цілий постер (64 px).
// Показується один рівень: найгрубіший, при якому ступінь між сусідніми шматками (різниця висот країв комірки / кількість смуг)
// не перевищує STEP_MAX_PX. Перехід на грубший рівень із гістерезисом (STEP_HYST), на тонший негайно.
// Межі смуг рівномірні за світовою довжиною (перспективна корекція), на екрані нерівні. Камера на висоті середини кімнати.

import type { DomNode } from "@roku-sdk/interfaces";
import type { AnchorNodeDescriptor, AnchorNodeImplementation } from "@roku-sdk/rsg-ts";
import { defineAnchorNode, FieldType } from "@roku-sdk/rsg-ts";
import { createEffect, createSignal, onCleanup, onMount, Show, setProp } from "@roku-sdk/solid";

import {
    APP_BUILD,
    ARTS_BASE_URL,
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
    SEAM_OVERLAP_PX,
    STEP_HYST,
    STEP_MAX_PX,
    UI_SCALE,
    WALL_TEX_H_PX,
    WALL_CELL,
    WALL_TEX_W_PX
} from "../constants";
import { ACTION_MESSAGE_MS, DOUBLE_TAP_BINDINGS, HOLD_BINDINGS, INTERACTION, PLAYER, PRESS_BINDINGS, SHOOT } from "../config/controls";
import type { HoldAction, PressAction } from "../config/controls";
import { moveWithCollision } from "../map/collision";
import { buildFaceIndex, castVisibleFaces } from "../map/visibility";
import type { FaceList } from "../map/visibility";
import { loadMap } from "../map/load";
import type { CompiledMap } from "../map/types";
import { buildMapData, EMBEDDED_MAP, KNOWN_TEXTURES, texName } from "../room/corridor";

const CorridorDescriptor: AnchorNodeDescriptor = {
    componentName: "CorridorTest",
    extends: "Group" as const,
    // key: "<імʼя клавіші>:<1 натиснута | 0 відпущена>:<лічильник>", його вписує BrightScript-сцена (onKeyEvent)
    inputFields: { key: FieldType.String("") },
    outputFields: {}
};

const FRAME_INTERVAL_MS = 16;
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
const VIS_RAYS = 120; // променів видимості по ширині екрана
const VIS_MAX_DIST = 60; // найдальша видима відстань, комірки
const VIS_REFINE_DEPTH = 0; // адаптивне ущільнення променів (0 = вимкнено): гасить дірки, але дорого на пристрої
const levelUri = (name: string, level: number, k: number): string => {
    const l = LEVELS[level];
    if (l.n === 1) {
        return `${ARTS_BASE_URL}textures/${name}.webp?v=${ASSET_VERSION}`;
    }
    return `${ARTS_BASE_URL}textures/strips/${name}_w${l.w}/${name}_strip${String(k).padStart(2, "0")}.webp?v=${ASSET_VERSION}`;
};

type Inputs = Parameters<AnchorNodeImplementation<typeof CorridorDescriptor>>[0];

const World = (props: { inputs: Inputs; map: CompiledMap; source: string }) => {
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
    const FACES = buildFaceIndex(LEVEL);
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
    const isDoorName = (ni: number): boolean => NAMES[ni].startsWith("door");
    const POOL_ORDER: { ni: number; L: number }[] = [];
    for (const doors of [true, false]) {
        for (let L = NL - 1; L >= 0; L--) {
            for (let ni = 0; ni < NAMES.length; ni++) {
                if (isDoorName(ni) === doors && capOf(ni, L) > 0) {
                    POOL_ORDER.push({ ni, L });
                }
            }
        }
    }
    const NODES = NAMES.reduce((a, _, ni) => a + LEVELS.reduce((b, l, L) => b + l.n * capOf(ni, L), 0), 0);

    // вузли й стан «показано» за рівнями: індекс = комірка * n + k
    // індекс вузла в пулі [назва][рівень]: k * cap + слот
    const nodes: (DomNode | undefined)[][][] = NAMES.map((_, ni) => LEVELS.map((l, L) => new Array(l.n * capOf(ni, L)).fill(undefined)));
    const shown: boolean[][][] = NAMES.map((_, ni) => LEVELS.map((l, L) => new Array(l.n * capOf(ni, L)).fill(false))); // збігається з visible={false} у JSX
    const usedNow: number[][] = NAMES.map(() => new Array(NL).fill(0)); // зайнято слотів у цьому кадрі
    const usedPrev: number[][] = NAMES.map(() => new Array(NL).fill(0)); // у попередньому
    let overflow = 0; // граней, що не вмістились у пул (рахується за кадр)
    const faceList: FaceList = { items: new Int32Array(FACES.count), count: 0 }; // видимі в цьому кадрі
    const prevFaces = new Int32Array(FACES.count); // видимі в попередньому (для скидання рівня деталізації)
    let prevCount = 0;
    const faceDist = new Float32Array(FACES.count); // квадрат відстані до центру грані (для сортування)
    const visible = new Uint8Array(FACES.count); // грані, що видно променями (кожен кадр)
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
    const doorOpen = (ci: number): boolean => FACE_DOOR[ci] >= 0 && doorCellOpen[FACE_DOOR[ci]];
    const isDoorOpenAt = (col: number, row: number): boolean => DOOR_CELLS.some((d, i) => doorCellOpen[i] && d.col === col && d.row === row);
    let dirty = true; // потрібно перемалювати, навіть якщо камера не рухалась (зміна дверей)
    let auto = CORRIDOR_AUTO_CAMERA_DEFAULT;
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
    const [actionMsg, setActionMsg] = createSignal("");
    let msgToken = 0;
    let flashNode: DomNode | undefined;

    const say = (text: string): void => {
        const token = ++msgToken;
        setActionMsg(text);
        setTimeout(() => {
            if (token === msgToken) {
                setActionMsg("");
            }
        }, ACTION_MESSAGE_MS);
    };

    const shoot = (): void => {
        console.log("[v2] action shoot");
        say("Постріл");
        if (flashNode !== undefined) {
            setProp(flashNode, "visible", true);
            setTimeout(() => {
                if (flashNode !== undefined) {
                    setProp(flashNode, "visible", false);
                }
            }, SHOOT.flashMs);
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
                say("Дверей перед тобою немає");
            }
            return false;
        }
        const id = DOORS[best].id;
        doorCellOpen[id] = !doorCellOpen[id];
        dirty = true;
        console.log(`[v2] action openDoor door=${id} open=${doorCellOpen[id]} dist=${bestDist.toFixed(2)}`);
        say(doorCellOpen[id] ? "Двері відкрито" : "Двері зачинено");
        return true;
    };

    /** Підбір призу/бонусу поруч. Призів у картах ще немає, тому завжди false; тут буде пошук у радіусі INTERACTION.pickupRangeCells. */
    const pickUp = (): boolean => false;

    /** Replay: двері перед тобою, інакше приз поруч. */
    const interact = (): void => {
        if (!openDoor(true) && !pickUp()) {
            say("Тут нічого немає");
        }
    };

    const toggleCamera = (): void => {
        auto = !auto;
        if (!auto) {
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
        } else {
            toggleCamera();
        }
    };

    createEffect(() => {
        const v = String(inputs.key ?? "");
        if (!v) {
            return;
        }
        const parts = v.split(":");
        const name = parts[0];
        const down = parts[1] === "1";
        const repeat = down && isDown[name] === true; // автоповтор утримання: не нове натискання
        isDown[name] = down;

        const holdAction = HOLD_BINDINGS[name] as HoldAction | undefined;
        if (holdAction !== undefined) {
            hold[holdAction] = down;
        }
        if (!down || repeat) {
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
    });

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
    const drawCell = (ci: number, level: number, x0: number, z0: number, x1: number, z1: number): void => {
        const n = LEVELS[level].n;
        const ni = CELL_NAME[ci];
        const slot = usedNow[ni][level];
        const cap = capOf(ni, level);
        if (slot >= cap) {
            overflow++;
            return;
        }
        usedNow[ni][level] = slot + 1;
        const nd = nodes[ni][level];
        const sh = shown[ni][level];
        let prevOk = false;
        let prevLeft = 0;
        let prevZ = 0;
        for (let k = 0; k <= n; k++) {
            const u = k / n;
            const sx = x0 + (x1 - x0) * u;
            const sz = z0 + (z1 - z0) * u;
            const ok = sz > NEAR_PLANE;
            const left = ok ? CX + (sx / sz) * FOV : 0;
            if (k > 0) {
                const si = (k - 1) * cap + slot;
                const node = nd[si] as DomNode;
                const wd = left - prevLeft;
                if (ok && prevOk && wd > 0 && left > 0 && prevLeft < SCREEN_WIDTH) {
                    if (!sh[si]) {
                        setProp(node, "visible", true);
                        sh[si] = true;
                    }
                    const h = (FOV * ROOM_HEIGHT_WORLD * WALL_CELL) / ((prevZ + sz) / 2);
                    setProp(node, "width", wd + SEAM_OVERLAP_PX);
                    setProp(node, "height", h);
                    setProp(node, "translation", [prevLeft, CY - h / 2]);
                    visibleCount++;
                } else if (sh[si]) {
                    setProp(node, "visible", false);
                    sh[si] = false;
                }
            }
            prevOk = ok;
            prevLeft = left;
            prevZ = sz;
        }
    };

    const frame = (): void => {
        if (!running || !ready()) {
            return;
        }
        const now = Date.now();
        const t = (now - t0) / 1000;

        const dt = Math.min(0.1, (now - lastFrame) / 1000);
        lastFrame = now;

        let camX: number;
        let camZ: number;
        let yaw: number;
        if (auto) {
            // Камера їде сама: вперед-назад, хитається по X, поворот yaw
            const zMid = (CORRIDOR_CAM_Z_MAX + CORRIDOR_CAM_Z_MIN) / 2;
            const zAmp = (CORRIDOR_CAM_Z_MAX - CORRIDOR_CAM_Z_MIN) / 2;
            camZ = zMid + zAmp * Math.sin((2 * Math.PI * t) / CORRIDOR_CAM_Z_PERIOD_S - Math.PI / 2);
            camX = CORRIDOR_CAM_X_AMP * Math.sin((2 * Math.PI * t) / 7);
            yaw = CORRIDOR_CAM_YAW_AMP_DEG * DEG * Math.sin((2 * Math.PI * t) / 9);
        } else {
            // Ручне керування: поворот і рух уздовж погляду, колізії зі стінами (по осях окремо, тому ковзання вздовж стіни)
            pYaw += ((hold.turnRight ? 1 : 0) - (hold.turnLeft ? 1 : 0)) * PLAYER.turnDegPerS * DEG * dt;
            const mv = (hold.moveForward ? 1 : 0) - (hold.moveBack ? 1 : 0);
            if (mv !== 0) {
                const step = mv * PLAYER.moveSpeedCellsPerS * CORRIDOR_SCALE * dt;
                const moved = moveWithCollision(LEVEL, MAP.origin, { x: pX, z: pZ }, { x: pX + Math.sin(pYaw) * step, z: pZ + Math.cos(pYaw) * step }, { radius, isDoorOpen: isDoorOpenAt });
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
        castVisibleFaces(LEVEL, MAP.origin, FACES, camX, camZ, yaw, { rays: VIS_RAYS, halfTan: SCREEN_WIDTH / 2 / FOV, maxDist: VIS_MAX_DIST, refineDepth: VIS_REFINE_DEPTH, isDoorOpen: isDoorOpenAt }, visible, faceList);
        tCast += Date.now() - tC;
        // грані, що були видимі, а тепер ні: скинути рівень (гістерезис діє лише для постійно видимих)
        for (let i = 0; i < prevCount; i++) {
            if (visible[prevFaces[i]] === 0) {
                cur[prevFaces[i]] = -1;
            }
        }
        // видимі грані від дальньої до ближньої (відстань до центру грані): слоти пулу заповнюються в цьому порядку,
        // тож у дереві пізніший вузол (ближча грань) малюється поверх
        const nf = faceList.count;
        for (let fi = 0; fi < nf; fi++) {
            const f = faceList.items[fi];
            const w = WALLS[FACE_WALL[f]];
            const t = (FACE_POS[f] + 0.5) / w.cells;
            const ddx = w.ax + (w.bx - w.ax) * t - camX;
            const ddz = w.az + (w.bz - w.az) * t - camZ;
            faceDist[f] = ddx * ddx + ddz * ddz;
        }
        for (let a = 1; a < nf; a++) {
            const v = faceList.items[a];
            const dv = faceDist[v];
            let b = a - 1;
            while (b >= 0 && faceDist[faceList.items[b]] < dv) {
                faceList.items[b + 1] = faceList.items[b];
                b--;
            }
            faceList.items[b + 1] = v;
        }
        for (let fi = 0; fi < faceList.count; fi++) {
            const ci = faceList.items[fi];
            prevFaces[fi] = ci;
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
                cur[ci] = desired;
                cellsPerLevel[desired]++;
                drawCell(ci, desired, x0, z0, x1, z1);
            }
        }
        prevCount = faceList.count;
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
            setHud2(`x ${camX.toFixed(2)}  z ${camZ.toFixed(2)}  yaw ${yd.toFixed(1)}  граней ${faceList.count}  пул-переповн. ${overflow}  променів ${VIS_RAYS}  відкриті двері (col,row): ${opened || "-"}`);
        }

        framesThisSec++;
        if (now - secStart >= 1000) {
            const lv = cellsPerLevel.join("/");
            setHud(`${auto ? "АВТО" : "РУЧНЕ"} (Play: авто/ручне, OK: постріл, Replay: двері/призи)  FPS ${framesThisSec}  x ${camX.toFixed(1)} z ${camZ.toFixed(1)}  yaw ${(yaw / DEG).toFixed(0)}  вузлів ${visibleCount}  комірок за рівнями(${LEVEL_STRIPS.join("/")}) ${lv}  карта ${MAP.name}: ${props.source}`);
            console.log(`[v2] fps=${framesThisSec} setMs=${tSet} castMs=${tCast} visible=${visibleCount}/${NODES} levels=${lv} camZ=${camZ.toFixed(2)} yaw=${(yaw / DEG).toFixed(1)} camX=${camX.toFixed(2)} mode=${auto ? "auto" : "manual"}`);
            framesThisSec = 0;
            tSet = 0;
            tCast = 0;
            secStart = now;
        }
        setTimeout(frame, FRAME_INTERVAL_MS);
    };

    onMount(() => {
        setTimeout(frame, FRAME_INTERVAL_MS);
    });
    onCleanup(() => {
        running = false;
    });

    return (
        <group scale={[UI_SCALE, UI_SCALE]}>
            {/* Порядок малювання = порядок у дереві, тож він має наближати «далеке першим, ближче поверх»:
                1) пули дверей першими (площина дверей завжди позаду ближчих стін і стінок ніші);
                2) далі від грубого рівня (далекі грані) до тонкого (ближні), у межах рівня за текстурами;
                3) у межах пулу слоти заповнюються від дальньої грані до ближньої (сортування в кадрі). */}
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
                            />
                        ))}
                    </group>
                );
            })}
            <rectangle
                ref={(n: DomNode) => {
                    flashNode = n;
                }}
                color={SHOOT.flashColor}
                width={SCREEN_WIDTH}
                height={SCREEN_HEIGHT}
                visible={false}
            />
            <rectangle color="0xFFFFFFCC" width={24} height={2} translation={[CX - 12, CY - 1]} />
            <rectangle color="0xFFFFFFCC" width={2} height={24} translation={[CX - 1, CY - 12]} />
            <label
                color="0xFFFF55FF"
                font="font:LargeSystemFont"
                text={actionMsg()}
                horizAlign="center"
                translation={[0, SCREEN_HEIGHT - 120]}
                width={SCREEN_WIDTH}
                height={60}
            />
            <label color="0xFFFFFFFF" font="font:MediumSystemFont" text={hud()} translation={[40, 30]} width={1250} height={50} />
            <label color="0xFFFFEE88" font="font:SmallSystemFont" text={hud2()} translation={[40, 66]} width={1250} height={40} />
        </group>
    );
};

const MAP_URL = `${ARTS_BASE_URL}maps/${MAP_NAME}.json?v=${ASSET_VERSION}`;

/** Точка входу: вантажить карту з CDN, при невдачі бере вбудовану, потім показує сцену. */
const Corridor: AnchorNodeImplementation<typeof CorridorDescriptor> = inputs => {
    const [loaded, setLoaded] = createSignal<{ map: CompiledMap; source: string } | undefined>(undefined);
    const [status, setStatus] = createSignal(`Завантаження карти ${MAP_NAME}…`);
    onMount(() => {
        const t = Date.now();
        void loadMap(MAP_URL, KNOWN_TEXTURES, url => fetch(url)).then(r => {
            if (r.map !== undefined) {
                console.log(`[v2] map CDN ok: ${r.map.name} за ${Date.now() - t} мс (${MAP_URL})`);
                setLoaded({ map: r.map, source: "CDN" });
            } else {
                console.log(`[v2] map CDN ПОМИЛКА: ${r.error ?? "?"}; беру вбудовану ${EMBEDDED_MAP.name}`);
                setStatus(`CDN: ${r.error ?? "?"}. Вбудована карта…`);
                setLoaded({ map: EMBEDDED_MAP, source: `вбудована (CDN: ${r.error ?? "?"})` });
            }
        });
    });
    return (
        <group>
            <Show
                when={loaded()}
                fallback={<label color="0xFFFFFFFF" font="font:MediumSystemFont" text={status()} translation={[40, 30]} width={1250} height={50} />}
            >
                {l => <World inputs={inputs} map={l().map} source={l().source} />}
            </Show>
        </group>
    );
};

export default defineAnchorNode(CorridorDescriptor, Corridor);
