# Аналіз застарілого й план чистки (19.12.2026)

Статус: аналіз виконано, частину «мого сміття» прибрано (розділ 1). Решту чистимо за вибором власника (розділи 2-5). Коміт лише за командою.

## 1. Прибрано зараз (моє: експерименти й діагностика)

| Що | Де |
|---|---|
| Експериментальний беззвучний `<audio>` (перевірка системного кліку, ефекту не дав) і файл `pkg/sound/silence.wav` | `corridor-test.tsx`, `v2/pkg/sound/` |
| Діагностика малювання ворогів (`eCalls`, `eSets`, `inEnemyDraw`, рядок `[v2] enemies …` у секундній статистиці) | `corridor-test.tsx` |
| Трасування відкриття дверей (`traceFrames`, `[v2] doorTrace`) | `corridor-test.tsx` |
| Невикористане: імпорт `CROSSHAIR`, параметр `w`, параметр `level` у `colOf`, `SFX_FILES`, `m.keySeq` у `BaseAppScene.brs`, `r` у тесті | `corridor-test.tsx`, `ai.ts`, `sounds.ts`, `BaseAppScene.brs`, `settings-logic.test.ts` |
| Старий імпортер солдата `tools/import_soldier_sheet.py` і генератор `tools/gen_soldier.py` (боковий солдат із виведеними кадрами) | `tools/` |
| Старі прев'ю `doc/soldier_{death,sheet,shoot,walk2}_import.png` (лишилось актуальне `soldier_final_import.png`) | `doc/` |

Перевірено після чистки: `tsc --noUnusedLocals --noUnusedParameters` чистий, jest 22 набори / 183 тести.

## 2. Код гри: кандидати на видалення (потрібне рішення)

1. **`components/v2.tsx`, `room/geometry.ts`, `room/projection.ts`** (~275 рядків) і константи `AUTO_ROTATE_DEG_PER_SEC`, `BENCH_SECONDS`, `LINE_THICKNESS`: ранній каркасний експеримент. Зареєстрований у `index.ts`, але сцена (`BaseAppScene.xml`) має лише `CorridorTest`. Ніхто не показує.
2. **`components/sky-test.tsx`**: так само зареєстрований, але у сцені немає. Власник вирішив лишити; але для використання небо треба або підключити до `CorridorTest`, або тримати як окрему сцену-демо.
3. **`map/visibility.ts`** (414 рядків, променева видимість `castVisibleFaces`): заміщена `spans.ts` і `portals.ts`. Гра його не імпортує, лише тести (`visibility.test.ts` і `spans.test.ts` як еталон для порівняння). Якщо прибрати, прибрати й ці два набори або переписати `spans.test.ts` без еталона.
4. **Невикористані константи:** `TURN_SPEED_DEG`, `RETRY_FILE_DOWNLOAD_NUM`, `CORRIDOR_REF_HEIGHT_CELLS`/`CORRIDOR_SCALE_WITH_HEIGHT` (потрібні лише всередині `constants.ts`), зайве в експортах (~35 експортованих типів без зовнішнього використання, наприклад `Pos`, `Circle`, `Portal`, `SpaceKind`: безпечні, але шум).
5. **Режим автотуру** (`map/tour.ts`, `config/tour.ts`, `DEMO` у `corridor-test.tsx`, перемикання клавішею Play): інструмент замірів FPS. Лишити як інструмент чи прибрати з грою?
6. **Тестові значення в конфігу, які треба повернути:** `ENEMY_SPAWN.maxAlive` 10, `intervalS` [2, 4], `initialDelayS` 2 (були 6, [8, 15], 10), `ENEMY_AI.attackRange` 3 (було 7), `ENEMIES_DISABLED` (прапорець, лишити як тестовий).
7. **Секундна статистика в лозі** (`[v2] sfxBusy … fps …`): корисна для замірів, але шумить; сховати за `debugHud`?
8. **`corridor-test.tsx` ~2580 рядків** в одному файлі (стіни, предмети, вороги, зброя, меню, звуки): не застаріле, але найбільший борг; розбити по модулях (`draw-walls`, `draw-enemies`, `weapons`, `menu`, `sfx`) перед додаванням нових типів ворогів, зброї, ліфта.
9. **Маніфест `game=1`:** додано як експеримент для системного кліку, ефекту не дав. Офіційно рекомендований для ігор (Roku OS 9+), тому можна лишити; рішення за власником.
10. **Залежність `@roku-sdk/navigation` і копія `FocusBoundaryBaseShim` у `compiled-components/`:** потрібні для нинішнього шляху клавіш (як у crazino); лишаємо, поки відкрите питання кліку.

## 3. Скрипти `tools/`

Актуальні: `check_map`, `fix_item_edges`, `gen_floor_ceiling`, `gen_music`, `import_soldier_sheet2`, `import_ui_art`, `import_weapon_sheet`, `mp3_to_wav`, `slice_ladder`, `slice_textures`.

Кандидати (генератори раннього етапу, коли реального арту ще не було): `gen_items.py`, `gen_shadow.py`, `gen_textures.py`, `gen_wall_tall.py`; та утиліти карт `map_from_image.py`, `map_regions.py`, `map_to_png.py` (корисні, поки карти малюються з зображення; рішення за власником). `tools/__pycache__` не в git (ігнорується), можна стерти.

## 4. Доки

- **Застаріла інформація:** `doc/strip-model.md` (рядок про `onKeyEvent` сцени) і `doc/environment.md` (таблиця «імʼя в `onKeyEvent`»): клавіші тепер приймає `FocusBoundaryBaseShim`, див. `system-click.md`, `enemy-ai.md`. `doc/enemy-art-brief.md` частково застарілий (бокова ходьба 10 кадрів, `walk9`, `shoot9`): додано банер; суть тепер у `enemy-ai.md`.
- **Історичні (виконали роль, не оновлюються):** `wall-test-plan.md`, `results.md` (замірі етапів), `measurements-summary.md`, `engine-review.md`, `fallback-plan.md`, `test-scenario.md`, `map-module-design.md` (чернетка), `texture-standards.md` (чернетка). Запропонувати теку `doc/archive/` і банер «історичний».
- **Файли:** `doc/constants.brs` (копія з v1, не зв'язана з v2), порожні/старі прев'ю (`enemy_preview.png`, `items_edge_fix.png`, `items_new_check.png`, `items_preview.png`, `weapon_*.png`), `doc/maps/*.png`, `.docx` (`idea-plan-gemini`, `view-resolution`, `wall-Roku`): перевірити, що з цього ще потрібне.

## 5. Репозиторій і арти

- `v1/` (BrightScript, тільки manifest, зображення й source): запасний варіант за `fallback-plan.md`. Лишити чи вилучити окремо від гри?
- `v2/test-results/junit.xml` (артефакт jest) не в git, лише на диску.
- Неназвані на CDN звуки (`boss-*`, `dog`, `flamethrower`, `gatling-gun`, `rocket-*`, `key`, `secret-entrance` та інші) лежать про запас (рішення власника не видаляти).
- Перейменування на «3D Room Battle»: порядок GitHub, CDN, локальна папка (див. чат); шлях CDN `v_1_0_1_3D_Room` і `3D_Room` лишились у `constants.ts`, `tools/`, доках.
