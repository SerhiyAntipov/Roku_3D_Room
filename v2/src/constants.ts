// Константи проєкту v2 (TypeScript, RSG 2.0 SDK).
// Зразок структури: doc/constants.brs. Секрети сюди не переносимо.

export const APP_BUILD = "0.1.0";

// --- Середовища: залишити активним один ---
// LOCAL (XAMPP, Apache на ПК 192.168.0.100)
export const ARTS_BASE_URL = "http://192.168.0.100/cdn/v_1_0_1_3D_Room/";
// CDN
// export const ARTS_BASE_URL = "https://cdn.slotstv.xyz/games/slots1/v_1_0_1_3D_Room/";
export const RETRY_FILE_DOWNLOAD_NUM = 3;

// --- Екран: цільова роздільність 1280x720 (manifest ui_resolutions=hd) ---
// Внутрішня роздільність рендера для тестів: 1280x720 або 1024x576.
// Сцена малюється в SCREEN_WIDTH x SCREEN_HEIGHT і масштабується на 1280x720 через UI_SCALE.
export const SCREEN_WIDTH = 1280;
export const SCREEN_HEIGHT = (SCREEN_WIDTH * 9) / 16;
export const UI_SCALE = 1280 / SCREEN_WIDTH;

// --- Камера ---
// FOV масштабується з шириною, щоб кут огляду був однаковий у v1 і v2.
export const FOV = (700 * SCREEN_WIDTH) / 1280;
export const NEAR_PLANE = 0.1;
export const TURN_SPEED_DEG = 60;

// --- Тестовий сценарій (doc/test-scenario.md) ---
export const AUTO_ROTATE_DEG_PER_SEC = 30;
export const BENCH_SECONDS = 10;
export const ROOM_HALF_X = 5;
export const ROOM_HALF_Y = 1.5;
export const ROOM_HALF_Z = 10;
export const GRID_STEP = 1;
export const WALL_STEP = 2;
export const LINE_THICKNESS = 2;


// --- Тест неба: roll і pitch через групи (текстура sky_horizon_1536x1280) ---
export const SKY_TEX_W = 1536;
export const SKY_TEX_H = 1280;
export const SKY_ROLL_MAX_DEG = 15; // крен: більші кути потребують більшої текстури
export const SKY_PITCH_MAX_DEG = 10; // тангаж: зсув неба = FOV * tan(pitch)
export const SKY_ROLL_PERIOD_S = 8;
export const SKY_PITCH_PERIOD_S = 6;

// --- Крок 1: фронтальна стіна (комірка 1×1, висота 1, тайл 64×64) ---
export const WALL_CELL = 1; // ширина комірки карти, одиниці світу
export const WALL_HEIGHT = 1; // висота стіни, одиниці світу (камера на рівні очей = середина висоти)
export const WALL_TEX_PX = 64; // сторона текстури стіни
export const WALL_CELLS = 8; // кількість комірок у ряду фронтальної стіни (підряд по X)
export const WALL_ROWS = 2; // кількість рядів: ряд 0 на рівні очей, кожен наступний вище на WALL_HEIGHT
export const WALL_Z_MIN = 2.5; // найближча відстань до стіни
export const WALL_Z_MAX = 9; // найдальша відстань
export const WALL_Z_PERIOD_S = 10; // період руху вперед-назад
export const CAM_X_AMP = 1.5; // хитання камери вздовж стіни, одиниці світу
export const CAM_X_PERIOD_S = 14;
