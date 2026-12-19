# Структура textures на CDN і очищення

CDN-папка версії: `C:\xampp\htdocs\cdn\v_1_0_1_3D_Room\` (далі `CDN`). Арти: `CDN/themes/<id>/textures` (до 19.12.2026 `CDN/textures`). Очищення виконано 19.12.2026 (журнал внизу). Файл оновлюється після кожного кроку.

## Правила роботи

- Чіпати можна **лише** `CDN` і код застосунку (`v2/`, `tools/`, `doc/`). Нічого поза цим не видаляти й не переписувати.
- Звуки (`themes/<id>/sound`, `common/sound`) і музика не видаляються: невикористані файли лежать про запас.
- У `themes/<id>/textures` лишається тільки те, що реально вантажить гра (готові арти, анімація, смуги). Вихідники лежать окремо в `themes/<id>/sources/` (власник забирає їх в архів).
- Після додавання/зміни/переміщення файлів на CDN збільшити `ASSET_VERSION` у `v2/src/constants.ts` (Roku кешує навіть 404 за URL).
- Коміт і пуш лише за прямою командою.

## Структура CDN (з 19.12.2026, теми гри: див. `game-themes.md`)

`CDN` = `C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/`. Тема гри `THEME_ID` (зараз `retro`) і префікси `THEME_URL`, `COMMON_URL` задані в `v2/src/constants.ts`.

```
common/                                     спільне для всіх тем
  sound/wav/   menu-toggle.wav, menu-select.wav   звуки інтерфейсу (COMMON_SFX у config/sounds.ts)
  sources/sound/  їх MP3-оригінали
themes/retro/                                 концепція 1 «Retro Combat» (T = themes/retro/textures)
  maps/        bunker1.json
  textures/
    walls/     wall_brick|stone|wood_128x256.webp (цілі, рівень 128 px)
               strips/<імʼя>_128x256_w8|w16|w32|w64/<імʼя>_128x256_stripNN.webp
    doors/     door_128x256.webp, strips/door_128x256_w8|w16|w32|w64/
    sky/       sky_horizon_1536x1280.webp   (SkyTest)
    env/       floor_grad_4x360.webp, ceiling_grad_4x360.webp
    hud/       status_bar_1280x142.webp
    weapons/   knife_0..9.webp, pistol_0..9.webp
    items/     ammo|coin|gem|medkit_128.webp, shadow_128x64.webp, strips/<тип>_128_w32/
    enemies/   soldier/ (soldier_<кадр>.webp x16, strips/soldier_<кадр>_w32|w64/); далі officer/, senior_officer/, boss/
  sound/wav/   звуки теми (37 WAV: зброя, ворожі репліки, смерть, двері...); грає гра лише ті, що в config/sounds.ts
  audio/       theme_bunker.wav (музика рівня)
  sources/     ВИХІДНИКИ, не вантажаться грою
    textures/  gun.png, image_6a283aac.png, loading.png, image_4dcc4591x135.png/.pxr, gaming-score-table.png, knafe.png,
               enemies/ (листи солдата), items_original/
    sound/     MP3-оригінали звуків теми
    audio/     theme_bunker.mp3
