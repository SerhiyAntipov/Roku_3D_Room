// Константи проєкту v2 (TypeScript, RSG 2.0 SDK).
// Зразок структури: doc/constants.brs. Секрети сюди не переносимо.

export const APP_BUILD = "0.1.0";

// --- Середовища: залишити активним один ---
// LOCAL (XAMPP, Apache на ПК 192.168.0.100)
export const ARTS_BASE_URL = "http://192.168.0.100/cdn/v_1_0_1_3D_Room/";
// CDN
// export const ARTS_BASE_URL = "https://cdn.slotstv.xyz/games/slots1/v_1_0_1_3D_Room/";
export const RETRY_FILE_DOWNLOAD_NUM = 3;
// Версія арт-файлів: додається до URL як ?v=. Roku кешує навіть невдалі відповіді (404) за URL, тому після зміни/додавання файлів на CDN версію треба збільшувати.
export const ASSET_VERSION = "103";
// Карта, що вантажиться з CDN: ARTS_BASE_URL + maps/<MAP_NAME>.json (вбудована bunker1 запасна, якщо CDN недоступний).
export const MAP_NAME = "bunker1";
// Тест: брати копії текстур із червоною рамкою 5 px по периметру комірки (wall_*_frame_*, door_frame_*), щоб бачити межі блоків.
// Оригінальні файли на CDN не чіпаємо. Вимкнути: false.
export const TEX_FRAME_TEST = false;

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
// ГЕОМЕТРІЯ КІМНАТИ: єдине місце, де керується висота. Усе інше (розмір текстури, кількість рядів) виводиться з неї.
export const ROOM_HEIGHT_CELLS = 2; // висота кімнати в комірках (рішення 2026-12-17: 2). 1 | 2 | 3 ...
export const WALL_CELL = 1; // ширина комірки карти, одиниці світу
export const WALL_HEIGHT = 1; // висота однієї комірки, одиниці світу
export const WALL_TEX_PX = 64; // пікселів текстури на комірку (щільність: ширина 64 px на комірку, висота 64 px на комірку)
export const ROOM_HEIGHT_WORLD = ROOM_HEIGHT_CELLS * WALL_HEIGHT; // висота кімнати, одиниці світу
export const WALL_TEX_H_PX: number = 256; // висота ФАЙЛУ текстури стіни (імена wall_*_64x<висота>). Може відрізнятись від висоти кімнати: тоді текстура розтягується/стискається по вертикалі
export const WALL_TEX_W_PX: number = 128; // ширина ФАЙЛУ текстури стіни на комірку, px (64 або 128): імена wall_*_<ширина>x<висота>, ширини смуг рівнів = ширина / кількість смуг
export const WALL_TILE_H_PX = WALL_TEX_PX * ROOM_HEIGHT_CELLS; // висота текстури стіни = на всю висоту кімнати (64, 128, 192, ...)
export const WALL_CELLS = 8; // кількість комірок у ряду фронтальної стіни (підряд по X)
export const WALL_ROWS = ROOM_HEIGHT_CELLS; // для старої сцени фронтальної стіни: рядів тайлів 64×64 (виводиться з висоти кімнати)
export const WALL_Z_MIN = 2.5; // найближча відстань до стіни
export const WALL_Z_MAX = 9; // найдальша відстань
export const WALL_Z_PERIOD_S = 10; // період руху вперед-назад
export const CAM_X_AMP = 1.5; // хитання камери вздовж стіни, одиниці світу
export const CAM_X_PERIOD_S = 14;

