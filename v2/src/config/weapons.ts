// Зброя гравця від першої особи: кадри (textures/weapons/<id>_<N>.webp, tools/import_weapon_sheet.py), таймлайн атаки, урон, дальність.
// Перемикання по колу REV/FWD, правила автозаміни на ніж: map/weapon-logic.ts. Порядок у WEAPONS це порядок кола.

import { ENEMY_MIN_DIST } from "./enemies";

/** Запас дальності ножа понад мінімальну відстань до ворога (клітинки): ніж дістає ворога, що стоїть упритул. */
export const KNIFE_REACH_MARGIN = 0.25;

export interface WeaponDef {
    id: string;
    label: string;
    /** Потрібні патрони (пістолет) чи ні (ніж). */
    needsAmmo: boolean;
    /** Розмір кадру в файлі, px. */
    frameW: number;
    frameH: number;
    /** Кадр у спокої. */
    idleFrame: number;
    /** x (px у файлі кадру) точки, що має стояти під центром екрана (мушка пістолета); undefined = центр кадру. Виміряно по верхніх металевих пікселях кадру спокою. */
    sightX?: number;
    /** Атака: кадр і тривалість, с; сума це темп (наступна атака можлива після завершення). */
    attack: [number, number][];
    /** Коли в атаці завдається урон (с від початку). */
    hitAtS: number;
    damage: number;
    /** Дальність, клітинки (ближній бій); undefined = без обмеження. */
    rangeCells?: number;
    /** Подія звуку з SFX (config/sounds.ts) на початку атаки і спалах екрана. */
    sfx: string;
    flash: boolean;
    /** Повідомлення при влучанні за замовчуванням. */
    actionLabel: string;
}

export const WEAPONS: WeaponDef[] = [
    {
        id: "pistol",
        label: "Pistol",
        needsAmmo: true,
        frameW: 132,
        frameH: 189,
        idleFrame: 0,
        sightX: 61.5,
        attack: [[2, 0.07], [3, 0.07], [4, 0.08], [5, 0.08], [6, 0.08], [7, 0.08], [8, 0.07], [9, 0.07]],
        hitAtS: 0,
        damage: 1,
        sfx: "shoot",
        flash: true,
        actionLabel: "Shot"
    },
    {
        id: "knife",
        label: "Knife",
        needsAmmo: false,
        frameW: 135,
        frameH: 189,
        idleFrame: 0,
        attack: [[2, 0.09], [3, 0.07], [4, 0.07], [5, 0.09], [6, 0.09], [7, 0.09]],
        hitAtS: 0.16,
        damage: 2,
        rangeCells: ENEMY_MIN_DIST + KNIFE_REACH_MARGIN, // прив'язано до мінімальної відстані до ворога (ENEMY_MIN_DIST = 1.25), інакше ніж не дістає
        sfx: "knife",
        flash: false,
        actionLabel: "Strike"
    }
];

export const PISTOL_IDX = WEAPONS.findIndex(w => w.id === "pistol");
export const KNIFE_IDX = WEAPONS.findIndex(w => w.id === "knife");

/** Вигляд: масштаб кадру, нижній край (під панеллю стану), додатковий зсув по x (px, + вправо; точка sightX зброї стоїть під центром екрана), погойдування при ході, швидкість зміни зброї. */
export const WEAPON_VIEW = {
    scale: 1.6,
    bottomY: 596,
    offsetX: 0,
    bobX: 7,
    bobY: 5,
    bobSpeed: 9, // рад/с
    switchS: 0.12, // час опускання (і піднімання) при зміні зброї
    emptyShowS: 0.7 // скільки показується порожня зброя при перемиканні (0.5-1 с)
};

export const WEAPON_BASE = "textures/weapons/";
