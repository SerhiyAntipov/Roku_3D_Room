// Вибір зброї гравця: перемикання по колу, автозаміна на ніж без патронів і повернення пістолета. Чиста логіка, без залежності від SDK.
//
// Правила:
//  - REV/FWD крутять зброю по колу. Зброя з патронами (або без потреби в них) стає поточною одразу.
//  - Порожня зброя показується тимчасово (emptyShowS) з повідомленням «немає набоїв»; повторне перемикання в цьому вікні веде далі повз неї,
//    без натискання рука повертається до поточної зброї. Повне коло (знову дійшли до поточної) теж лишає поточну.
//  - Коли в руці зброя з патронами, а патрони закінчились, стає ніж (autoKnife = true). Коли патрони з'являються й ніж був автоматичним,
//    повертається пістолет. Ніж, обраний вручну, при отриманні патронів не змінюється.

export interface WeaponState {
    /** Індекс зброї в руці. */
    current: number;
    /** Ніж стався автоматично через відсутність патронів. */
    autoKnife: boolean;
    /** Тимчасово показана порожня зброя (-1 нема) і час (с), до якого вона показується. */
    temp: number;
    tempUntil: number;
}

export const newWeaponState = (current = 0): WeaponState => ({ current, autoKnife: false, temp: -1, tempUntil: 0 });

export type CycleResult = "switched" | "empty" | "same";

/** Перемикання на наступну (dir = 1) чи попередню (-1) зброю по колу. hasAmmo(i): з зброї i можна стріляти зараз. */
export function cycleWeapon(st: WeaponState, dir: 1 | -1, n: number, hasAmmo: (i: number) => boolean, nowS: number, emptyShowS: number): CycleResult {
    const base = st.temp >= 0 ? st.temp : st.current;
    const cand = (base + dir + n) % n;
    if (cand === st.current) {
        st.temp = -1; // коло замкнулось: лишаємо поточну
        return "same";
    }
    if (hasAmmo(cand)) {
        st.current = cand;
        st.temp = -1;
        st.autoKnife = false; // ручний вибір
        return "switched";
    }
    st.temp = cand;
    st.tempUntil = nowS + emptyShowS;
    return "empty";
}

/** Знімає тимчасовий показ порожньої зброї, коли час вийшов; true, якщо зняли. */
export function expireTemp(st: WeaponState, nowS: number): boolean {
    if (st.temp >= 0 && nowS >= st.tempUntil) {
        st.temp = -1;
        return true;
    }
    return false;
}

/** Зброя з патронами, а їх нема: автоматично ніж. Повертає true, якщо замінили. */
export function autoKnifeIfEmpty(st: WeaponState, currentNeedsAmmo: boolean, ammo: number, knifeIdx: number): boolean {
    if (currentNeedsAmmo && ammo <= 0 && st.current !== knifeIdx) {
        st.current = knifeIdx;
        st.autoKnife = true;
        st.temp = -1;
        return true;
    }
    return false;
}

/** Ніж був автоматичним і патрони з'явились: повертаємо пістолет. Ручний ніж не чіпаємо. */
export function pistolBackIfAmmo(st: WeaponState, ammo: number, pistolIdx: number): boolean {
    if (st.autoKnife && ammo > 0) {
        st.current = pistolIdx;
        st.autoKnife = false;
        st.temp = -1;
        return true;
    }
    return false;
}
