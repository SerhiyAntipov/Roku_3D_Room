// DEV-екран: замір поведінки текстурного кешу Roku (які текстури витісняються при тиску). Відкривається з заглушки вибору гри клавішею Info (*).
// Кроки (OK): 0 V видимі, 1 H приховані (visible=false), 2 R змонтувати й знищити, 3 U очистити uri (вузол лишається), далі P-пачки тиску по 10 текстур.
// Info: показати групу H (замір перезавантаження). Left: вихід. Керується скриптом (ECP) і знімками r2d2_bitmaps; див. doc/memory-plan.md.

import { createSignal, For, onCleanup, Show } from "@roku-sdk/solid";

import { ASSET_VERSION, THEME_URL } from "../../constants";
import { STATUS_BAR } from "../../config/hud";
import type { ScreenHost } from "../screen-host";

interface Group {
    id: string;
    uris: string[];
    visible: boolean;
    uriOn: boolean;
}

// Те саме зображення (панель HUD 1280x142, у пам'яті ~0,8 МБ) під різними URL: кожен URL це окрема текстура в кеші.
const uriOf = (g: string, i: number): string => `${THEME_URL}textures/hud/status_bar_1280x142.webp?mt=${g}${i}&v=${ASSET_VERSION}`;
const GROUP_SIZE = 12;
const PRESSURE_SIZE = 10;

export const MemTestScreen = (props: { host: ScreenHost; onExit: () => void }) => {
    const [groups, setGroups] = createSignal<Group[]>([]);
    const [info, setInfo] = createSignal("memtest: OK = next step, Info = show H, Left = exit");
    let step = 0;
    let pressure = 0;
    const ready: Record<string, number> = {};
    const t0: Record<string, number> = {};

    const update = (id: string, fn: (g: Group) => Group): void => {
        setGroups(gs => gs.map(g => (g.id === id ? fn(g) : g)));
    };
    const add = (g: Group): void => {
        t0[g.id] = Date.now();
        ready[g.id] = 0;
        setGroups(gs => [...gs, g]);
    };
    const onStatus = (g: Group, st: string): void => {
        if (st === "ready") {
            ready[g.id] = (ready[g.id] ?? 0) + 1;
            if (ready[g.id] === g.uris.length) {
                console.log(`[memtest] group ${g.id} ready ${ready[g.id]}/${g.uris.length} за ${Date.now() - t0[g.id]} мс`);
                if (g.id === "R") {
                    setGroups(gs => gs.filter(x => x.id !== "R")); // знищити вузли: посилань на текстури нема
                    console.log("[memtest] R: вузли знищено");
                } else if (g.id === "U") {
                    update("U", x => ({ ...x, uriOn: false })); // очистити uri, вузли лишаються
                    console.log("[memtest] U: uri очищено");
                }
            }
        } else if (st === "failed") {
            console.log(`[memtest] ${g.id} loadStatus=failed`);
        }
    };

    const next = (): void => {
        if (step === 0) {
            add({ id: "V", uris: Array.from({ length: GROUP_SIZE }, (_, i) => uriOf("V", i)), visible: true, uriOn: true });
        } else if (step === 1) {
            add({ id: "H", uris: Array.from({ length: GROUP_SIZE }, (_, i) => uriOf("H", i)), visible: false, uriOn: true });
        } else if (step === 2) {
            add({ id: "R", uris: Array.from({ length: GROUP_SIZE }, (_, i) => uriOf("R", i)), visible: true, uriOn: true });
        } else if (step === 3) {
            add({ id: "U", uris: Array.from({ length: GROUP_SIZE }, (_, i) => uriOf("U", i)), visible: true, uriOn: true });
        } else {
            pressure++;
            add({ id: `P${pressure}`, uris: Array.from({ length: PRESSURE_SIZE }, (_, i) => uriOf(`P${pressure}_`, i)), visible: true, uriOn: true });
        }
        step++;
        setInfo(`memtest step ${step} done`);
        console.log(`[memtest] step ${step}`);
    };
    // Формати: чи дає 8-бітне сіре PNG або PNG із палітрою менше пам'яті, ніж RGB (замір r2d2_bitmaps: bpp і size)
    const addFormats = (): void => {
        const mk = (id: string, file: string): Group => ({ id, uris: Array.from({ length: 4 }, (_, i) => `${THEME_URL}textures/hud/${file}?mt=${id}${i}&v=${ASSET_VERSION}`), visible: true, uriOn: true });
        add(mk("G", "memtest_gray_1280x142.png"));
        add(mk("Q", "memtest_pal_1280x142.png"));
        add(mk("W", "memtest_rgb_1280x142.png"));
        console.log("[memtest] formats G(gray8) Q(palette) W(rgb) added");
    };
    const showHidden = (): void => {
        t0.Hshow = Date.now();
        ready.Hshow = 0;
        update("H", g => ({ ...g, visible: true }));
        console.log("[memtest] H показано");
    };

    onCleanup(
        props.host.register({
            onKey: e => {
                if (!e.press) {
                    return;
                }
                if (e.key === "OK") {
                    next();
                } else if (e.key === "options" || e.key === "info") {
                    showHidden();
                } else if (e.key === "left") {
                    props.onExit();
                } else if (e.key === "right") {
                    addFormats();
                }
            },
            claimed: () => ["OK", "options", "info", "left", "right"]
        })
    );

    const font = <font uri={STATUS_BAR.font} size={36} />;
    return (
        <group id="memtest-screen">
            <rectangle color="0x102040FF" width={1280} height={720} />
            <label font={font} color="0xFFFFFFFF" text={info()} translation={[40, 30]} width={1200} height={50} />
            <For each={groups()}>
                {(g, gi) => (
                    <For each={g.uris}>
                        {(u, i) => (
                            <Show when={g.uriOn} fallback={<poster width={64} height={8} translation={[40 + i() * 70, 100 + gi() * 14]} uri="" />}>
                                <poster
                                    uri={u}
                                    width={64}
                                    height={8}
                                    visible={g.visible}
                                    loadDisplayMode="scaleToFill"
                                    translation={[40 + i() * 70, 100 + gi() * 14]}
                                    onLoadStatus={(st: string) => {
                                        if (g.id === "H" && ready.Hshow !== undefined && g.visible && st === "ready") {
                                            ready.Hshow++;
                                            if (ready.Hshow === g.uris.length) {
                                                console.log(`[memtest] H після показу ready ${ready.Hshow}/${g.uris.length} за ${Date.now() - (t0.Hshow ?? 0)} мс`);
                                            }
                                        }
                                        onStatus(g, st);
                                    }}
                                />
                            </Show>
                        )}
                    </For>
                )}
            </For>
        </group>
    );
};
