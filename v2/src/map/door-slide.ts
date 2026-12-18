// Зсув дверей убік у стіну (як у Wolfenstein 3D): панель їде вздовж площини дверей у напрямку +x (площина z = const) або +z (площина x = const).
// Видима частина грані дверей скорочується з боку, куди їде панель; текстура їде разом із панеллю, тому смуги зсуваються на слот.
// Зсув квантується в 1/Q кроках (Q = 16 = найтонший рівень смуг): тоді смуги рівня n зсуваються на ціле число слотів.

export const SLIDE_Q = 16;

/**
 * Бік грані: +1, якщо A грані лежить на «нижньому» кінці вздовж напрямку зсуву (+x або +z), -1, якщо на верхньому.
 * Обидві сторони дверей (грані з протилежними напрямками) зсуваються в один і той самий бік світу.
 */
export function slideSide(ax: number, az: number, bx: number, bz: number): 1 | -1 {
    const alongX = Math.abs(bz - az) < Math.abs(bx - ax);
    const dot = alongX ? bx - ax : bz - az;
    return dot >= 0 ? 1 : -1;
}

/** Кінці видимої частини грані дверей при зсуві q (0..SLIDE_Q): повертає [ax, az, bx, bz]. */
export function slideFaceEnds(ax: number, az: number, bx: number, bz: number, side: 1 | -1, q: number, out: number[] = [0, 0, 0, 0]): number[] {
    const p = q / SLIDE_Q;
    if (side === 1) {
        out[0] = ax + (bx - ax) * p;
        out[1] = az + (bz - az) * p;
        out[2] = bx;
        out[3] = bz;
    } else {
        out[0] = ax;
        out[1] = az;
        out[2] = ax + (bx - ax) * (1 - p);
        out[3] = az + (bz - az) * (1 - p);
    }
    return out;
}

/** Слот (позиція в грані, 0..n-1), де малюється смуга k на рівні з n смугами при зсуві q; -1, якщо смуга вже в стіні. */
export function slideSlot(k: number, n: number, side: 1 | -1, q: number): number {
    const m = Math.round((q * n) / SLIDE_Q);
    const j = k + side * m;
    return j < 0 || j >= n ? -1 : j;
}
