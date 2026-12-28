import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { fileURLToPath } from "node:url";
import { DEFAULT_COLORS, DEFAULT_EMOJIS, validateConfig } from "../server/config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function slugify(name, idx) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `player-${idx + 1}`;
}

async function main() {
  const rl = readline.createInterface({ input, output });
  try {
    console.log("\n🕹️  FRIENDS PARTY ARCADE — 8-Question Personalization Wizard");
    console.log("Writes a private, gitignored friends.local.json so your real friends' info never gets pushed to GitHub.\n");

    const title = (await rl.question("1. What should the arcade title be? [Friends Party Arcade]: ")).trim() || "Friends Party Arcade";
    const hostName = (await rl.question("2. Name your TV game-show host [N.O.V.A.]: ")).trim() || "N.O.V.A.";
    const hangoutSpot = (await rl.question("3. What is your crew's favorite hangout spot? [Starlight Diner]: ")).trim() || "Starlight Diner";
    const namesRaw = (await rl.question("4. List 4 to 6 friend names separated by commas (e.g. Maya, Jordan, Priya, Sam, Leo): ")).trim();
    const names = namesRaw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 6);
    if (names.length < 4) {
      console.error("❌ Please enter at least 4 friend names.");
      process.exit(1);
    }

    const players = [];
    console.log("\n5. Quick nickname & funniest habit for each friend (press Enter to skip):");
    for (let i = 0; i < names.length; i++) {
      const name = names[i];
      const nickname = (await rl.question(`   - ${name}'s nickname: `)).trim();
      const habit = (await rl.question(`   - ${name}'s funniest habit or inside joke: `)).trim();
      players.push({
        id: slugify(name, i),
        name,
        nickname: nickname || name,
        color: DEFAULT_COLORS[i % DEFAULT_COLORS.length],
        emoji: DEFAULT_EMOJIS[i % DEFAULT_EMOJIS.length],
        role: "Crew",
        bio: habit || `Always ready for game night.`,
        jokes: habit ? [`${name}: ${habit}`] : [`${name} brought maximum chaos tonight.`],
        winLines: [`${name} takes the crown tonight!`],
        missLines: [`${name} definitely meant to do that.`],
      });
    }

    const couplesRaw = (await rl.question("\n6. Any couples or best-friend duos? Format: Name1+Name2, Name3+Name4 (or press Enter to skip): ")).trim();
    const couples = [];
    if (couplesRaw) {
      for (const pairStr of couplesRaw.split(",")) {
        const [n1, n2] = pairStr.split("+").map((s) => s?.trim().toLowerCase());
        const p1 = players.find((p) => p.name.toLowerCase() === n1);
        const p2 = players.find((p) => p.name.toLowerCase() === n2);
        if (p1 && p2 && p1.id !== p2.id) {
          couples.push({ a: p1.id, b: p2.id, name: `${p1.name} & ${p2.name}` });
        }
      }
    }

    const legend = (await rl.question("7. Share one legendary group fail or inside joke for Friendship Court (optional): ")).trim();
    const roastRaw = (await rl.question("8. Roast level from 1 (wholesome) to 5 (spicy) [3]: ")).trim();
    const roastLevel = Math.max(1, Math.min(5, Number(roastRaw) || 3));

    const baseCfg = JSON.parse(fs.readFileSync(path.join(rootDir, "friends.config.json"), "utf8"));
    const localCfg = {
      ...baseCfg,
      game: {
        ...baseCfg.game,
        title,
        hostName,
        hangoutSpot,
        roastLevel,
      },
      players,
      couples,
      story: {
        ...baseCfg.story,
        destination: hangoutSpot,
        intro: `${hostName} here. Keep the systems alive and get this crew back to ${hangoutSpot} before they close.`,
      },
      prompts: {
        ...baseCfg.prompts,
        mode: "append",
        court: legend ? [`Who is most likely to cause another '${legend}' incident?`, ...baseCfg.prompts.court] : baseCfg.prompts.court,
      },
    };

    const check = validateConfig(localCfg, "friends.local.json");
    if (!check.valid) {
      console.error("❌ Validation failed:", check.errors.join("; "));
      process.exit(1);
    }

    const outPath = path.join(rootDir, "friends.local.json");
    fs.writeFileSync(outPath, JSON.stringify(localCfg, null, 2) + "\n");
    console.log(`\n✅ Saved private config to ${outPath}`);
    console.log("   Run `npm start` to play with your crew!\n");
  } finally {
    rl.close();
  }
}

main();