// --- Крок 2: коса стіна смугами ---
export const STRIP_W = 4; // ширина смуги в текстурі, px: 1 | 2 | 4 | 8 (папки strips/<текстура>_w<ширина> на CDN)
export const WALL_TILES = 8; // довжина стіни в комірках (кожна комірка = один тайл 64×64)
export const WALL_ANGLE_DEG = 35; // кут стіни до осі X (стіна йде вправо й углиб)
export const WALL_START_X = -2.5; // лівий (ближній) кінець стіни, світові координати
export const WALL_START_Z = 2.5;
export const SIZE_MODE: "wh" | "scale" = "wh"; // як задавати розмір смуги: width/height (прості числа) чи scale (масив)
export const SEAM_OVERLAP_PX = 0.5; // невелике накладання сусідніх смуг проти тонких щілин
export const STRIP_CAM_X_AMP = 0.6;
export const STRIP_CAM_Z_AMP = 0.6;
export const STRIP_TILE_H_PX = WALL_TILE_H_PX; // тайл смуг на всю висоту кімнати (виводиться з ROOM_HEIGHT_CELLS)

// --- Крок 4: коридор ---
// Коридор масштабується РІВНОМІРНО разом із висотою кімнати (еталон: висота 2 = ширина 2, довжина 12), щоб форма на екрані
// не залежала від висоти: торцева стіна завжди квадрат (ширина = висота), змінюється лише текстура (її щільність і піксельність).
export const CORRIDOR_REF_HEIGHT_CELLS = 2; // еталонна висота, для якої задані розміри нижче
export const CORRIDOR_SCALE_WITH_HEIGHT = true; // false: розміри коридору не залежать від висоти кімнати
export const CORRIDOR_SCALE = CORRIDOR_SCALE_WITH_HEIGHT ? ROOM_HEIGHT_CELLS / CORRIDOR_REF_HEIGHT_CELLS : 1;
export const STEP_MAX_PX = 12; // ліміт ступеня між сусідніми смугами, px: комірка ділиться на найменшу кількість смуг (1/2/4/8/16), при якій (різниця висот країв комірки / кількість смуг) <= ліміту
export const STEP_HYST = 0.8; // гістерезис: на грубіший рівень комірка переходить, лише коли ступінь <= STEP_MAX_PX * STEP_HYST (проти миготіння на межі)
export const CLIP_STRIP_MAX_PX = 6; // грань, частково закрита ближчою, малюється смугами не ширшими за це (px): обрізана смуга стискає текстуру, тож стискається лише крайня тонка смуга, а не вся комірка
export const CORRIDOR_CAM_Z_MIN = 0.5 * CORRIDOR_SCALE; // камера їздить вперед-назад між цими значеннями (комірки)
export const CORRIDOR_CAM_Z_MAX = 9.5 * CORRIDOR_SCALE;
export const CORRIDOR_CAM_Z_PERIOD_S = 24;
export const CORRIDOR_CAM_X_AMP = 0.35 * CORRIDOR_SCALE;
export const CORRIDOR_CAM_YAW_AMP_DEG = 10;

// Розміри текстур (ШxВ), для яких на CDN є двері (door_<ШxВ>.webp і смуги); для інших розмірів двері замінюються цеглою
export const DOOR_TEX_SIZES: string[] = ["128x256", "64x128"];

// Рівні поділу комірки: кількість смуг на комірку для кожного рівня, від тонкого до грубого (останній 1 = цілий постер).
// Ширина смуги у файлі = WALL_TEX_W_PX / n, тому нарізки на CDN мають бути для всіх цих n.
export const LEVEL_STRIPS: number[] = [16, 8, 4, 2, 1];
// Місткість пулу вузлів: скільки граней одночасно може бути на кожному рівні (для кожної текстури), за LEVEL_STRIPS.
// Кількість вузлів = текстури × Σ(n × місткість), від розміру карти не залежить. Грані понад місткість у кадрі не малюються (лог).
export const POOL_CAP_FACES = [12, 12, 12, 16, 32];

// --- Керування з пульта (крок 4б): прив'язки клавіш і параметри гравця в src/config/controls.ts ---
export const CORRIDOR_AUTO_CAMERA_DEFAULT = false; // true: камера їде сама (демо й заміри FPS), false: ручне керування. OK перемикає режим під час роботи
