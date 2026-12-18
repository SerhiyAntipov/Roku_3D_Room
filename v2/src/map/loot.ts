// Здобич з тіла ворога (одноразово, коли гравець переступає тіло): завжди трохи патронів і з імовірністю малий приз. Чиста логіка.

export interface LootConfig {
    /** Скільки патронів завжди: [min, max] включно. */
    ammo: [number, number];
    /** Імовірність малого призу (0..1). */
    bonusChance: number;
    /** Вага й кількість монет; вага й лікування (очки здоров'я, при максимумі здоров'я приз замінюється монетами). */
    coins: { weight: number; count: [number, number] };
    health: { weight: number; heal: [number, number] };
}

export interface LootResult {
    ammo: number;
    coins: number;
    heal: number;
}

const randInt = (r: () => number, [lo, hi]: [number, number]): number => lo + Math.floor(r() * (hi - lo + 1));

/** Кидає здобич. healthFull: здоров'я вже максимальне (лікування неможливе). */
export function rollLoot(cfg: LootConfig, rand: () => number, healthFull: boolean): LootResult {
    const out: LootResult = { ammo: randInt(rand, cfg.ammo), coins: 0, heal: 0 };
    if (rand() < cfg.bonusChance) {
        const wHealth = healthFull ? 0 : cfg.health.weight;
        const total = cfg.coins.weight + wHealth;
        if (total > 0) {
            if (rand() * total < cfg.coins.weight) {
                out.coins = randInt(rand, cfg.coins.count);
            } else {
                out.heal = randInt(rand, cfg.health.heal);
            }
        }
    }
    return out;
}
