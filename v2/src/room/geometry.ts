import { GRID_STEP, ROOM_HALF_X, ROOM_HALF_Y, ROOM_HALF_Z, WALL_STEP } from "../constants";

export type Vec3 = [number, number, number];
export type Line3 = [Vec3, Vec3];

const EPS = 0.001;

/** Будує каркас кімнати так само, як BuildRoom() у v1: підлога/стеля, вертикалі стін, три колони. */
export function buildRoom(): Line3[] {
    const lines: Line3[] = [];
    const hx = ROOM_HALF_X;
    const hy = ROOM_HALF_Y;
    const hz = ROOM_HALF_Z;

    for (const yy of [-hy, hy]) {
        for (let z = -hz; z <= hz + EPS; z += GRID_STEP) {
            lines.push([[-hx, yy, z], [hx, yy, z]]);
        }
        for (let x = -hx; x <= hx + EPS; x += GRID_STEP) {
            lines.push([[x, yy, -hz], [x, yy, hz]]);
        }
    }

    for (let z = -hz; z <= hz + EPS; z += WALL_STEP) {
        lines.push([[-hx, -hy, z], [-hx, hy, z]]);
        lines.push([[hx, -hy, z], [hx, hy, z]]);
    }
    for (let x = -hx; x <= hx + EPS; x += WALL_STEP) {
        lines.push([[x, -hy, -hz], [x, hy, -hz]]);
        lines.push([[x, -hy, hz], [x, hy, hz]]);
    }

    addColumn(lines, -2.5, 6, 0.4, hy);
    addColumn(lines, 2, -4, 0.4, hy);
    addColumn(lines, 0, 1, 0.4, hy);

    return lines;
}

function addColumn(lines: Line3[], cx: number, cz: number, r: number, hy: number): void {
    const x0 = cx - r;
    const x1 = cx + r;
    const z0 = cz - r;
    const z1 = cz + r;
    const y0 = -hy;
    const y1 = hy;
    lines.push([[x0, y0, z0], [x0, y1, z0]]);
    lines.push([[x1, y0, z0], [x1, y1, z0]]);
    lines.push([[x1, y0, z1], [x1, y1, z1]]);
    lines.push([[x0, y0, z1], [x0, y1, z1]]);
    for (const yy of [y0, y1]) {
        lines.push([[x0, yy, z0], [x1, yy, z0]]);
        lines.push([[x1, yy, z0], [x1, yy, z1]]);
        lines.push([[x1, yy, z1], [x0, yy, z1]]);
        lines.push([[x0, yy, z1], [x0, yy, z0]]);
    }
}
