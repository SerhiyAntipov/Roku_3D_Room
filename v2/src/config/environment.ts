// Підлога й стеля: дві статичні площини з градієнтом (текстури tools/gen_floor_ceiling.py), колір задає blendColor.
// Одна палітра на весь рівень (ENV.base); зона (простір, заданий точкою на карті) може мати власний колір підлоги й стелі.
// Колір міняється лише при переході камери в іншу зону, на кадр нічого не пишеться. Яскравість множиться станом ліхтарика.
// Для карти просто неба: ceilingEnabled = false (тоді за стінами видно фон сцени, сюди підключатиметься спрайт неба).

export interface Tint {
    floor: string;
    ceiling: string;
}

export interface ZoneTint {
    /** Точка (x, z) у світових координатах усередині зони (простору); простір визначається розрізом карти. */
    at: [number, number];
    /** Що перевизначити; не задане лишається базовим. */
    floor?: string;
    ceiling?: string;
    note?: string;
}

export const ENV = {
    /** false: стелі нема (відкритий простір). */
    ceilingEnabled: true,
    floorTexture: "textures/env/floor_grad_4x360.webp",
    ceilingTexture: "textures/env/ceiling_grad_4x360.webp",
    /** Базова палітра для всього рівня (0xRRGGBBAA, градієнт множиться на цей колір). Стеля темно-сіра. */
    base: { floor: "0x8F8068FF", ceiling: "0x484850FF" } as Tint,
    /** Зони з власним кольором, за назвою карти. */
    zones: {
        bunker1: [{ at: [21.5, 17.5], floor: "0x5E7A8CFF", note: "центральний зал з колонами: холодна сіро-блакитна підлога" }] as ZoneTint[]
    } as Record<string, ZoneTint[]>,
    /** Ліхтарик: множник яскравості підлоги й стелі. За замовчуванням вимкнений (нинішній вигляд); вмикатиметься з меню (`*` на пульті). */
    flashlight: { on: false, brightnessOff: 1.0, brightnessOn: 1.35 }
};

/** Множить RGB кольору 0xRRGGBBAA на k (обмежено 0..255), альфа лишається. */
export function scaleTint(hex: string, k: number): string {
    const v = parseInt(hex.slice(2), 16);
    const r = Math.min(255, Math.max(0, Math.round(((v >>> 24) & 255) * k)));
    const g = Math.min(255, Math.max(0, Math.round(((v >>> 16) & 255) * k)));
    const b = Math.min(255, Math.max(0, Math.round(((v >>> 8) & 255) * k)));
    const a = v & 255;
    const h = (n: number): string => n.toString(16).toUpperCase().padStart(2, "0");
    return `0x${h(r)}${h(g)}${h(b)}${h(a)}`;
}

/** Підсумковий тон підлоги й стелі: база, поверх неї зона, потім яскравість за ліхтариком. */
export function resolveTint(zone: ZoneTint | undefined, flashlightOn: boolean): Tint {
    const k = flashlightOn ? ENV.flashlight.brightnessOn : ENV.flashlight.brightnessOff;
    return {
        floor: scaleTint(zone?.floor ?? ENV.base.floor, k),
        ceiling: scaleTint(zone?.ceiling ?? ENV.base.ceiling, k)
    };
}