```

Старих папок `CDN/textures`, `CDN/sound`, `CDN/audio`, `CDN/maps` більше немає (переїхали в `themes/retro/`). У коді всі шляхи до арт-файлів ідуть через `THEME_URL` (`themes/retro/`), крім звуків інтерфейсу (`COMMON_URL`).

Поточні налаштування: `v2/src/constants.ts`: `WALL_TEX_W_PX=128`, `WALL_TEX_H_PX=256`, `LEVEL_STRIPS=[16,8,4,2,1]` (ширини смуг 8, 16, 32, 64 і цілий файл), `MAP_NAME="bunker1"` (типи brick, door, stone, wood), `DOOR_TEX_SIZES=["128x256"]`. Імена складає `texName()` у `v2/src/room/corridor.ts`. Сцени (`v2/src/index.ts`): CorridorTest (робоча), SkyTest.

## Що куди класти для порізки

Усі команди: `python -I -X utf8 tools/<скрипт>` з кореня репозиторію, `T` = `C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/textures`, `S` = `C:/xampp/htdocs/cdn/v_1_0_1_3D_Room/themes/retro/sources`. Після кожного імпорту піднімати `ASSET_VERSION`.

| Що нове | Куди класти вихідник | Команда | Що з'явиться |
|---|---|---|---|
| Текстура стіни/дверей 128x256 | готовий `.webp`: стіна в `T/walls/` (`wall_<тип>_128x256.webp`), двері в `T/doors/` (`door_128x256.webp`) | `slice_ladder.py T/walls/<файл>.webp` (ширини 8,16,32,64; смуги кладе в `strips/` поряд із файлом) | `T/walls/strips/<імʼя>_w8..w64/` або `T/doors/strips/...` |
| Новий тип стіни | як вище + додати тип у `KNOWN_TEXTURES` (`room/corridor.ts`) і в легенду карти | потім `check_map.py v2/src/map/data/bunker1.json` | перевірка, що всі файли є |
| Зброя (аркуш 5x2) | `S/textures/gun.png` (або інший аркуш там само) | `import_weapon_sheet.py S/textures/gun.png pistol T` | `T/weapons/pistol_0..9.webp` |
| Солдат (лист 7x4, 28 кадрів) | `S/textures/enemies/<лист>.png` | `import_soldier_sheet2.py S/textures/enemies/<лист>.png T [--preview doc/soldier_final_import.png]` | `T/enemies/soldier/soldier_*.webp` і `T/enemies/soldier/strips/` |
| Призи (128x128 RGBA) | покласти нові `<тип>_128.webp` у `T/items/` | `fix_item_edges.py T/items` | виправлені краї, смуги `items/strips/`; оригінал копіюється в `S/textures/items_original/` |
| Екран завантаження/меню | `S/textures/image_6a283aac.png` (рамка 1280x720) і `S/textures/loading.png` | `import_ui_art.py T` | `v2/pkg/arts/loading/*` (в пакеті застосунку, не на CDN) |
| Підлога/стеля (градієнти) | генерує скрипт | `gen_floor_ceiling.py T` | `T/env/` |

Шаблон папок єдиний, як в `items`: `<група>/<файл>.webp` і `<група>/strips/<файл>_w<ширина>/`. Код вибирає папку стіни за іменем (`door*` це `doors`, інше `walls`, функція `texDir` у `corridor-test.tsx`), ворога за типом (`enemies/<тип>/`).

Правило: у `T/` (і взагалі поза `sources/`) нічого, окрім готових до гри файлів. Лист, аркуш чи PSD завжди в `S/`.

## Журнал

- 19.12.2026: прочитано `textures` і код, складено список потрібного й зайвого, нічого не змінено.
- 19.12.2026: рішення власника: SkyTest лишаємо; WallTest, StripWallTest і все з ними пов'язане видалити; карту corridor1 видалити; рамкові копії видалити; вихідники в `textures/sources/`; `sound` не чіпати.
- 19.12.2026, CDN: вихідники перенесено в `textures/sources/` (спершу `_sources`, потім перейменовано); видалено дублікати `stoun_128_256`, `vood_128_256`; усі `*_64x128*`, `*_frame_*`, `wall_test_*`, `wall_test_64`, `wall_brick_64`; смуги `*_128x256_w4`; `maps/corridor1.json`.
- 19.12.2026, код: видалено `components/wall-test.tsx`, `strip-wall-test.tsx`, їх реєстрацію в `index.ts`, константи тільки для них і `TEX_FRAME_TEST`; `texName()` без гілок 64x64 і `_frame`; `DOOR_TEX_SIZES=["128x256"]`. `tsc` чистий, jest 22 набори / 183 тести.
- 19.12.2026, скрипти й доки: `import_ui_art.py` читає з `textures/sources/`, `fix_item_edges.py` кладе оригінали в `sources/items_original/`, приклади в `import_weapon_sheet.py`, `import_soldier_sheet*.py`, `slice_ladder.py` (за замовчуванням ширини 8,16,32,64), `slice_textures.py`, `check_map.py` оновлено; у `doc/` виправлено шляхи (`menu-loading`, `items-art-brief`, `weapons`, `environment`, `texture-standards`), на `wall-test-plan.md` і `results.md` додано банер «історичний документ».

- 19.12.2026, підзадача «структура як в items»: стіни в `textures/walls/`, двері в `textures/doors/`, кожна з підпапкою `strips/`; солдат у `textures/enemies/soldier/` (+ `strips/`), щоб додати офіцерів і боса поряд. Код: `texDir()` і шлях ворога `enemies/<тип>/strips/` у `corridor-test.tsx`; скрипти `check_map.py`, `slice_ladder.py` (вихід у `strips/` поряд із файлом), `gen_soldier.py`, `import_soldier_sheet*.py`; `ASSET_VERSION` 104. `check_map.py bunker1` OK (124 файли), tsc чистий, jest 183 тести.

- 19.12.2026: `corridor1.json` перенесено в `__tests__/fixtures/`; записано ідею тем гри в `game-themes.md`.

- 19.12.2026, перенесення в теми: CDN розкладено на `themes/retro/` (textures, sound/wav, audio, maps, sources) і `common/` (звуки інтерфейсу). Код: `THEME_ID`, `THEME_URL`, `COMMON_URL` у `constants.ts`, `COMMON_SFX` у `config/sounds.ts`; усі `ARTS_BASE_URL` у `corridor-test.tsx` і `sky-test.tsx` замінено; небо в `textures/sky/`. Скрипти: `check_map.py` (`--theme`), `mp3_to_wav.py` (`--src/--out`), `gen_music.py`, `import_ui_art.py`, `fix_item_edges.py`. `ASSET_VERSION` 105. Перевірено: tsc, jest 183, `check_map.py` OK (124 файли), установлено на пристрій: карта з CDN, `loaded=2688/2688`, FPS ~60, звуки грають.

- 19.12.2026: тему `ww2` перейменовано в `retro` (концепція 1 «Retro Combat»): папка `CDN/themes/retro`, `THEME_ID = "retro"`, шляхи в скриптах і доках; `ASSET_VERSION` 106. Далі в журналі й старих записах `ww2` означає те саме, що `retro`.

- 19.12.2026: назва проєкту стала «3D Room Battle»: заголовок екрана завантаження (`LOADING.title` = "3D ROOM BATTLE", кегль 64 замість 84 для довгих назв у `loading-screen.tsx`), `title` у `roku-config.ts`, manifest v1, README. Не змінювались: папка репозиторію `3D_Room`, URL GitHub і шлях CDN `v_1_0_1_3D_Room` (зовнішні імена). `ASSET_VERSION` 107.

## Відкрито

- (закрито) `corridor1.json` перенесено з `v2/src/map/data/` у `v2/src/map/__tests__/fixtures/corridor1.json` (лише для тестів `compile`, `collision`, `visibility`, `spaces`; гра його не використовує). tsc чистий, 68 тестів цих чотирьох наборів проходять.
- Пропозиція нової структури під теми гри: `game-themes.md` (нічого не виконано).
- Запуск на пристрої після очищення не перевірено.
