import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadActiveConfig } from "../server/config.mjs";
import { collectDialogue } from "../server/dialogue.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function loadDotEnv(dir) {
  const envPath = path.join(dir, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[k]) process.env[k] = v;
  }
}

function parseArgs(argv) {
  const out = { provider: "edge", voice: "", dryRun: false, limit: 0 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--provider" && argv[i + 1]) out.provider = argv[++i].toLowerCase();
    else if (argv[i] === "--voice" && argv[i + 1]) out.voice = argv[++i];
    else if (argv[i] === "--dry-run") out.dryRun = true;
    else if (argv[i] === "--limit" && argv[i + 1]) out.limit = Number(argv[++i]) || 0;
  }
  return out;
}

async function generateElevenLabs(text, outFile, apiKey, voiceId) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
    method: "POST",
    headers: {
      "xi-api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify({
      text,
      model_id: "eleven_multilingual_v2",
      voice_settings: { stability: 0.45, similarity_boost: 0.78 },
    }),
  });
  if (!res.ok) {
    throw new Error(`ElevenLabs API error ${res.status}: ${await res.text()}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(outFile, buf);
}

function generateEdge(text, outFile, voice) {
  const v = voice || "en-US-AriaNeural";
  execFileSync("edge-tts", ["--voice", v, "--text", text, "--write-media", outFile], {
    stdio: "pipe",
  });
}

function generateKokoro(text, outFile, voice) {
  const v = voice || "af_heart";
  // Requires optional local kokoro-tts CLI installed by the user
  execFileSync("kokoro-tts", ["--voice", v, "--text", text, "--output", outFile], {
    stdio: "pipe",
  });
}

async function main() {
  loadDotEnv(rootDir);
  const args = parseArgs(process.argv.slice(2));
  const loaded = loadActiveConfig(rootDir);
  if (!loaded.valid) {
    console.error("❌ Fix your config first:", loaded.errors.join("\n"));
    process.exit(1);
  }

  let items = collectDialogue(loaded.config);
  if (args.limit > 0) items = items.slice(0, args.limit);

  const outDir = path.join(rootDir, "public", "audio", "generated");
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`🎙️  Voice Generator — Provider: ${args.provider} | Lines: ${items.length}`);

  if (args.dryRun) {
    for (const item of items.slice(0, 5)) {
      console.log(`   [dry-run] ${item.id}.mp3 -> "${item.text}"`);
    }
    console.log(`✅ Dry run complete (${items.length} total lines ready).`);
    return;
  }

  if (!["edge", "kokoro", "elevenlabs"].includes(args.provider)) {
    console.error(`❌ Unknown provider "${args.provider}". Use: edge, kokoro, or elevenlabs`);
    process.exit(1);
  }

  if (args.provider === "elevenlabs") {
    const apiKey = process.env.ELEVENLABS_API_KEY;
    const voiceId = args.voice || process.env.ELEVENLABS_VOICE_ID || "21m00Tcm4TlvDq8ikWAM";
    if (!apiKey) {
      console.error("❌ Missing ELEVENLABS_API_KEY in .env (copy .env.example to .env and add your key).");
      process.exit(1);
    }
    let done = 0;
    for (const item of items) {
      const outFile = path.join(outDir, `${item.id}.mp3`);
      if (fs.existsSync(outFile)) continue;
      await generateElevenLabs(item.text, outFile, apiKey, voiceId);
      done++;
      console.log(`   [${done}/${items.length}] Generated ${item.id}.mp3`);
    }
    console.log(`✅ Done! Generated ${done} ElevenLabs MP3 clips in public/audio/generated/`);
    return;
  }

  let done = 0;
  for (const item of items) {
    const outFile = path.join(outDir, `${item.id}.mp3`);
    if (fs.existsSync(outFile)) continue;
    if (args.provider === "edge") generateEdge(item.text, outFile, args.voice);
    else generateKokoro(item.text, outFile, args.voice);
    done++;
    console.log(`   [${done}/${items.length}] Generated ${item.id}.mp3`);
  }
  console.log(`✅ Done! Generated ${done} ${args.provider} clips in public/audio/generated/`);
}

main().catch((err) => {
  console.error("❌ Voice generation failed:", err.message);
  process.exit(1);
});
