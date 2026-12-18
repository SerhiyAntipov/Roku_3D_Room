// Предмети (призи, бонуси): розміри, текстури, погойдування. Тип у карті (items[].type) = ключ тут.
// Спрайти 128x128 (items/<тип>_128.webp), смуги 4x32 px (items/strips/<тип>_128_w32/<тип>_128_stripNN.webp), тінь shadow_128x64.webp.
// Спрайти малюються білбордом: завжди обличчям до камери, низ на підлозі, видима частина обрізається по межі ближньої грані.

export interface ItemType {
    /** Назва для повідомлень. */
    label: string;
    /** Ширина й висота спрайта у світових одиницях (клітинка = 1). */
    width: number;
    height: number;
    /** Висота над підлогою, одиниці; погойдування вгору-вниз (амплітуда, період у с). */
    lift: number;
    bobAmp: number;
    bobPeriodS: number;
    /** true: підбирається сам, коли камера проходить ближче AUTO_PICKUP_RANGE; false: лише кнопкою Replay. */
    autoPickup: boolean;
    /** Очки за підбір. */
    score: number;
}

export const ITEM_TYPES: Record<string, ItemType> = {
    coin: { label: "монета", width: 0.42, height: 0.42, lift: 0.04, bobAmp: 0.05, bobPeriodS: 2.2, autoPickup: true, score: 10 },
    ammo: { label: "патрони", width: 0.5, height: 0.5, lift: 0, bobAmp: 0, bobPeriodS: 1, autoPickup: true, score: 0 },
    medkit: { label: "аптечка", width: 0.5, height: 0.5, lift: 0, bobAmp: 0, bobPeriodS: 1, autoPickup: true, score: 0 },
    gem: { label: "кристал", width: 0.42, height: 0.42, lift: 0.06, bobAmp: 0.06, bobPeriodS: 1.8, autoPickup: true, score: 100 }
};

export const KNOWN_ITEMS = Object.keys(ITEM_TYPES);

/** Радіус автопідбору (комірки) від камери до центра предмета. */
export const AUTO_PICKUP_RANGE = 0.6;
export const ITEM_STRIPS = 4; // смуг на спрайт
export const ITEM_SLOTS_PER_TYPE = 4; // скільки призів одного типу можна показати одночасно
export const ITEM_MAX_DIST = 30; // далі цієї відстані призи не показуються
export const ITEM_SHADOW = { texture: "textures/items/shadow_128x64.webp", widthFactor: 1.25, depthFactor: 0.9 };
