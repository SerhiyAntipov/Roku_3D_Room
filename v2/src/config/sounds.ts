// Звукові ефекти: WAV на CDN (themes/<тема>/sound/wav/<файл>.wav, інтерфейсні common/sound/wav/, отримані з MP3 скриптом tools/mp3_to_wav.py), грає SoundEffect Roku (до 4 одночасно).
// Подія -> набір файлів (вибір випадковий). volume 0..100, 50 = звичайна. Звуки світу гаснуть із відстанню до SFX_HEARD_DIST комірок.

export interface SfxDef {
    files: string[];
    volume: number;
}

export const SFX: Record<string, SfxDef> = {
    shoot: { files: ["pistol"], volume: 55 },
    knife: { files: ["knife"], volume: 55 },
    dryFire: { files: ["switch"], volume: 40 },
    pickCoin: { files: ["pickup"], volume: 50 },
    pickAmmo: { files: ["ammo"], volume: 55 },
    pickHealth: { files: ["health"], volume: 55 },
    door: { files: ["door"], volume: 55 },
    enemyNotice: { files: ["achtung", "halt", "halt-2", "halten-sie"], volume: 65 },
    enemyShot: { files: ["machine-gun"], volume: 50 },
    enemyPain: { files: ["enemy-pain"], volume: 55 },
    enemyDeath: { files: ["death-1", "death-2"], volume: 60 },
    playerPain: { files: ["player-pain-1", "player-pain-2"], volume: 60 },
    playerDeath: { files: ["player-dies"], volume: 65 },
    menuToggle: { files: ["menu-toggle"], volume: 45 }
};

/**
 * Канали: SoundEffect грає до 4 звуків одночасно, музика (теж SoundEffect) займає один, лишається SFX_MAX_CHANNELS для ефектів.
 * Коли всі зайняті, новий звук перебиває найстаріший (інакше Roku просто не зіграє новий: state=toomanysounds).
 */
export const SFX_MAX_CHANNELS = 3;
/** Страховка: звук, що грає довше за це (с), вважається завершеним, навіть якщо Roku не прислав finished (найдовший звук ~3 с). */
export const SFX_MAX_LEN_S = 4;

export const SFX_BASE = "sound/wav/";
/** Звуки інтерфейсу, спільні для всіх тем: лежать у common/sound/wav/, решта в themes/<id>/sound/wav/. */
export const COMMON_SFX: string[] = ["menu-toggle", "menu-select"];
export const SFX_HEARD_DIST = 14;
/**
 * Roku тримає завантаженими не більше 10 звуків SoundEffect одночасно (новий витісняє найстаріший, play витісненого мовчить: state=notready).
 * Музика займає один слот, тож постійно завантажені (по вузлу на файл) лише SFX_CORE: до 8 найчастіших і найчутливіших до затримки звуків.
 * Решта звуків (SFX_CORE їх не містить) грає один спільний вузол: uri міняється перед відтворенням, звук стартує після завантаження (~0.1-0.3 с).
 */
export const SFX_CORE: string[] = ["pistol", "knife", "pickup", "ammo", "door", "machine-gun", "enemy-pain", "player-pain-1"];
/** Усі файли, які використовує SFX (для перевірки наявності на CDN). */
export const SFX_FILES: string[] = Array.from(new Set(Object.values(SFX).flatMap(d => d.files)));
