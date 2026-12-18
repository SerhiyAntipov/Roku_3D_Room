// Меню налаштувань: пункти, навігація, зміна значень, форматування й (де)серіалізація для збереження між запусками. Чиста логіка, без SDK.

export type SettingValue = number | boolean | string;

export type MenuItem =
    | { key: string; label: string; type: "action" }
    | { key: string; label: string; type: "toggle"; def: boolean; persist?: boolean }
    | { key: string; label: string; type: "range"; def: number; min: number; max: number; step: number; persist?: boolean; decimals?: number }
    | { key: string; label: string; type: "choice"; def: string; choices: string[]; persist?: boolean };

export type MenuValues = Record<string, SettingValue>;

/** Наступний/попередній пункт по колу. */
export function moveSel(sel: number, dir: 1 | -1, n: number): number {
    return (sel + dir + n) % n;
}

const roundTo = (v: number, step: number): number => {
    const dec = Math.max(0, Math.ceil(-Math.log10(step)));
    return Number((Math.round(v / step) * step).toFixed(dec));
};

/** Нове значення пункту після Left (dir -1) / Right (dir 1). Дії й нечислові типи без змін, де це не має сенсу. */
export function adjustValue(item: MenuItem, value: SettingValue, dir: 1 | -1): SettingValue {
    if (item.type === "toggle") {
        return !value;
    }
    if (item.type === "range") {
        const cur = typeof value === "number" ? value : item.def;
        return Math.min(item.max, Math.max(item.min, roundTo(cur + dir * item.step, item.step)));
    }
    if (item.type === "choice") {
        const i = Math.max(0, item.choices.indexOf(String(value)));
        return item.choices[(i + dir + item.choices.length) % item.choices.length];
    }
    return value;
}

/** Текст значення для показу в меню. */
export function formatValue(item: MenuItem, value: SettingValue | undefined): string {
    if (item.type === "toggle") {
        return value ? "ON" : "OFF";
    }
    if (item.type === "range") {
        const v = typeof value === "number" ? value : item.def;
        return item.decimals !== undefined ? v.toFixed(item.decimals) : String(v);
    }
    if (item.type === "choice") {
        return String(value ?? item.def);
    }
    return "";
}

/** Значення за замовчуванням для всіх пунктів з даними. */
export function defaultValues(items: MenuItem[]): MenuValues {
    const out: MenuValues = {};
    for (const it of items) {
        if (it.type !== "action") {
            out[it.key] = it.def;
        }
    }
    return out;
}

/** Рядок для реєстру: лише persist-пункти (persist !== false). */
export function serializeSettings(items: MenuItem[], values: MenuValues): string {
    const out: MenuValues = {};
    for (const it of items) {
        if (it.type !== "action" && it.persist !== false && values[it.key] !== undefined) {
            out[it.key] = values[it.key];
        }
    }
    return JSON.stringify({ v: 1, values: out });
}

/** Читає збережене: перевіряє тип і межі, невідоме й зіпсоване замінює значенням за замовчуванням. */
export function parseSettings(items: MenuItem[], raw: string | null | undefined): MenuValues {
    const out = defaultValues(items);
    if (!raw) {
        return out;
    }
    let data: unknown;
    try {
        data = JSON.parse(raw);
    } catch {
        return out;
    }
    const vals = (data as { values?: Record<string, unknown> } | null)?.values;
    if (vals === undefined || vals === null || typeof vals !== "object") {
        return out;
    }
    for (const it of items) {
        if (it.type === "action" || it.persist === false) {
            continue;
        }
        const v = vals[it.key];
        if (it.type === "toggle" && typeof v === "boolean") {
            out[it.key] = v;
        } else if (it.type === "range" && typeof v === "number" && Number.isFinite(v)) {
            out[it.key] = Math.min(it.max, Math.max(it.min, roundTo(v, it.step)));
        } else if (it.type === "choice" && typeof v === "string" && it.choices.includes(v)) {
            out[it.key] = v;
        }
    }
    return out;
}

