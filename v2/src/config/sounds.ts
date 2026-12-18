// Звукові ефекти: WAV на CDN (sound/wav/<файл>.wav, отримані з MP3 скриптом tools/mp3_to_wav.py), грає SoundEffect Roku (до 4 одночасно).
// Подія -> набір файлів (вибір випадковий). volume 0..100, 50 = звичайна. Звуки світу гаснуть із відстанню до SFX_HEARD_DIST комірок.

export interface SfxDef {
    files: string[];
    volume: number;
}

export const SFX: Record<string, SfxDef> = {
    shoot: { files: ["pistol"], volume: 55 },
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

export const SFX_BASE = "sound/wav/";
export const SFX_HEARD_DIST = 14;
/** Усі файли, для яких створюються вузли SoundEffect. */
export const SFX_FILES: string[] = Array.from(new Set(Object.values(SFX).flatMap(d => d.files)));
