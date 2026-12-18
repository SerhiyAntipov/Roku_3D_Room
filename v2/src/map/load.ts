// Завантаження карти з CDN: fetch, розбір JSON (без винятків назовні), компіляція й перевірка.
// Чистий TypeScript: функція fetch передається ззовні (на пристрої глобальний `fetch`, у тестах підробка).

import { compileMap } from "./compile";
import type { CompiledMap, MapIssue, MapJson } from "./types";

export interface FetchResponseLike {
    status: number;
    ok: boolean;
    text(): Promise<string>;
}
export type FetchLike = (url: string) => Promise<FetchResponseLike>;

export interface LoadResult {
    /** Є лише якщо завантажено й карта без помилок. */
    map?: CompiledMap;
    /** Причина невдачі (мережа, статус, не JSON, помилки перевірки), коротко. */
    error?: string;
    issues: MapIssue[];
}

/** Завантажує, розбирає й компілює карту. Ніколи не кидає виняток: помилка повертається в `error`. */
export async function loadMap(url: string, knownTextures: string[], fetchFn: FetchLike, timeoutMs = 8000, knownItems?: string[], knownEnemies?: string[]): Promise<LoadResult> {
    let text: string;
    try {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`таймаут ${timeoutMs} мс`)), timeoutMs);
        });
        try {
            const res = await Promise.race([fetchFn(url), timeout]);
            if (!res.ok) {
                return { error: `HTTP ${res.status}`, issues: [] };
            }
            text = await Promise.race([res.text(), timeout]);
        } finally {
            if (timer !== undefined) {
                clearTimeout(timer);
            }
        }
    } catch (e) {
        return { error: `мережа: ${e instanceof Error ? e.message : String(e)}`, issues: [] };
    }
    let json: unknown;
    try {
        json = JSON.parse(text);
    } catch {
        return { error: "відповідь не є JSON", issues: [] };
    }
    if (typeof json !== "object" || json === null || !Array.isArray((json as MapJson).levels) || typeof (json as MapJson).legend !== "object") {
        return { error: "JSON не схожий на карту (немає levels / legend)", issues: [] };
    }
    const res = compileMap(json as MapJson, { knownTextures, knownItems, knownEnemies });
    if (res.map === undefined) {
        const first = res.issues.find(i => i.severity === "error");
        return { error: `карта некоректна: ${first?.message ?? "невідома помилка"}`, issues: res.issues };
    }
    return { map: res.map, issues: res.issues };
}
