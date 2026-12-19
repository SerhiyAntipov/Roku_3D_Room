# Екран завантаження й меню налаштувань

Статус: реалізовано й переглянуто за зразком `crazino-typescript/src/models/gameLoading` (2026-12-18). Усі тексти на екрані англійською.

## Структура (за зразком)
- `v2/src/models/appLoadingModel.ts` (+ тести): чиста модель смуги. Частини завантаження з частками: `map` 10 % (запит карти без прогресу: `creep`, смуга повзе, поки не прийде відповідь), `art` 65 % (справжній прогрес: готові постери й звуки / усі), `settings` 5 %, `scene` 20 %. Відсоток цілий, 0..100.
- `v2/src/models/appLoading.ts`: стан єдиного екрана (`visible`, `percent`, `error`, `prompt`, `begin`, `report`, `done`). Смуга за одне завантаження **ніколи не повертається назад** (`max(previous, value)`).
- `v2/src/components/loading-screen.tsx`: компонент екрана. Малюється з першого кадру над сценою (корінь `Corridor`), картинки прибираються зі сцени через `Show`, коли екран не потрібен.
- `corridor-test.tsx`: `Corridor` створює екран і звітує про карту; `World` звітує про ресурси, налаштування й сцену, при готовності (`LOADING.readyFraction` ресурсів або `maxWaitS`) закриває екран і стартує гру.

## Арт
Лежить у **пакеті застосунку** `v2/pkg/arts/loading/` (шлях `pkg:/arts/loading/...`) і вантажиться синхронно (`loadSync`): екран з'являється цілим, а не шматками з CDN. Готується `tools/import_ui_art.py` з `themes/retro/sources/textures/image_6a283aac.png` (рамка-тло) і `themes/retro/sources/textures/loading.png` (панель назви, рамка смуги, заливка). Смуга прогресу це **одна картинка заливки в групі з `clippingRect`** на ширину прогресу (без нарізання на частини). Те саме тло й панель використовує меню.
`LOADING.waitForKey: false` (за замовчуванням екран просто зникає, коли готово; `true` показує «PRESS OK» і чекає клавішу).

## Меню налаштувань (кнопка `*`)
Гра на паузі (dt = 0). Up/Down проходять пункти по черзі (лівий стовпець зверху вниз, потім правий), Left/Right змінює значення, OK підтверджує, `*` закриває. Два стовпці з блоками (`MENU_BLOCKS`, `MENU_GEOMETRY`, розкладка `computeMenuLayout` у `settings-logic.ts`):
- лівий: **GAME** (RESUME, RESTART, WEAPON), **AUDIO** (MUSIC, MUSIC VOLUME, SFX VOLUME);
- правий: **AIMING** (AUTO-AIM 0..1, CROSSHAIR), **DISPLAY** (FLASHLIGHT, DEBUG INFO), **GAMEPLAY** (RANDOM ENEMIES).
Зміна одразу застосовується до двіжка (`AUTO_AIM.weight`, `ENV.flashlight.on`, `ENEMY_SPAWN.enabled`, гучності, хрестовина, службові рядки).

## Збереження між запусками
Реєстр пристрою (`getRegistry()` асинхронний), секція `settings3d`, ключ `v1`, JSON. Пишеться після кожної зміни, читається при старті (тип і межі перевіряються). `WEAPON` не зберігається.
Back поки виходить із застосунку (віддається системі в `BaseAppScene.brs`): закривати меню `*` або RESUME.
