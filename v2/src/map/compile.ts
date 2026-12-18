// Компілятор карти: сітка (JSON) → відрізки стін, двері, сходи, старт, межі. Чистий TypeScript.
// Координати: x вправо, z вперед (світ як у рендері). Комірка (col, row) займає
//   x ∈ [origin.x + col, origin.x + col + 1], z ∈ [origin.z + (rows − 1 − row), origin.z + (rows − row)].

import type {
    CompileOptions,
    CompileResult,
    CompiledCell,
    CompiledDoor,
    CompiledLevel,
    CompiledMap,
    CompiledEnemy,
    CompiledItem,
    CompiledStairs,
    DoorEdge,
    LegendEntry,
    MapIssue,
    MapJson,
    WallSegment
} from "./types";

type Kind = "wall" | "door" | "floor" | "start" | "stairs";

function legendKind(e: LegendEntry): Kind | undefined {
    const kinds: Kind[] = [];
    if (e.wall !== undefined) {
        kinds.push("wall");
    }
    if (e.door !== undefined) {
        kinds.push("door");
    }
    if (e.floor === true) {
        kinds.push("floor");
    }
    if (e.start === true) {
        kinds.push("start");
    }
    if (e.stairs !== undefined) {
        kinds.push("stairs");
    }
    return kinds.length === 1 ? kinds[0] : undefined;
}

interface Face {
    nx: number;
    nz: number;
    line: number; // координата лінії стіни (x для вертикальних граней, z для горизонтальних)
    a0: number; // початок уздовж напрямку відрізка (t = d · P)
    a1: number;
    ax: number;
    az: number;
    bx: number;
    bz: number;
    texture: string;
    door: boolean;
    col: number;
    row: number;
}

