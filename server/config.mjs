import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const DEFAULT_COLORS = [
  "#ffbf26",
  "#4ddaff",
  "#ff72c6",
  "#6be5a6",
  "#ff7a45",
  "#b388ff",
];

export const DEFAULT_EMOJIS = ["🚀", "🎧", "🔍", "🌮", "⚡", "🎯"];

export const BUILTIN_COURT = [
  "Who is most likely to say 'on my way' before getting dressed?",
  "Who would accidentally start a 40-minute debate over where to eat?",
  "Who is most likely to lose their phone while using its flashlight?",
  "Who takes a casual party game way too seriously?",
  "Who is most likely to forget a password they set five minutes ago?",
  "Who would survive a deserted island purely through blind luck?",
  "Who is most likely to spend $40 on snacks for a 10-minute trip?",
  "Who gives the most dramatic play-by-play of an ordinary errand?",
];

export const BUILTIN_IMPOSTER = [
  { kind: "choice", crew: "Which snack disappears first at game night?", fake: "Which snack gets left untouched?", opts: ["Nachos", "Pizza", "Cookies", "Pretzels"] },
  { kind: "choice", crew: "Best way to spend a surprise day off?", fake: "Most annoying weekend errand?", opts: ["Road trip", "Sleeping in", "Beach day", "Game marathon"] },
  { kind: "rate", crew: "Rate how competitive this group is (1–10).", fake: "Rate how punctual this group is (1–10).", low: "Chill", high: "Extreme" },
  { kind: "rate", crew: "Rate your poker face (1–10).", fake: "Rate how fast you spill gossip (1–10).", low: "Zero", high: "Pro" },
  { kind: "word", crew: "One-word theme for the next group vacation.", fake: "One-word summary of Monday morning." },
  { kind: "choice", crew: "What breaks first on a road trip?", fake: "What saves a boring road trip?", opts: ["The playlist", "The GPS", "The snack bag", "The group chat"] },
];

