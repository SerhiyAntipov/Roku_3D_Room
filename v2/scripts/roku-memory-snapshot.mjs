// Знімок графічної пам'яті Roku через debug-порт 8080 (команди r2d2_bitmaps, loaded_textures, free).
// Запуск: node scripts/roku-memory-snapshot.mjs <ip-пристрою> [мітка]
// Результат: друкується у консоль і пишеться у out/memory/<час>_<ip>[_мітка].txt (для порівняння до/після).
// Застереження: loaded_textures працює лише коли на екрані SceneGraph-сцена, а не заставка/домашній екран.

import net from "node:net";
import fs from "node:fs";
import path from "node:path";

const host = process.argv[2];
const label = process.argv[3] ?? "";
if (!host) {
    console.error("Використання: node scripts/roku-memory-snapshot.mjs <ip> [мітка]");
    process.exit(2);
}

/** Відправляє команди на debug-порт 8080 по черзі, повертає відповіді. */
function runCommands(commands, idleMs = 1500) {
    return new Promise((resolve, reject) => {
        const sock = net.createConnection({ host, port: 8080 });
        const results = {};
        let current = -1;
        let buf = "";
        let timer = null;

        const finishCommand = () => {
            if (current >= 0) {
                results[commands[current]] = buf;
            }
            buf = "";
            current++;
            if (current >= commands.length) {
                sock.end();
                resolve(results);
                return;
            }
            sock.write(commands[current] + "\r\n");
            arm();
        };
        const arm = () => {
            clearTimeout(timer);
            timer = setTimeout(finishCommand, idleMs);
        };

        sock.setEncoding("utf8");
        sock.on("data", chunk => {
            buf += chunk;
            arm();
        });
        sock.on("error", reject);
        sock.on("connect", () => {
            arm(); // дочекатись привітання, потім перша команда
        });
    });
}

const ROW = /^\s*(0x[0-9a-f]+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/i;

/** Розбирає r2d2_bitmaps: секції за шаром, рядки таблиці, рядки "Available texture memory". */
function parseBitmaps(text) {
    const layers = [];
    let layer = { name: "загальний список", rows: [] };
    layers.push(layer);
    const mem = [];
    for (const line of text.split(/\r?\n/)) {
        const m = line.match(/LayerId "([^"]+)"/);
        if (m) {
            layer = { name: m[1], rows: [] };
            layers.push(layer);
            continue;
        }
        const a = line.match(/Available texture memory (\d+) used (\d+) max (\d+)/);
        if (a) {
            mem.push({ available: +a[1], used: +a[2], max: +a[3] });
            continue;
        }
        const r = line.match(ROW);
        if (r) {
            layer.rows.push({ width: +r[2], height: +r[3], bpp: +r[4], size: +r[5], name: r[6].trim().replace(/^\d+\s+\d+\s+\d+\s+/, "") });
        }
    }
    const peak = mem.reduce((best, x) => (x.used > best.used ? x : best), { available: 0, used: 0, max: 0 });
    return { layers: layers.filter(l => l.rows.length > 0), peak };
}

const mb = n => (n / 1048576).toFixed(2) + " МБ";

const raw = await runCommands(["r2d2_bitmaps", "loaded_textures", "free"]);
const bm = parseBitmaps(raw["r2d2_bitmaps"] ?? "");

const lines = [];
lines.push(`Знімок пам'яті Roku ${host}${label ? " [" + label + "]" : ""}  ${new Date().toISOString()}`);
lines.push("");
lines.push(
    `Текстурна пам'ять: використано ${bm.peak.used} Б (${mb(bm.peak.used)}) із ${bm.peak.max} Б (${mb(bm.peak.max)}); вільно ${bm.peak.available} Б (${mb(bm.peak.available)})`
);
for (const layer of bm.layers) {
    const total = layer.rows.reduce((s, r) => s + r.size, 0);
    lines.push("");
    lines.push(`Шар "${layer.name}": ${layer.rows.length} текстур, разом ${total} Б (${mb(total)})`);
    for (const r of [...layer.rows].sort((a, b) => b.size - a.size).slice(0, 15)) {
        lines.push(`  ${String(r.width).padStart(5)}x${String(r.height).padEnd(5)} bpp ${r.bpp} ${String(r.size).padStart(9)} Б  ${r.name}`);
    }
}
lines.push("");
lines.push("--- loaded_textures ---");
lines.push((raw["loaded_textures"] ?? "").trim());
lines.push("");
lines.push("--- free ---");
lines.push((raw["free"] ?? "").trim());
lines.push("");
lines.push("--- r2d2_bitmaps (сирий вивід) ---");
lines.push((raw["r2d2_bitmaps"] ?? "").trim());

const report = lines.join("\n");
console.log(report.split("\n").slice(0, 60).join("\n"));

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = path.join("out", "memory");
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, `${stamp}_${host}${label ? "_" + label : ""}.txt`);
fs.writeFileSync(file, report, "utf8");
console.log(`\nЗбережено: ${file}`);
