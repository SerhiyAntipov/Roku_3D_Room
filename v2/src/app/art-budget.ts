// Бюджет текстурної пам'яті Roku (замір 2026-12-19, doc/memory-plan.md):
//  - у пам'яті текстура займає align32(ширина) * align32(висота) * 4 байти (смуга 16x256 це як 32x256);
//  - фактична стеля зайнятої пам'яті ~53 МБ; текстури, на які посилається вузол (видимий чи прихований), НЕ витісняються;
//    знищений вузол або очищений uri відпускає текстуру (вона лишається в кеші й витісняється, коли треба місце);
//  - коли посилані текстури заповнюють стелю, нові завантаження падають (loadStatus=failed, порожньо в кадрі).
// Тут: формула, облік посилань за URL (одна текстура на URL), робочий бюджет і лічильник відмов завантаження.

export const TEXTURE_CEILING_BYTES = 53 * 1024 * 1024;
/** Робочий бюджет посиланих текстур: стеля мінус запас. */
export const BUDGET_BYTES = 48 * 1024 * 1024;

const align32 = (v: number): number => Math.ceil(v / 32) * 32;

/** Пам'ять однієї текстури на девайсі, байт. */
export const textureBytes = (width: number, height: number): number => align32(width) * align32(height) * 4;

export interface ArtItem {
    uri: string;
    width: number;
    height: number;
}

/**
 * Облік посилань: набори (екрани, групи артів) реєструють свої URL з розмірами; той самий URL у кількох наборах рахується один раз,
 * поки на нього посилається хоч один набір. Дає поточну суму посиланих текстур і список наборів для налагодження.
 */
export class ArtBudget {
    private readonly sets = new Map<string, ArtItem[]>();
    private readonly refs = new Map<string, { bytes: number; n: number }>();
    private failed = 0;

    constructor(readonly limit: number = BUDGET_BYTES) {}

    /** Набір змонтовано: його текстури посилані. Повторна реєстрація того самого id замінює набір. */
    mount(id: string, items: readonly ArtItem[]): void {
        this.unmount(id);
        this.sets.set(id, [...items]);
        for (const it of items) {
            const r = this.refs.get(it.uri);
            if (r) {
                r.n++;
            } else {
                this.refs.set(it.uri, { bytes: textureBytes(it.width, it.height), n: 1 });
            }
        }
    }

    /** Набір знищено: посилання знято (текстури стають кешем і витісняються при потребі). */
    unmount(id: string): void {
        const items = this.sets.get(id);
        if (!items) {
            return;
        }
        this.sets.delete(id);
        for (const it of items) {
            const r = this.refs.get(it.uri);
            if (r && --r.n === 0) {
                this.refs.delete(it.uri);
            }
        }
    }

    /** Сума посиланих текстур, байт. */
    total(): number {
        let sum = 0;
        for (const r of this.refs.values()) {
            sum += r.bytes;
        }
        return sum;
    }

    /** Скільки байт, якщо змонтувати ще набір (для перевірки перед монтажем). */
    totalWith(items: readonly ArtItem[]): number {
        const extra = new Set<string>();
        let sum = this.total();
        for (const it of items) {
            if (!this.refs.has(it.uri) && !extra.has(it.uri)) {
                extra.add(it.uri);
                sum += textureBytes(it.width, it.height);
            }
        }
        return sum;
    }

    fits(items: readonly ArtItem[]): boolean {
        return this.totalWith(items) <= this.limit;
    }

    overBudget(): boolean {
        return this.total() > this.limit;
    }

    /** По набору: id і байт (унікальні URL набору). */
    bySet(): { id: string; bytes: number }[] {
        return [...this.sets.entries()].map(([id, items]) => {
            const seen = new Set<string>();
            let bytes = 0;
            for (const it of items) {
                if (!seen.has(it.uri)) {
                    seen.add(it.uri);
                    bytes += textureBytes(it.width, it.height);
                }
            }
            return { id, bytes };
        });
    }

    /** Завантаження текстури впало (loadStatus=failed): ознака, що посилані текстури заповнили стелю. */
    noteFailed(): void {
        this.failed++;
    }

    failedCount(): number {
        return this.failed;
    }
}

/** Єдиний облік застосунку. */
export const artBudget = new ArtBudget();