export const BUILTIN_COUPLES = [
  { q: "When running late, what is {subject} usually doing?", opts: ["Checking their phone", "Hunting for keys or shoes"] },
  { q: "On a long drive, how does {subject} handle directions?", opts: ["Follows GPS blindly", "Claims to know a shortcut"] },
  { q: "When picking dinner, what does {subject} really want?", opts: ["The usual favorite", "Something completely new"] },
  { q: "In a sudden crisis, what is {subject}'s first move?", opts: ["Make a checklist", "Wing it with pure confidence"] },
  { q: "How does {subject} react to a chaotic group-chat message?", opts: ["Instant paragraph", "Single emoji reaction"] },
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const SLUG_RE = /^[a-z0-9-]+$/;
const AVATAR_EXTS = [".png", ".jpg", ".jpeg", ".webp"];

export function validateConfig(raw, label = "friends.config.json") {
  const errors = [];
  const warnings = [];

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { valid: false, errors: [`${label}: root value must be a JSON object`], warnings, normalized: null };
  }

  if (raw.schemaVersion !== 1) {
    errors.push(`${label}: schemaVersion must be 1`);
  }

  // Game metadata
  const game = raw.game && typeof raw.game === "object" ? raw.game : {};
  if (!game.title || typeof game.title !== "string" || game.title.trim().length === 0 || game.title.length > 40) {
    errors.push(`${label}: game.title is required and must be 1–40 characters`);
  }
  const hostName = typeof game.hostName === "string" && game.hostName.trim() ? game.hostName.trim().slice(0, 24) : "N.O.V.A.";
  const hangoutSpot = typeof game.hangoutSpot === "string" && game.hangoutSpot.trim() ? game.hangoutSpot.trim().slice(0, 48) : "The Diner";
  const roastLevel = Number.isInteger(game.roastLevel) && game.roastLevel >= 1 && game.roastLevel <= 5 ? game.roastLevel : 3;

  // Players (4-6)
  if (!Array.isArray(raw.players) || raw.players.length < 4 || raw.players.length > 6) {
    errors.push(`${label}: players must be an array of 4 to 6 friends`);
  }

  const seenIds = new Set();
  const seenNames = new Set();
  const players = [];

  if (Array.isArray(raw.players)) {
    raw.players.forEach((p, idx) => {
      if (!p || typeof p !== "object") {
        errors.push(`${label}: players[${idx}] must be an object`);
        return;
      }
      const name = typeof p.name === "string" ? p.name.trim() : "";
      if (!name || name.length > 24) {
        errors.push(`${label}: players[${idx}].name is required (1–24 chars)`);
      }
      const id = typeof p.id === "string" && p.id.trim()
        ? p.id.trim().toLowerCase()
        : name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

      if (!id || !SLUG_RE.test(id)) {
        errors.push(`${label}: players[${idx}].id must be a lowercase slug like "maya" or "player-1"`);
      } else if (seenIds.has(id)) {
        errors.push(`${label}: duplicate player id "${id}"`);
      } else {
        seenIds.add(id);
      }

      if (name) {
        const lowerName = name.toLowerCase();
        if (seenNames.has(lowerName)) {
          errors.push(`${label}: duplicate player name "${name}"`);
        } else {
          seenNames.add(lowerName);
        }
      }

      const color = p.color ?? DEFAULT_COLORS[idx % DEFAULT_COLORS.length];
      if (typeof color !== "string" || !HEX_RE.test(color)) {
        errors.push(`${label}: players[${idx}].color must be a hex color like #ffbf26`);
      }

      players.push({
        id,
        name: name || `Player ${idx + 1}`,
        nickname: typeof p.nickname === "string" && p.nickname.trim() ? p.nickname.trim().slice(0, 28) : "",
        pronouns: typeof p.pronouns === "string" ? p.pronouns.trim().slice(0, 20) : "",
        color: typeof color === "string" && HEX_RE.test(color) ? color : DEFAULT_COLORS[idx % DEFAULT_COLORS.length],
        emoji: typeof p.emoji === "string" && p.emoji.trim() ? p.emoji.trim().slice(0, 8) : DEFAULT_EMOJIS[idx % DEFAULT_EMOJIS.length],
        role: typeof p.role === "string" && p.role.trim() ? p.role.trim().slice(0, 32) : "Crew",
        bio: typeof p.bio === "string" ? p.bio.trim().slice(0, 160) : "",
        jokes: Array.isArray(p.jokes) ? p.jokes.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim()) : [],
        winLines: Array.isArray(p.winLines) ? p.winLines.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim()) : [],
        missLines: Array.isArray(p.missLines) ? p.missLines.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim()) : [],
      });
    });
  }

  // Couples validation
  const couples = [];
  const usedInCouple = new Set();
  if (raw.couples !== undefined) {
    if (!Array.isArray(raw.couples)) {
      errors.push(`${label}: couples must be an array`);
    } else {
      raw.couples.forEach((c, idx) => {
        if (!c || typeof c !== "object" || typeof c.a !== "string" || typeof c.b !== "string") {
          errors.push(`${label}: couples[${idx}] must have string player ids "a" and "b"`);
          return;
        }
        if (c.a === c.b) {
          errors.push(`${label}: couples[${idx}] cannot pair "${c.a}" with themselves`);
          return;
        }
        if (!seenIds.has(c.a) || !seenIds.has(c.b)) {
          errors.push(`${label}: couples[${idx}] references unknown player id ("${c.a}", "${c.b}")`);
          return;
        }
        if (usedInCouple.has(c.a) || usedInCouple.has(c.b)) {
          errors.push(`${label}: couples[${idx}] overlaps with another pair`);
          return;
        }
        usedInCouple.add(c.a);
        usedInCouple.add(c.b);
        const pa = players.find((p) => p.id === c.a);
        const pb = players.find((p) => p.id === c.b);
        couples.push({
          a: c.a,
          b: c.b,
          name: typeof c.name === "string" && c.name.trim() ? c.name.trim().slice(0, 40) : `${pa?.name ?? c.a} & ${pb?.name ?? c.b}`,
        });
      });
    }
  }

  // Modes
  const rawModes = raw.modes && typeof raw.modes === "object" ? raw.modes : {};
  const modes = {
    campaign: rawModes.campaign !== false,
    trust: rawModes.trust !== false,
    court: rawModes.court !== false,
    therapy: rawModes.therapy !== false,
    imposter: rawModes.imposter !== false,
  };
  if (!Object.values(modes).some(Boolean)) {
    errors.push(`${label}: at least one game mode must be enabled`);
  }

  // Prompts
  const rawPrompts = raw.prompts && typeof raw.prompts === "object" ? raw.prompts : {};
  const promptMode = rawPrompts.mode === "replace" ? "replace" : "append";

  const userCourt = Array.isArray(rawPrompts.court) ? rawPrompts.court.filter((s) => typeof s === "string" && s.trim()) : [];
  let court = promptMode === "replace" ? userCourt : [...userCourt, ...BUILTIN_COURT];
  if (court.length === 0) {
    warnings.push(`${label}: prompts.court was empty in replace mode; falling back to built-in questions`);
    court = [...BUILTIN_COURT];
  }

  const userImposter = [];
  if (Array.isArray(rawPrompts.imposter)) {
    rawPrompts.imposter.forEach((p, idx) => {
      if (!p || typeof p !== "object") {
        errors.push(`${label}: prompts.imposter[${idx}] must be an object`);
        return;
      }
      if (!["choice", "rate", "word"].includes(p.kind)) {
        errors.push(`${label}: prompts.imposter[${idx}].kind must be "choice", "rate", or "word"`);
        return;
      }
      if (typeof p.crew !== "string" || !p.crew.trim() || typeof p.fake !== "string" || !p.fake.trim()) {
        errors.push(`${label}: prompts.imposter[${idx}] needs non-empty "crew" and "fake" prompts`);
        return;
      }
      if (p.crew.trim() === p.fake.trim()) {
        errors.push(`${label}: prompts.imposter[${idx}].crew and fake must differ`);
        return;
      }
      if (p.kind === "choice" && (!Array.isArray(p.opts) || p.opts.length < 2)) {
        errors.push(`${label}: prompts.imposter[${idx}] choice prompt needs at least 2 opts`);
        return;
      }
      userImposter.push(p);
    });
  }
  let imposter = promptMode === "replace" ? userImposter : [...userImposter, ...BUILTIN_IMPOSTER];
  if (imposter.length === 0) {
    warnings.push(`${label}: prompts.imposter was empty in replace mode; falling back to built-in prompts`);
    imposter = [...BUILTIN_IMPOSTER];
  }

  const userCouples = [];
  if (Array.isArray(rawPrompts.couples)) {
    rawPrompts.couples.forEach((p, idx) => {
      if (!p || typeof p !== "object" || typeof p.q !== "string" || !p.q.trim()) {
        errors.push(`${label}: prompts.couples[${idx}].q must be a non-empty string`);
        return;
      }
      if (!Array.isArray(p.opts) || p.opts.length !== 2) {
        errors.push(`${label}: prompts.couples[${idx}].opts must have exactly 2 options`);
        return;
      }
      userCouples.push(p);
    });
  }
  let couplesPrompts = promptMode === "replace" ? userCouples : [...userCouples, ...BUILTIN_COUPLES];
  if (couplesPrompts.length === 0) {
    couplesPrompts = [...BUILTIN_COUPLES];
  }

  // Story
  const rawStory = raw.story && typeof raw.story === "object" ? raw.story : {};
  const defaultChapters = [
    { title: "Rough Liftoff", blurb: "Everything is beeping and nobody read the manual." },
    { title: "Signal Scramble", blurb: "Someone is jamming the comms — or just mashing buttons." },
    { title: "The Rescue Rover", blurb: "The backup rover is rattling like a shopping cart in orbit." },
    { title: "Trust Nobody", blurb: "One crewmate is secretly sabotaging the repairs." },
    { title: "Final Burn", blurb: "Synchronize the jump and land before midnight." },
  ];
  const chapters = Array.isArray(rawStory.chapters) && rawStory.chapters.length === 5
    ? rawStory.chapters.map((c, idx) => ({
        title: typeof c?.title === "string" && c.title.trim() ? c.title.trim() : defaultChapters[idx].title,
        blurb: typeof c?.blurb === "string" && c.blurb.trim() ? c.blurb.trim() : defaultChapters[idx].blurb,
      }))
    : defaultChapters;

  const story = {
    title: typeof rawStory.title === "string" && rawStory.title.trim() ? rawStory.title.trim() : "Mission Meltdown",
    destination: typeof rawStory.destination === "string" && rawStory.destination.trim() ? rawStory.destination.trim() : hangoutSpot,
    vehicle: typeof rawStory.vehicle === "string" && rawStory.vehicle.trim() ? rawStory.vehicle.trim() : "shuttle",
    intro: typeof rawStory.intro === "string" && rawStory.intro.trim()
      ? rawStory.intro.trim()
      : `${hostName} here. Keep the systems alive and get this crew back to ${hangoutSpot} in one piece.`,
    chapters,
  };

  const features = {
    emergencyCourt: raw.features?.emergencyCourt !== false,
    nextNightMemory: raw.features?.nextNightMemory !== false,
    postgameRecap: raw.features?.postgameRecap !== false,
  };

  const audio = {
    provider: ["auto", "browser", "off"].includes(raw.audio?.provider) ? raw.audio.provider : "auto",
  };

  const rosterHash = crypto
    .createHash("sha256")
    .update(players.map((p) => p.id).join(","))
    .digest("hex")
    .slice(0, 12);

  const normalized = {
    schemaVersion: 1,
    rosterHash,
    game: {
      title: typeof game.title === "string" ? game.title.trim() : "Friends Party Arcade",
      tagline: typeof game.tagline === "string" && game.tagline.trim() ? game.tagline.trim() : "Scan the QR code. Trust nobody. Blame your friends.",
      hostName,
      hangoutSpot,
      roastLevel,
      theme: ["neon-space", "retro-synth", "midnight-gold"].includes(game.theme) ? game.theme : "neon-space",
    },
    lobby: {
      allowPartialCrew: raw.lobby?.allowPartialCrew !== false,
    },
    players,
    couples,
    modes,
    story,
    prompts: {
      mode: promptMode,
      court,
      imposter,
      couples: couplesPrompts,
    },
    features,
    audio,
  };

  return { valid: errors.length === 0, errors, warnings, normalized };
}

