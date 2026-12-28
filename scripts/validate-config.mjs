import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadActiveConfig } from "../server/config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const res = loadActiveConfig(rootDir);

if (!res.valid) {
  console.error(`❌ Configuration validation failed (${res.source}):`);
  for (const err of res.errors) console.error(`  - ${err}`);
  process.exit(1);
}

for (const w of res.warnings) {
  console.warn(`⚠️  ${w}`);
}

const cfg = res.config;
const enabled = Object.entries(cfg.modes).filter(([, on]) => on).map(([k]) => k).join(", ");
console.log(`✅ ${res.source} is valid!`);
console.log(`   Title:   ${cfg.game.title} (Host: ${cfg.game.hostName})`);
console.log(`   Players: ${cfg.players.length} (${cfg.players.map((p) => p.name).join(", ")})`);
console.log(`   Couples: ${cfg.couples.length}`);
console.log(`   Modes:   ${enabled}`);
