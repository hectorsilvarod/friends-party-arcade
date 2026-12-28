import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const FORBIDDEN_PATTERNS = [
  /\b813\b/i,
  /\btampa\b/i,
  /\bmabel\b/i,
  /\balex\b/i,
  /\bdanny\b/i,
  /\bhillary\b/i,
  /\bscarpino\b/i,
  /\bsoho\b/i,
  /\bchevy\b/i,
  /s\.a\.r\.a/i,
  /creative-bible/i,
  /act\.normal/i,
  /actnormal/i,
  /twist\.desk/i,
  /clip\.vault/i,
  /\/workspace\//i,
  /@gmail\.com/i,
  /@icloud\.com/i,
  /sk-[a-zA-Z0-9]{20,}/,
  /ghp_[a-zA-Z0-9]{20,}/,
];

const TEXT_EXTS = new Set([".js", ".mjs", ".cjs", ".json", ".md", ".html", ".css", ".txt", ".yml", ".yaml", ".example"]);

function getFilesToScan() {
  try {
    const out = execFileSync("git", ["ls-files"], { cwd: rootDir, encoding: "utf8" });
    const tracked = out.split(/\r?\n/).filter(Boolean);
    if (tracked.length > 0) return tracked;
  } catch {
    // fallback if not yet staged
  }
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.push(path.relative(rootDir, full));
    }
  };
  walk(rootDir);
  return files;
}

const files = getFilesToScan();
const hits = [];

for (const rel of files) {
  if (rel === "scripts/privacy-check.mjs") continue;
  const ext = path.extname(rel).toLowerCase();
  if (!TEXT_EXTS.has(ext) && path.basename(rel) !== "LICENSE" && path.basename(rel) !== ".gitignore") continue;

  const full = path.join(rootDir, rel);
  if (!fs.existsSync(full)) continue;
  const content = fs.readFileSync(full, "utf8");
  const lines = content.split(/\r?\n/);

  lines.forEach((line, idx) => {
    for (const re of FORBIDDEN_PATTERNS) {
      if (re.test(line)) {
        hits.push({ file: rel, line: idx + 1, pattern: re.toString(), snippet: line.trim().slice(0, 100) });
      }
    }
  });
}

if (hits.length > 0) {
  console.error(`❌ Privacy scan found ${hits.length} hit(s):`);
  for (const h of hits) {
    console.error(`  - ${h.file}:${h.line} matched ${h.pattern} -> ${h.snippet}`);
  }
  process.exit(1);
}

console.log(`✅ Privacy scan passed: 0 hits across ${files.length} files.`);