export function discoverLocalAvatars(rootDir, players) {
  const dir = path.join(rootDir, "local-assets", "avatars");
  const found = {};
  if (!fs.existsSync(dir)) return found;
  for (const p of players) {
    for (const ext of AVATAR_EXTS) {
      const candidate = path.join(dir, `${p.id}${ext}`);
      if (fs.existsSync(candidate)) {
        found[p.id] = `/local-avatars/${p.id}${ext}`;
        break;
      }
    }
  }
  return found;
}

export function loadActiveConfig(rootDir) {
  const localPath = path.join(rootDir, "friends.local.json");
  const defaultPath = path.join(rootDir, "friends.config.json");
  const activePath = fs.existsSync(localPath) ? localPath : defaultPath;
  const label = path.basename(activePath);

  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(activePath, "utf8"));
  } catch (err) {
    return {
      valid: false,
      source: label,
      errors: [`${label}: invalid JSON — ${err.message}`],
      warnings: [],
      config: null,
    };
  }

  const res = validateConfig(raw, label);
  if (!res.valid) {
    return { valid: false, source: label, errors: res.errors, warnings: res.warnings, config: null };
  }

  const avatarMap = discoverLocalAvatars(rootDir, res.normalized.players);
  for (const p of res.normalized.players) {
    p.avatarUrl = avatarMap[p.id] || null;
  }

  return {
    valid: true,
    source: label,
    errors: [],
    warnings: res.warnings,
    config: res.normalized,
  };
}

export function publicProjection(cfg) {
  return {
    rosterHash: cfg.rosterHash,
    game: cfg.game,
    lobby: cfg.lobby,
    players: cfg.players.map((p) => ({
      id: p.id,
      name: p.name,
      nickname: p.nickname,
      pronouns: p.pronouns,
      color: p.color,
      emoji: p.emoji,
      role: p.role,
      bio: p.bio,
      avatarUrl: p.avatarUrl || null,
    })),
    couples: cfg.couples,
    modes: cfg.modes,
    story: {
      title: cfg.story.title,
      destination: cfg.story.destination,
      vehicle: cfg.story.vehicle,
      chapters: cfg.story.chapters,
    },
    features: cfg.features,
    audio: cfg.audio,
  };
}
