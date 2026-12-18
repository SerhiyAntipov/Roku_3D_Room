// Автоприцілювання. Чиста логіка, без залежності від SDK.
// 1) aimAssistTurn: під час повороту приціл м'яко «підводиться» до ворога поблизу центру екрана (липкість: поворот сповільнюється біля цілі,
//    плюс легке підтягування до неї). Сила це вага weight 0..1 (0 вимикає) помножена на параметр ворога assist 0..1.
// 2) pickTarget: ціль для пострілу. Точне влучання: ворог під центром екрана в межах ширини тіла. Якщо точного нема, береться ворог у конусі допомоги
//    (maxAngleDeg * weight * assist від осі погляду, кут до краю тіла).

export interface AimTarget {
    x: number;
    z: number;
    /** Півширина тіла, світові одиниці. */
    half: number;
    /** Автоприцілювання для цього ворога: множник кута допомоги 0..1 (параметр типу ворога). */
    assist: number;
    alive: boolean;
}

export interface AutoAimConfig {
    enabled: boolean;
    /** Вага автоприцілювання 0..1: 0 вимикає, 1 найсильніше. Множить липкість, підтягування й конус допомоги при пострілі. */
    weight: number;
    /** Конус допомоги від осі погляду, градуси (при weight = 1 і assist = 1). */
    maxAngleDeg: number;
    /** Допомога діє лише на відстані не більшій за це, клітинки. */
    maxDist: number;
    /** Наскільки сповільнюється поворот у центрі конуса при weight = 1 (0..1). */
    frictionMax: number;
    /** Швидкість підтягування приціла до цілі в центрі конуса при weight = 1, градусів за секунду. */
    pullDegPerS: number;
}

/**
 * Повертає індекс цілі або -1. Спершу ворог під прицілом без допомоги (найближчий), інакше з допомогою: найменший кут, при рівності найближчий.
 * canSee(i): пряма видимість до цілі i (перевіряється лише для кандидатів).
 */
export function pickTarget(targets: AimTarget[], camX: number, camZ: number, yaw: number, cfg: AutoAimConfig, canSee: (i: number) => boolean, maxRange = Infinity): number {
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    let exact = -1;
    let exactZ = Infinity;
    let assisted = -1;
    let assistedAng = Infinity;
    let assistedZ = Infinity;
    for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (!t.alive) {
            continue;
        }
        const dx = t.x - camX;
        const dz = t.z - camZ;
        const zs = dx * sy + dz * cy;
        const xs = dx * cy - dz * sy;
        if (zs <= 0.1 || zs > maxRange) {
            continue;
        }
        if (Math.abs(xs) <= t.half) {
            if (zs < exactZ && canSee(i)) {
                exact = i;
                exactZ = zs;
            }
            continue;
        }
        if (cfg.enabled && cfg.weight > 0 && t.assist > 0 && zs <= cfg.maxDist) {
            const ang = Math.atan2(Math.abs(xs) - t.half, zs); // кут до краю тіла
            const limit = (cfg.maxAngleDeg * cfg.weight * t.assist * Math.PI) / 180;
            if (ang <= limit && (ang < assistedAng || (ang === assistedAng && zs < assistedZ)) && canSee(i)) {
                assisted = i;
                assistedAng = ang;
                assistedZ = zs;
            }
        }
    }
    return exact >= 0 ? exact : assisted;
}

/**
 * Зміна напряму погляду за кадр (радіани, + вправо) з автоприцілюванням. turnInput: -1 вліво, 0 нема повороту, +1 вправо; baseRate: швидкість повороту, рад/с.
 * Без повороту повертає 0 (приціл підводиться лише під час повороту). Ціль: найближчий до осі погляду живий ворог у конусі maxAngleDeg з прямою видимістю.
 * Біля цілі поворот сповільнюється (липкість) і додається підтягування до неї; ефект слабшає до краю конуса.
 */
export function aimAssistTurn(targets: AimTarget[], camX: number, camZ: number, yaw: number, turnInput: number, baseRate: number, dt: number, cfg: AutoAimConfig, canSee: (i: number) => boolean): number {
    const base = turnInput * baseRate * dt;
    if (turnInput === 0 || !cfg.enabled || cfg.weight <= 0) {
        return base;
    }
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    const cone = (cfg.maxAngleDeg * Math.PI) / 180;
    let bestAng = 0;
    let bestAbs = Infinity;
    let bestAssist = 0;
    for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (!t.alive || t.assist <= 0) {
            continue;
        }
        const dx = t.x - camX;
        const dz = t.z - camZ;
        const zs = dx * sy + dz * cy;
        if (zs <= 0.1 || zs > cfg.maxDist) {
            continue;
        }
        const ang = Math.atan2(dx * cy - dz * sy, zs);
        if (Math.abs(ang) <= cone && Math.abs(ang) < bestAbs && canSee(i)) {
            bestAng = ang;
            bestAbs = Math.abs(ang);
            bestAssist = t.assist;
        }
    }
    if (bestAbs === Infinity) {
        return base;
    }
    const k = cfg.weight * bestAssist * (1 - bestAbs / cone); // сила 0..1: найбільша в центрі конуса
    const pull = Math.min(bestAbs, k * ((cfg.pullDegPerS * Math.PI) / 180) * dt); // підтягування не перескакує ціль
    return base * (1 - cfg.frictionMax * k) + Math.sign(bestAng) * pull;
}
