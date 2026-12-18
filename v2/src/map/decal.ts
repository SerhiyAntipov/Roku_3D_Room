// Предмет, що лежить на підлозі (труп, пляма): проєкція прямокутника підлоги на екран.
// Ширина пропорційна 1/z, а висота (глибина по підлозі) стискається сильніше, 1/z², тому лежачий предмет виглядає розпластаним на підлозі,
// а не стоячою картинкою. Камера на висоті camH над підлогою; чиста функція без залежності від SDK.

export interface DecalRect {
    left: number;
    width: number;
    top: number;
    height: number;
}

/**
 * @param zs     глибина центру предмета вздовж погляду (z у просторі камери)
 * @param sxc    екранний x центру
 * @param width  ширина предмета у світових одиницях
 * @param depth  глибина предмета по підлозі (вздовж погляду) у світових одиницях
 * @param camH   висота камери над підлогою
 * @param fov    фокус у пікселях
 * @param cy     екранний y горизонту
 * @param near   найближча допустима глибина (площина відсікання)
 */
export function floorDecalRect(zs: number, sxc: number, width: number, depth: number, camH: number, fov: number, cy: number, near: number): DecalRect {
    const yNear = cy + (fov * camH) / Math.max(near + 0.01, zs - depth / 2);
    const yFar = cy + (fov * camH) / (zs + depth / 2);
    const w = (fov * width) / zs;
    return { left: sxc - w / 2, width: w, top: yFar, height: Math.max(1, yNear - yFar) };
}
