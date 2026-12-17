import { FOV, NEAR_PLANE, SCREEN_HEIGHT, SCREEN_WIDTH } from "../constants";
import type { Line3 } from "./geometry";

export interface Segment {
    /** Початок відрізка на екрані (піксельні координати 1920x1080). */
    x: number;
    y: number;
    /** Довжина відрізка. */
    w: number;
    /** Кут повороту в радіанах (додатний = проти годинникової стрілки). */
    r: number;
    visible: boolean;
}

export const HIDDEN: Segment = { x: 0, y: 0, w: 0, r: 0, visible: false };

const CX = SCREEN_WIDTH / 2;
const CY = SCREEN_HEIGHT / 2;

/**
 * Проєктує лінію у екран, як DrawWire() у v1: yaw, потім pitch, відсікання за near plane,
 * перспективна проєкція.
 */
export function projectLine(line: Line3, cosYaw: number, sinYaw: number, cosPitch: number, sinPitch: number): Segment {
    const [a, b] = line;

    let ax = a[0] * cosYaw - a[2] * sinYaw;
    const az1 = a[0] * sinYaw + a[2] * cosYaw;
    let ay = a[1] * cosPitch - az1 * sinPitch;
    let az = a[1] * sinPitch + az1 * cosPitch;

    let bx = b[0] * cosYaw - b[2] * sinYaw;
    const bz1 = b[0] * sinYaw + b[2] * cosYaw;
    let by = b[1] * cosPitch - bz1 * sinPitch;
    let bz = b[1] * sinPitch + bz1 * cosPitch;

    if (az < NEAR_PLANE && bz < NEAR_PLANE) {
        return HIDDEN;
    }
    if (az < NEAR_PLANE) {
        const t = (NEAR_PLANE - az) / (bz - az);
        ax += (bx - ax) * t;
        ay += (by - ay) * t;
        az = NEAR_PLANE;
    } else if (bz < NEAR_PLANE) {
        const t = (NEAR_PLANE - bz) / (az - bz);
        bx += (ax - bx) * t;
        by += (ay - by) * t;
        bz = NEAR_PLANE;
    }

    const x1 = CX + (ax / az) * FOV;
    const y1 = CY - (ay / az) * FOV;
    const x2 = CX + (bx / bz) * FOV;
    const y2 = CY - (by / bz) * FOV;
    const dx = x2 - x1;
    const dy = y2 - y1;

    // Відсікання: лінії повністю поза екраном або коротші за піксель не оновлюємо (їх не видно).
    if (
        (x1 < 0 && x2 < 0) ||
        (x1 > SCREEN_WIDTH && x2 > SCREEN_WIDTH) ||
        (y1 < 0 && y2 < 0) ||
        (y1 > SCREEN_HEIGHT && y2 > SCREEN_HEIGHT) ||
        dx * dx + dy * dy < 1
    ) {
        return HIDDEN;
    }

    return { x: x1, y: y1, w: Math.sqrt(dx * dx + dy * dy), r: -Math.atan2(dy, dx), visible: true };
}
