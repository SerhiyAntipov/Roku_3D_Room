// Нижня панель стану (арт 1280x142, textures/hud/status_bar_1280x142.webp): центри полів значень у пікселях арту.
// Шрифт значень: Bebas Neue Bold (pkg:/fonts/BebasNeue-Bold.ttf), підібраний під написи на арті.

export const STATUS_BAR = {
    uri: "textures/hud/status_bar_1280x142.webp",
    width: 1280,
    height: 142,
    font: "pkg:/fonts/BebasNeue-Bold.ttf",
    fontSize: 44,
    valueTop: 77, // верх тексту значень від верху панелі
    color: "0xFFFFFFFF",
    lowHpColor: "0xFFFF5050",
    lowHp: 30,
    /** Центр і ширина поля кожного значення. */
    fields: {
        floor: { cx: 343, w: 80 },
        score: { cx: 452, w: 138 },
        lives: { cx: 558, w: 74 },
        health: { cx: 726, w: 89 },
        ammo: { cx: 814, w: 86 }
    }
};

/** Хрестовина прицілу в центрі екрана: вкл/викл (зараз вимкнена: мушка пістолета стоїть під центром екрана). */
export const CROSSHAIR = { enabled: false };

/** Фонова музика (tools/gen_music.py --out ....wav, 22 кГц): WAV на CDN, грає SoundEffect з повтором. */
export const MUSIC = { uri: "audio/theme_bunker.wav", volume: 40, enabledByDefault: true };
