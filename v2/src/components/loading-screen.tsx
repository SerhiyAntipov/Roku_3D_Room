/**
 * Екран завантаження (за зразком crazino-typescript/src/models/gameLoading/RoomAsset_Loader.tsx): тло-рамка, панель із назвою, смуга прогресу й відсоток.
 * Арт лежить у ПАКЕТІ застосунку (pkg:/arts/loading/, tools/import_ui_art.py) і вантажиться синхронно (loadSync): екран з'являється цілим, а не шматками.
 * Смуга це ОДНА картинка заливки в групі з clippingRect на ширину прогресу (без нарізання). Поки екран не потрібен, картинки прибрані зі сцени (Show).
 */
import { Show } from "@roku-sdk/solid";

import { STATUS_BAR } from "../config/hud";

const ART = "pkg:/arts/loading/";
export const LOADING_ART = { frameBg: `${ART}frame_bg.webp`, titlePanel: `${ART}title_panel.webp`, barFrame: `${ART}bar_frame.webp`, barFill: `${ART}bar_fill.webp` };

const SCREEN_W = 1280;
const SCALE = 2.4; // масштаб рамки смуги (260x60 у файлі)
const BAR_W = Math.round(260 * SCALE);
const BAR_H = Math.round(60 * SCALE);
const BAR_X = Math.round((SCREEN_W - BAR_W) / 2);
const BAR_Y = 390;
const WIN_X = BAR_X + Math.round(15 * SCALE); // вікно рамки: 15,15 .. 246,45 у файлі
const WIN_Y = BAR_Y + Math.round(15 * SCALE);
const WIN_W = Math.round(231 * SCALE);
const WIN_H = Math.round(30 * SCALE);
const TITLE_SCALE = 2.8;
const TITLE_W = Math.round(241 * TITLE_SCALE);
const TITLE_H = Math.round(41 * TITLE_SCALE);

interface LoadingScreenProps {
    /** 0..100. */
    percent: number;
    visible: boolean;
    title: string;
    /** Рядок над смугою, лише коли щось пішло не так. */
    errorText?: string;
    /** Підказка під смугою після завершення («PRESS OK»). */
    prompt?: string;
}

const font = (size: number) => <font uri={STATUS_BAR.font} size={size} />;

export function LoadingScreen(props: LoadingScreenProps) {
    const p = (): number => Math.max(0, Math.min(100, Math.floor(props.percent)));
    return (
        <group id="loading-screen">
            <Show when={props.visible}>
                <group id="loading-visuals">
                    <poster loadSync uri={LOADING_ART.frameBg} width={SCREEN_W} height={720} loadDisplayMode="scaleToFill" />
                    <poster loadSync uri={LOADING_ART.titlePanel} width={TITLE_W} height={TITLE_H} translation={[Math.round((SCREEN_W - TITLE_W) / 2), 150]} loadDisplayMode="scaleToFill" />
                    <label font={font(84)} color="0xFFFFFFFF" text={props.title} horizAlign="center" translation={[0, 156]} width={SCREEN_W} height={110} />
                    {/* заливка: одна картинка, обрізана групою до ширини прогресу */}
                    <group translation={[WIN_X, WIN_Y]} clippingRect={[0, 0, (WIN_W * p()) / 100, WIN_H]}>
                        <poster loadSync uri={LOADING_ART.barFill} width={WIN_W} height={WIN_H} loadDisplayMode="scaleToFill" />
                    </group>
                    <poster loadSync uri={LOADING_ART.barFrame} width={BAR_W} height={BAR_H} translation={[BAR_X, BAR_Y]} loadDisplayMode="scaleToFill" />
                    <label font={font(46)} color="0x001040FF" text={`${p()}%`} horizAlign="center" vertAlign="center" translation={[BAR_X, WIN_Y + 3]} width={BAR_W} height={WIN_H} />
                    <label font={font(46)} color="0xFFFFFFFF" text={`${p()}%`} horizAlign="center" vertAlign="center" translation={[BAR_X, WIN_Y]} width={BAR_W} height={WIN_H} />
                    <Show when={props.prompt}>
                        <label font={font(52)} color="0xFFFFFFFF" text={props.prompt ?? ""} horizAlign="center" translation={[0, BAR_Y + BAR_H + 24]} width={SCREEN_W} height={70} />
                    </Show>
                    <Show when={props.errorText}>
                        <label font={font(34)} color="0xFFFF8080" text={props.errorText ?? ""} horizAlign="center" translation={[0, BAR_Y - 60]} width={SCREEN_W} height={44} />
                    </Show>
                </group>
            </Show>
        </group>
    );
}
