// Детермінований тур камери по карті: ламана через точки, рух із постійною швидкістю, кут за напрямком із плавним
// проходом кутів. Поза (x, z, yaw) це чиста функція пройденого шляху, тож не залежить від частоти кадрів.
// Тур потрібен для повторюваних замірів і для демо; колізій у ньому нема, шлях має бути прокладений по центру проходів.

export interface Tour {
    /** Довжина одного кола (з поверненням до першої точки), комірки. */
    total: number;
    /** Точки кола (остання збігається з першою). */
    points: [number, number][];
    /** Довжини сегментів і сума до початку сегмента. */
    segLen: number[];
    segStart: number[];
    /** Поза на відстані s від початку (s береться за модулем кола). */
    poseAt(s: number): { x: number; z: number; yaw: number };
}

const smooth = (u: number): number => {
    const c = Math.min(1, Math.max(0, u));
    return c * c * (3 - 2 * c);
};

const angleDiff = (from: number, to: number): number => {
    let d = (to - from) % (2 * Math.PI);
    if (d > Math.PI) {
        d -= 2 * Math.PI;
    } else if (d < -Math.PI) {
        d += 2 * Math.PI;
    }
    return d;
};

/**
 * @param waypoints  точки шляху (x, z); коло замикається на першу
 * @param blend      половина довжини проходу кута, комірки: у межах blend від вершини кут плавно змінюється
 */
export function buildTour(waypoints: [number, number][], blend = 1.2): Tour {
    const pts: [number, number][] = [...waypoints, waypoints[0]];
    const segLen: number[] = [];
    const segStart: number[] = [];
    const heading: number[] = [];
    let total = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
        const dx = pts[i + 1][0] - pts[i][0];
        const dz = pts[i + 1][1] - pts[i][1];
        const len = Math.hypot(dx, dz);
        segLen.push(len);
        segStart.push(total);
        heading.push(Math.atan2(dx, dz)); // 0 = уздовж +z, додатний = вправо (як yaw у сцені)
        total += len;
    }
    const nSeg = segLen.length;
    const poseAt = (sRaw: number): { x: number; z: number; yaw: number } => {
        const s = ((sRaw % total) + total) % total;
        let k = 0;
        while (k + 1 < nSeg && segStart[k + 1] <= s) {
            k++;
        }
        const d = s - segStart[k];
        const t = segLen[k] === 0 ? 0 : d / segLen[k];
        const x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t;
        const z = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t;
        let yaw = heading[k];
        const w = Math.min(blend, segLen[k] / 2);
        if (d < w) {
            // початок сегмента: від попереднього напрямку до цього
            const prev = heading[(k + nSeg - 1) % nSeg];
            yaw = prev + angleDiff(prev, heading[k]) * smooth(0.5 + d / (2 * w));
        } else if (segLen[k] - d < w) {
            const next = heading[(k + 1) % nSeg];
            yaw = heading[k] + angleDiff(heading[k], next) * smooth(0.5 - (segLen[k] - d) / (2 * w));
        }
        return { x, z, yaw };
    };
    return { total, points: pts, segLen, segStart, poseAt };
}