export function compileMap(json: MapJson, options: CompileOptions = {}): CompileResult {
    const issues: MapIssue[] = [];
    const err = (message: string, level?: number, col?: number, row?: number): void => {
        issues.push({ severity: "error", message, level, col, row });
    };
    const warn = (message: string, level?: number, col?: number, row?: number): void => {
        issues.push({ severity: "warning", message, level, col, row });
    };

    if (!Number.isInteger(json.heightCells) || json.heightCells < 1) {
        err(`heightCells має бути цілим числом >= 1, зараз ${String(json.heightCells)}`);
    }
    if (!json.levels || json.levels.length === 0) {
        err("У карті немає жодного поверху (levels)");
        return { issues };
    }

    // Легенда
    const legend: Record<string, { kind: Kind; entry: LegendEntry }> = {};
    for (const [symbol, entry] of Object.entries(json.legend ?? {})) {
        if (symbol.length !== 1) {
            err(`Символ легенди має бути одним знаком: «${symbol}»`);
            continue;
        }
        const kind = legendKind(entry);
        if (kind === undefined) {
            err(`Запис легенди «${symbol}» має містити рівно одне з: wall, door, floor, start, stairs`);
            continue;
        }
        const texture = kind === "wall" ? entry.wall : kind === "door" ? entry.door : undefined;
        if (texture !== undefined && options.knownTextures && !options.knownTextures.includes(texture)) {
            err(`Невідома текстура «${texture}» у легенді «${symbol}»`);
        }
        if (kind === "door" && !["N", "S", "E", "W"].includes(entry.edge as string)) {
            err(`Двері «${symbol}»: потрібне поле edge (N, S, E або W): межа комірки, на якій стоїть площина дверей`);
        }
        if (kind !== "door" && entry.edge !== undefined) {
            err(`Запис легенди «${symbol}»: edge дозволено лише для дверей`);
        }
        if (kind === "stairs" && (!Number.isInteger(entry.stairs?.toLevel) || (entry.stairs?.toLevel ?? -1) < 0 || (entry.stairs?.toLevel ?? 0) >= json.levels.length)) {
            err(`Сходи «${symbol}»: toLevel має бути індексом існуючого поверху`);
        }
        legend[symbol] = { kind, entry };
    }

    const origin = json.origin ?? { x: 0, z: 0 };
    const levels: CompiledLevel[] = [];

    json.levels.forEach((lv, li) => {
        const rows = lv.rows ?? [];
        if (rows.length === 0) {
            err(`Поверх «${lv.name}» не має рядків`, li);
            return;
        }
        const cols = rows[0].length;
        if (cols === 0) {
            err(`Поверх «${lv.name}»: порожній рядок`, li);
            return;
        }
        let rectangular = true;
        rows.forEach((r, ri) => {
            if (r.length !== cols) {
                err(`Поверх «${lv.name}», рядок ${ri}: довжина ${r.length}, очікувалось ${cols}`, li, undefined, ri);
                rectangular = false;
            }
        });
        if (!rectangular) {
            return;
        }

        // Класифікація комірок
        const cells: CompiledCell[][] = [];
        const doors: CompiledDoor[] = [];
        const stairs: CompiledStairs[] = [];
        let start: CompiledLevel["start"];
        let starts = 0;
        const nRows = rows.length;
        const cellX = (c: number): number => origin.x + c;
        const cellZ = (r: number): number => origin.z + (nRows - 1 - r);
        let unknown = false;

        for (let r = 0; r < nRows; r++) {
            const line: CompiledCell[] = [];
            for (let c = 0; c < cols; c++) {
                const sym = rows[r][c];
                const l = legend[sym];
                if (l === undefined) {
                    if (!(sym in (json.legend ?? {}))) {
                        err(`Невідомий символ «${sym}»`, li, c, r);
                    }
                    unknown = true;
                    line.push({ type: "wall", texture: "?" });
                    continue;
                }
                if (l.kind === "wall") {
                    line.push({ type: "wall", texture: l.entry.wall as string });
                } else if (l.kind === "door") {
                    const edge = l.entry.edge as DoorEdge;
                    line.push({ type: "door", texture: l.entry.door as string, edge });
                    doors.push({ col: c, row: r, edge, x: cellX(c) + 0.5, z: cellZ(r) + 0.5 });
                } else {
                    line.push({ type: "floor" });
                    if (l.kind === "start") {
                        starts++;
                        start = { x: cellX(c) + 0.5, z: cellZ(r) + 0.5, yawDeg: l.entry.yawDeg ?? 0 };
                    } else if (l.kind === "stairs") {
                        stairs.push({ col: c, row: r, x: cellX(c) + 0.5, z: cellZ(r) + 0.5, toLevel: l.entry.stairs?.toLevel as number });
                        if (l.entry.stairs?.toLevel === li) {
                            err("Сходи ведуть на той самий поверх", li, c, r);
                        }
                    }
                }
            }
            cells.push(line);
        }
        if (unknown) {
            return;
        }
        if (starts > 1) {
            err(`Поверх «${lv.name}»: кілька стартових точок (${starts})`, li);
        }
        if (li === 0 && starts === 0) {
            err("На першому поверсі немає стартової точки (символ зі start: true)", li);
        }

        // прохідні: підлога й комірки дверей (проєм); двері тонка площина на межі, комірка сама вільна
        const isFloor = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < cols && r < nRows && cells[r][c].type !== "wall";
        const inside = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < cols && r < nRows;

        // Замкненість: прохідна комірка не може межувати з краєм сітки
        let minC = cols;
        let maxC = -1;
        let minR = nRows;
        let maxR = -1;
        for (let r = 0; r < nRows; r++) {
            for (let c = 0; c < cols; c++) {
                if (cells[r][c].type === "wall") {
                    continue;
                }
                minC = Math.min(minC, c);
                maxC = Math.max(maxC, c);
                minR = Math.min(minR, r);
                maxR = Math.max(maxR, r);
                for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    if (!inside(c + dc, r + dr)) {
                        err("Відкрита межа: прохідна комірка на краю карти (потрібна стіна навколо)", li, c, r);
                    }
                }
            }
        }
        if (maxC < 0) {
            err(`Поверх «${lv.name}» не має прохідних комірок`, li);
            return;
        }
        const EDGE_VEC: Record<DoorEdge, [number, number]> = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }; // зсув (col, row) за межу
        for (const d of doors) {
            const vec = EDGE_VEC[d.edge] as [number, number] | undefined;
            if (vec === undefined) {
                continue; // некоректний edge вже позначено помилкою в легенді
            }
            const [ec, er] = vec;
            if (!isFloor(d.col + ec, d.row + er)) {
                err(`Двері: за межею ${d.edge} має бути прохідна комірка (звідки підходять до дверей)`, li, d.col, d.row);
            }
            // з боків площина має впиратись у стіни, інакше проєм не закритий
            const sides: [number, number][] = ec === 0 ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]];
            for (const [sc, sr] of sides) {
                if (isFloor(d.col + sc, d.row + sr)) {
                    warn("Двері не закривають проєм: збоку комірки дверей прохідна комірка", li, d.col, d.row);
                }
            }
        }

        // Грані: для стіни по грані до кожного прохідного сусіда (підлога або комірка дверей);
        // для дверей дві грані (з обох боків) площини на межі комірки
        const faces: Face[] = [];
        const mk = (nx: number, nz: number, line: number, x0: number, x1: number, zb: number, zt: number, texture: string, door: boolean, col: number, row: number): Face => {
            if (nx === 1) {
                return { nx, nz, line, a0: zb, a1: zt, ax: line, az: zb, bx: line, bz: zt, texture, door, col, row }; // d = (0, 1)
            }
            if (nx === -1) {
                return { nx, nz, line, a0: -zt, a1: -zb, ax: line, az: zt, bx: line, bz: zb, texture, door, col, row }; // d = (0, −1)
            }
            if (nz === 1) {
                return { nx, nz, line, a0: -x1, a1: -x0, ax: x1, az: line, bx: x0, bz: line, texture, door, col, row }; // d = (−1, 0)
            }
            return { nx, nz, line, a0: x0, a1: x1, ax: x0, az: line, bx: x1, bz: line, texture, door, col, row }; // d = (1, 0)
        };
        for (let r = 0; r < nRows; r++) {
            for (let c = 0; c < cols; c++) {
                const cell = cells[r][c];
                if (cell.type === "floor") {
                    continue;
                }
                const x0 = cellX(c);
                const x1 = x0 + 1;
                const zb = cellZ(r);
                const zt = zb + 1;
                const tex = cell.texture;
                if (cell.type === "door") {
                    const e = cell.edge;
                    if (e === "E" || e === "W") {
                        const line = e === "E" ? x1 : x0;
                        faces.push(mk(1, 0, line, x0, x1, zb, zt, tex, true, c, r), mk(-1, 0, line, x0, x1, zb, zt, tex, true, c, r));
                    } else {
                        const line = e === "N" ? zt : zb;
                        faces.push(mk(0, 1, line, x0, x1, zb, zt, tex, true, c, r), mk(0, -1, line, x0, x1, zb, zt, tex, true, c, r));
                    }
                    continue;
                }
                if (isFloor(c + 1, r)) {
                    faces.push(mk(1, 0, x1, x0, x1, zb, zt, tex, false, c, r)); // схід
                }
                if (isFloor(c - 1, r)) {
                    faces.push(mk(-1, 0, x0, x0, x1, zb, zt, tex, false, c, r)); // захід
                }
                if (isFloor(c, r - 1)) {
                    faces.push(mk(0, 1, zt, x0, x1, zb, zt, tex, false, c, r)); // північ (більший z)
                }
                if (isFloor(c, r + 1)) {
                    faces.push(mk(0, -1, zb, x0, x1, zb, zt, tex, false, c, r)); // південь
                }
            }
        }

        // Злиття суміжних граней однієї лінії й нормалі в відрізки
        faces.sort((p, q) => p.nz - q.nz || p.nx - q.nx || p.line - q.line || p.a0 - q.a0);
        const walls: WallSegment[] = [];
        let cur: WallSegment | undefined;
        let curKey = "";
        let curEnd = 0;
        for (const f of faces) {
            const key = `${f.nx},${f.nz},${f.line}`;
            if (cur !== undefined && key === curKey && f.a0 === curEnd) {
                cur.bx = f.bx;
                cur.bz = f.bz;
                cur.cells++;
                cur.kinds.push(f.texture);
                cur.doors.push(f.door);
                cur.cellRefs.push({ col: f.col, row: f.row });
            } else {
                cur = { ax: f.ax, az: f.az, bx: f.bx, bz: f.bz, nx: f.nx, nz: f.nz, cells: 1, kinds: [f.texture], doors: [f.door], cellRefs: [{ col: f.col, row: f.row }] };
                walls.push(cur);
                curKey = key;
            }
            curEnd = f.a1;
        }

        // предмети: тип відомий, клітинка в межах карти й це підлога (не стіна й не двері)
        const items: CompiledItem[] = [];
        for (const it of lv.items ?? []) {
            if (options.knownItems && !options.knownItems.includes(it.type)) {
                err(`Невідомий тип предмета «${it.type}»`, li, it.col, it.row);
                continue;
            }
            if (!inside(it.col, it.row) || cells[it.row][it.col].type !== "floor") {
                err(`Предмет «${it.type}» має лежати на підлозі всередині карти`, li, it.col, it.row);
                continue;
            }
            const dx = it.dx ?? 0.5;
            const dz = it.dz ?? 0.5;
            if (dx < 0 || dx > 1 || dz < 0 || dz > 1) {
                err(`Предмет «${it.type}»: зміщення dx, dz у межах 0..1`, li, it.col, it.row);
                continue;
            }
            items.push({ type: it.type, col: it.col, row: it.row, x: cellX(it.col) + dx, z: cellZ(it.row) + dz });
        }

        // вороги: тип відомий, клітинка підлога всередині карти
        const enemies: CompiledEnemy[] = [];
        for (const en of lv.enemies ?? []) {
            if (options.knownEnemies && !options.knownEnemies.includes(en.type)) {
                err(`Невідомий тип ворога «${en.type}»`, li, en.col, en.row);
                continue;
            }
            if (!inside(en.col, en.row) || cells[en.row][en.col].type !== "floor") {
                err(`Ворог «${en.type}» має стояти на підлозі всередині карти`, li, en.col, en.row);
                continue;
            }
            enemies.push({ type: en.type, col: en.col, row: en.row, x: cellX(en.col) + (en.dx ?? 0.5), z: cellZ(en.row) + (en.dz ?? 0.5) });
        }

        levels.push({
            name: lv.name,
            cols,
            rows: nRows,
            cells,
            walls,
            doors,
            stairs,
            items,
            enemies,
            start,
            bounds: { minX: cellX(minC), maxX: cellX(maxC) + 1, minZ: cellZ(maxR), maxZ: cellZ(minR) + 1 }
        });
    });

    if (issues.some(i => i.severity === "error")) {
        return { issues };
    }
    const map: CompiledMap = { name: json.name, version: json.version, heightCells: json.heightCells, origin, levels };
    return { issues, map };
}

/** Комірка (col, row) поверху за світовими координатами, або undefined поза картою. */
export function cellAt(level: CompiledLevel, origin: { x: number; z: number }, x: number, z: number): { col: number; row: number } | undefined {
    const col = Math.floor(x - origin.x);
    const row = level.rows - 1 - Math.floor(z - origin.z);
    if (col < 0 || row < 0 || col >= level.cols || row >= level.rows) {
        return undefined;
    }
    return { col, row };
}

/** Чи прохідна точка (x, z): комірка є підлогою або проємом дверей (сама площина дверей тонка і тут не враховується). */
export function isWalkableAt(level: CompiledLevel, origin: { x: number; z: number }, x: number, z: number): boolean {
    const c = cellAt(level, origin, x, z);
    return c !== undefined && level.cells[c.row][c.col].type !== "wall";
}