/** Блок меню: заголовок, стовпець і ключі пунктів. */
export interface MenuBlock {
    title: string;
    column: number;
    keys: string[];
}

export interface MenuGeometry {
    columnX: number[];
    columnW: number;
    top: number;
    headingH: number;
    rowH: number;
    blockGap: number;
}

export interface MenuLayout {
    /** Положення рядка кожного пункту (індекс = індекс у items). */
    rows: { x: number; y: number }[];
    headings: { title: string; x: number; y: number }[];
}

/**
 * Розкладка меню: блоки йдуть у своєму стовпці зверху вниз (заголовок, рядки, відступ). Порядок пунктів у items має збігатись із порядком блоків
 * (навігація Up/Down проходить їх по черзі): це перевіряється, інакше помилка.
 */
export function computeMenuLayout(items: MenuItem[], blocks: MenuBlock[], g: MenuGeometry): MenuLayout {
    const order = blocks.flatMap(b => b.keys);
    if (order.length !== items.length || order.some((k, i) => items[i].key !== k)) {
        throw new Error("MENU_ITEMS не збігається з порядком MENU_BLOCKS");
    }
    const rows: { x: number; y: number }[] = [];
    const headings: { title: string; x: number; y: number }[] = [];
    const yNext: number[] = g.columnX.map(() => g.top);
    for (const b of blocks) {
        const x = g.columnX[b.column];
        headings.push({ title: b.title, x, y: yNext[b.column] });
        let y = yNext[b.column] + g.headingH;
        for (let i = 0; i < b.keys.length; i++) {
            rows.push({ x, y });
            y += g.rowH;
        }
        yNext[b.column] = y + g.blockGap;
    }
    return { rows, headings };
}

/** Зміна значення кнопкою OK: toggle перемикається, choice наступний по колу, range додає крок і з максимуму повертається на мінімум. */
export function cycleValue(item: MenuItem, value: SettingValue): SettingValue {
    if (item.type === "range") {
        const cur = typeof value === "number" ? value : item.def;
        return cur >= item.max - 1e-9 ? item.min : adjustValue(item, cur, 1);
    }
    return adjustValue(item, value, 1);
}

/** Індекси пунктів по стовпцях (у порядку блоків і пунктів). */
export function menuColumns(items: MenuItem[], blocks: MenuBlock[]): number[][] {
    const cols: number[][] = [];
    let i = 0;
    for (const b of blocks) {
        while (cols.length <= b.column) {
            cols.push([]);
        }
        for (let k = 0; k < b.keys.length; k++, i++) {
            if (items[i]?.key !== b.keys[k]) {
                throw new Error("MENU_ITEMS не збігається з порядком MENU_BLOCKS");
            }
            cols[b.column].push(i);
        }
    }
    return cols;
}

/** Up/Down: у своєму стовпці на рядок вгору/вниз, по колу (з першого на останній і навпаки). */
export function moveRow(sel: number, dir: 1 | -1, columns: number[][]): number {
    const col = columns.find(c => c.includes(sel));
    if (col === undefined) {
        return sel;
    }
    return col[(col.indexOf(sel) + dir + col.length) % col.length];
}

/** Left/Right: у сусідній стовпець (по колу), на рядок, найближчий за висотою (rowY[i] = y пункту i). */
export function moveColumn(sel: number, dir: 1 | -1, columns: number[][], rowY: number[]): number {
    const ci = columns.findIndex(c => c.includes(sel));
    if (ci < 0 || columns.length < 2) {
        return sel;
    }
    const target = columns[(ci + dir + columns.length) % columns.length];
    let best = target[0];
    for (const i of target) {
        if (Math.abs(rowY[i] - rowY[sel]) < Math.abs(rowY[best] - rowY[sel])) {
            best = i;
        }
    }
    return best;
}
