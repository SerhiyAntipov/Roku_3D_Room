// Тимчасовий екран-заглушка «вибір гри»: потрібен для перевірки, що гру можна знищити й змонтувати знову (К0). Замінить справжній екран вибору гри.

import { LOADING_ART } from "../components/loading-screen";
import { STATUS_BAR } from "../config/hud";
import type { ScreenHost } from "./screen-host";

import { onCleanup } from "@roku-sdk/solid";

export const StubScreen = (props: { host: ScreenHost; onStart: () => void; onDev?: () => void }) => {
    const off = props.host.register({
        onKey: e => {
            if (e.key === "OK" && e.press) {
                props.onStart();
            } else if ((e.key === "options" || e.key === "info") && e.press) {
                props.onDev?.(); // dev-екран заміру пам'яті
            }
        },
        claimed: () => ["OK", "options", "info"]
    });
    onCleanup(off);
    const font = (size: number) => <font uri={STATUS_BAR.font} size={size} />;
    return (
        <group id="stub-screen">
            <poster loadSync uri={LOADING_ART.frameBg} width={1280} height={720} loadDisplayMode="scaleToFill" />
            <label font={font(84)} color="0xFFFFFFFF" text="SELECT GAME" horizAlign="center" translation={[0, 250]} width={1280} height={110} />
            <label font={font(40)} color="0xFFFFFFCC" text="(stub) press OK to start Retro Combat" horizAlign="center" translation={[0, 380]} width={1280} height={60} />
        </group>
    );
};
