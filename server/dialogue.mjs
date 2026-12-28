import crypto from "node:crypto";

export function lineHash(text) {
  return crypto.createHash("sha1").update(String(text).trim()).digest("hex").slice(0, 12);
}

/**
 * Shared dialogue catalog used by both the TV narrator and scripts/generate-voices.mjs.
 * Every line has a stable hash so generated MP3 clips map 1-to-1 with live speech.
 */
export function collectDialogue(cfg) {
  const host = cfg.game.hostName || "N.O.V.A.";
  const lines = new Set();
  const add = (s) => {
    if (typeof s === "string" && s.trim()) lines.add(s.trim());
  };

  add(`Welcome to ${cfg.game.title}. I am ${host}. Grab your phones and pick your seat.`);
  add(cfg.story.intro);

  // Mode briefings
  add("Mission Meltdown. Work together on your phone consoles, fix the ship, survive the emergencies, and watch out for sabotage.");
  add("Trust Nobody. Repair the ship sectors together, then vote out the hidden saboteur before time runs out.");
  add("Friendship Court. Read the charge on the TV and vote in private on your phone. Match the room to score.");
  add("Couples Therapy. One partner answers for the other while counselors predict whether they actually match.");
  add("Imposter Sanity Check. Everyone answers a prompt — except one imposter got a slightly different question. Spot the odd answer out.");
  add("Emergency Court is in session. Review the charge and deliver your verdict.");

  // Player-specific lines
  for (const p of cfg.players) {
    add(`${p.name} has joined the lobby.`);
    add(`${p.name} takes the clown hat for this round!`);
    for (const j of p.jokes || []) add(j);
    for (const w of p.winLines || []) add(w);
    for (const m of p.missLines || []) add(m);
  }

  // Story chapters
  for (const ch of cfg.story.chapters || []) {
    add(`${ch.title}. ${ch.blurb}`);
  }

  // Court questions
  for (const q of cfg.prompts.court || []) add(q);

  return Array.from(lines).map((text) => ({
    id: lineHash(text),
    text,
  }));
}
