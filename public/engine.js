// Shared 4-6 player party game engine (runs in both browser TV host and Node tests)

export const MODE_META = [
  {
    id: "campaign",
    title: "Mission Meltdown",
    badge: "Co-op Story",
    tagline: "5-chapter crew crisis. Fix consoles, survive emergencies, trust nobody.",
    accent: "#ffbf26",
  },
  {
    id: "trust",
    title: "Trust Nobody",
    badge: "Social Deduction",
    tagline: "Repair ship sectors with your partner's clues, then vote out the hidden saboteur.",
    accent: "#ff5c77",
  },
  {
    id: "court",
    title: "Friendship Court",
    badge: "Party Vote",
    tagline: "Vote in private on who fits the charge. Match the room's top pick to score.",
    accent: "#4ddaff",
  },
  {
    id: "therapy",
    title: "Couples Therapy",
    badge: "Duos & Counselors",
    tagline: "Partners try to match answers while everyone else bets on whether they sync.",
    accent: "#ff72c6",
  },
  {
    id: "imposter",
    title: "Imposter Check",
    badge: "Quick Bluff",
    tagline: "One player secretly gets a slightly different prompt. Spot the odd answer out.",
    accent: "#6be5a6",
  },
];

export const STATIONS = [
  { name: "Signal Lock", kind: "code", clueLabel: "Target Sequence" },
  { name: "Coolant Valve", kind: "level", clueLabel: "Safe Pressure" },
  { name: "Star Compass", kind: "dir", clueLabel: "Heading" },
  { name: "Reactor Sync", kind: "color", clueLabel: "Wire Order" },
  { name: "Shield Grid", kind: "code", clueLabel: "Override Key" },
  { name: "Thruster Trim", kind: "dir", clueLabel: "Vector" },
];

const SYMBOLS = ["◆", "▲", "●", "✚"];
const DIRS = ["NORTH", "EAST", "SOUTH", "WEST"];
const COLORS = ["GOLD", "CYAN", "ROSE", "MINT"];

export function thresholdsFor(playerCount) {
  const n = Math.max(4, Math.min(6, playerCount));
  if (n === 4) {
    return { repairsNeeded: 3, syncTaps: 3, catchVotes: 3, jurySize: 2, guiltyNeeded: 2 };
  }
  if (n === 6) {
    return { repairsNeeded: 5, syncTaps: 5, catchVotes: 4, jurySize: 4, guiltyNeeded: 3 };
  }
  return { repairsNeeded: 4, syncTaps: 4, catchVotes: 3, jurySize: 3, guiltyNeeded: 2 };
}

export function shuffle(arr, rng = Math.random) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function pick(arr, rng = Math.random) {
  return arr[Math.floor(rng() * arr.length)];
}

export function resolveCouples(cfg, activeSeats) {
  const activeSet = new Set(activeSeats);
  const idToSeat = new Map();
  cfg.players.forEach((p, idx) => idToSeat.set(p.id, idx));

  const pairs = [];
  const pairedSeats = new Set();

  for (const c of cfg.couples || []) {
    const a = idToSeat.get(c.a);
    const b = idToSeat.get(c.b);
    if (a !== undefined && b !== undefined && activeSet.has(a) && activeSet.has(b)) {
      pairs.push({ a, b, name: c.name || `${cfg.players[a].name} & ${cfg.players[b].name}` });
      pairedSeats.add(a);
      pairedSeats.add(b);
    }
  }

  // Fallback: if no configured couples are active, pair players automatically so the mode is still playable!
  if (pairs.length === 0 && activeSeats.length >= 4) {
    const sorted = [...activeSeats];
    pairs.push({
      a: sorted[0],
      b: sorted[1],
      name: `${cfg.players[sorted[0]].name} & ${cfg.players[sorted[1]].name}`,
    });
    pairedSeats.add(sorted[0]);
    pairedSeats.add(sorted[1]);
    if (sorted.length >= 5) {
      pairs.push({
        a: sorted[2],
        b: sorted[3],
        name: `${cfg.players[sorted[2]].name} & ${cfg.players[sorted[3]].name}`,
      });
      pairedSeats.add(sorted[2]);
      pairedSeats.add(sorted[3]);
    }
  }

  const counselors = activeSeats.filter((s) => !pairedSeats.has(s));
  return { pairs, counselors };
}

function makeStationPuzzle(stationIdx, rng = Math.random) {
  const st = STATIONS[stationIdx % STATIONS.length];
  if (st.kind === "code") {
    const seq = [pick(SYMBOLS, rng), pick(SYMBOLS, rng), pick(SYMBOLS, rng)];
    return {
      station: st.name,
      kind: "code",
      clueLabel: st.clueLabel,
      clue: seq.join("  "),
      options: SYMBOLS,
      target: seq,
      progress: [],
      fixed: false,
      jammed: false,
    };
  }
  if (st.kind === "level") {
    const target = 2 + Math.floor(rng() * 5); // 2..6
    return {
      station: st.name,
      kind: "level",
      clueLabel: st.clueLabel,
      clue: `Level ${target}`,
      options: ["1", "2", "3", "4", "5", "6"],
      target: [String(target)],
      progress: [],
      fixed: false,
      jammed: false,
    };
  }
  if (st.kind === "dir") {
    const seq = [pick(DIRS, rng), pick(DIRS, rng)];
    return {
      station: st.name,
      kind: "dir",
      clueLabel: st.clueLabel,
      clue: seq.join(" → "),
      options: DIRS,
      target: seq,
      progress: [],
      fixed: false,
      jammed: false,
    };
  }
  const seq = [pick(COLORS, rng), pick(COLORS, rng)];
  return {
    station: st.name,
    kind: "color",
    clueLabel: st.clueLabel,
    clue: seq.join(" → "),
    options: COLORS,
    target: seq,
    progress: [],
    fixed: false,
    jammed: false,
  };
}

export function createMatch(cfg, modeId, activeSeats, options = {}) {
  const rng = options.rng || Math.random;
  const seats = [...activeSeats].sort((a, b) => a - b);
  if (seats.length < 4 || seats.length > 6) {
    throw new Error(`Match requires 4 to 6 active players (got ${seats.length})`);
  }

  const thresholds = thresholdsFor(seats.length);
  const scores = {};
  for (const s of seats) scores[s] = 0;

  const state = {
    mode: modeId,
    seats,
    thresholds,
    scores,
    round: 0,
    totalRounds: modeId === "campaign" ? 5 : modeId === "court" ? 5 : modeId === "imposter" ? 3 : modeId === "therapy" ? 4 : 3,
    phase: "briefing", // briefing | active | reveal | vote | emergency_court | gameover
    headline: "",
    subline: "",
    narratorLine: "",
    clownHatSeat: null,
    events: [],
    misses: [],
    saboteur: modeId === "trust" || modeId === "campaign" ? pick(seats, rng) : null,
    jamsLeft: 2,
    puzzles: {},
    guideMap: {},
    answers: {},
    votes: {},
    courtDeck: shuffle(cfg.prompts.court, rng),
    imposterDeck: shuffle(cfg.prompts.imposter, rng),
    couplesDeck: shuffle(cfg.prompts.couples, rng),
    currentPrompt: null,
    imposterSeat: null,
    therapy: null,
    emergencyCourt: null,
    syncPressed: {},
    sectorsSaved: 0,
    winnerText: "",
    startedAt: Date.now(),
    phaseStartedAt: Date.now(),
  };

  // Mode briefing line
  if (modeId === "campaign") {
    state.headline = cfg.story.title;
    state.subline = `5 chapters • ${seats.length} players • Destination: ${cfg.story.destination}`;
    state.narratorLine = cfg.story.intro;
  } else if (modeId === "trust") {
    state.headline = "Trust Nobody";
    state.subline = `${thresholds.repairsNeeded} repairs save a sector • ${thresholds.catchVotes} votes catch the saboteur`;
    state.narratorLine = "Trust Nobody. Repair the ship sectors together, then vote out the hidden saboteur before time runs out.";
  } else if (modeId === "court") {
    state.headline = "Friendship Court";
    state.subline = `5 charges • Vote in private on your phone`;
    state.narratorLine = "Friendship Court. Read the charge on the TV and vote in private on your phone. Match the room to score.";
  } else if (modeId === "therapy") {
    const { pairs, counselors } = resolveCouples(cfg, seats);
    state.therapy = { pairs, counselors, pairIdx: 0, subjectSeat: null, partnerSeat: null, predictions: {} };
    state.totalRounds = Math.max(2, pairs.length * 2);
    state.headline = "Couples Therapy";
    state.subline = `${pairs.length} pair${pairs.length > 1 ? "s" : ""} • ${counselors.length} counselor${counselors.length === 1 ? "" : "s"}`;
    state.narratorLine = "Couples Therapy. One partner answers for the other while counselors predict whether they actually match.";
  } else if (modeId === "imposter") {
    state.headline = "Imposter Sanity Check";
    state.subline = `3 rounds • ${thresholds.catchVotes} votes to catch the imposter`;
    state.narratorLine = "Imposter Sanity Check. Everyone answers a prompt — except one imposter got a slightly different question. Spot the odd answer out.";
  }

  return state;
}

export function startRound(cfg, state, rng = Math.random) {
  state.answers = {};
  state.votes = {};
  state.syncPressed = {};
  state.phaseStartedAt = Date.now();

  if (state.mode === "court") {
    const q = state.courtDeck[state.round % state.courtDeck.length];
    state.currentPrompt = { text: q };
    state.phase = "active";
    state.headline = `Charge ${state.round + 1} of ${state.totalRounds}`;
    state.subline = q;
    state.narratorLine = q;
    return state;
  }

  if (state.mode === "imposter") {
    const prompt = state.imposterDeck[state.round % state.imposterDeck.length];
    state.currentPrompt = prompt;
    state.imposterSeat = pick(state.seats, rng);
    state.phase = "active";
    state.headline = `Sanity Check ${state.round + 1} of ${state.totalRounds}`;
    state.subline = "Check your phone — answer privately!";
    state.narratorLine = `Round ${state.round + 1}. Everyone answer your prompt on your phone. One of you got a sneaky twist.`;
    return state;
  }

  if (state.mode === "therapy") {
    const t = state.therapy;
    const pair = t.pairs[state.round % t.pairs.length];
    const flip = Math.floor(state.round / t.pairs.length) % 2 === 1;
    t.subjectSeat = flip ? pair.b : pair.a;
    t.partnerSeat = flip ? pair.a : pair.b;
    t.predictions = {};
    const subjectName = cfg.players[t.subjectSeat].name;
    const raw = state.couplesDeck[state.round % state.couplesDeck.length];
    const qText = raw.q
      .replaceAll("{subject}", subjectName)
      .replaceAll("{hangoutSpot}", cfg.game.hangoutSpot);
    state.currentPrompt = { text: qText, opts: raw.opts };
    state.phase = "active";
    state.headline = `Session ${state.round + 1}: ${pair.name}`;
    state.subline = qText;
    state.narratorLine = `${pair.name}, you're on the couch. ${qText}`;
    return state;
  }

  // Trust Nobody & Campaign (Mission Meltdown) share console repair mechanics!
  state.puzzles = {};
  state.guideMap = {};
  const n = state.seats.length;
  for (let idx = 0; idx < n; idx++) {
    const seat = state.seats[idx];
    const partnerSeat = state.seats[(idx + 1) % n];
    state.puzzles[seat] = makeStationPuzzle(idx + state.round, rng);
    state.guideMap[seat] = partnerSeat;
  }
  state.phase = "active";

  if (state.mode === "campaign") {
    const ch = cfg.story.chapters[state.round] || { title: `Chapter ${state.round + 1}`, blurb: "Fix the consoles!" };
    state.headline = `Chapter ${state.round + 1}: ${ch.title}`;
    state.subline = `${ch.blurb} (${state.thresholds.repairsNeeded} repairs needed)`;
    state.narratorLine = `${ch.title}. ${ch.blurb}`;
  } else {
    state.headline = `Sector ${state.round + 1} of ${state.totalRounds}`;
    state.subline = `Fix ${state.thresholds.repairsNeeded} of ${state.seats.length} stations. Ask your partner for clues!`;
    state.narratorLine = `Sector ${state.round + 1} alarms are live. Talk to your partner and repair ${state.thresholds.repairsNeeded} stations.`;
  }
  return state;
}

export function triggerEmergencyCourt(cfg, state, accusedSeat, chargeText) {
  const jury = state.seats.filter((s) => s !== accusedSeat).slice(0, state.thresholds.jurySize);
  state.emergencyCourt = {
    accusedSeat,
    charge: chargeText,
    jury,
    votes: {},
    guiltyNeeded: state.thresholds.guiltyNeeded,
  };
  state.phase = "emergency_court";
  state.headline = `🚨 EMERGENCY COURT: ${cfg.players[accusedSeat].name}`;
  state.subline = chargeText;
  state.narratorLine = `Emergency Court is in session. ${cfg.players[accusedSeat].name} is charged with: ${chargeText}`;
  return state;
}

export function applyInput(cfg, state, seat, input) {
  if (!state || !state.seats.includes(seat)) return { changed: false };
  if (!input || typeof input !== "object") return { changed: false };

  // Emergency Court voting
  if (state.phase === "emergency_court" && input.type === "verdict") {
    const ec = state.emergencyCourt;
    if (!ec || !ec.jury.includes(seat)) return { changed: false };
    const v = input.value === "guilty" ? "guilty" : "innocent";
    ec.votes[seat] = v;

    if (Object.keys(ec.votes).length >= ec.jury.length) {
      const guiltyCount = Object.values(ec.votes).filter((x) => x === "guilty").length;
      const guilty = guiltyCount >= ec.guiltyNeeded;
      if (guilty) {
        state.clownHatSeat = ec.accusedSeat;
        state.narratorLine = `Guilty! ${cfg.players[ec.accusedSeat].name} takes the clown hat for this round!`;
        state.events.push({ kind: "clown_hat", seat: ec.accusedSeat, round: state.round });
      } else {
        state.narratorLine = `Not guilty! ${cfg.players[ec.accusedSeat].name} walks free.`;
      }
      state.phase = "reveal";
      state.headline = guilty
        ? `🤡 GUILTY: ${cfg.players[ec.accusedSeat].name} wears the Clown Hat!`
        : `✅ ACQUITTED: ${cfg.players[ec.accusedSeat].name} walks free!`;
      state.subline = `Verdict: ${guiltyCount} Guilty / ${ec.jury.length - guiltyCount} Not Guilty`;
      state.emergencyCourt = null;
    }
    return { changed: true };
  }

  // Friendship Court
  if (state.mode === "court" && state.phase === "active" && input.type === "vote") {
    const target = Number(input.value);
    if (!state.seats.includes(target)) return { changed: false };
    state.votes[seat] = target;
    if (Object.keys(state.votes).length >= state.seats.length) {
      const tally = {};
      for (const v of Object.values(state.votes)) tally[v] = (tally[v] || 0) + 1;
      const maxVotes = Math.max(...Object.values(tally));
      const winners = Object.keys(tally).map(Number).filter((k) => tally[k] === maxVotes);
      for (const [voter, pickSeat] of Object.entries(state.votes)) {
        if (winners.includes(pickSeat)) state.scores[Number(voter)] += 1;
      }
      const winnerNames = winners.map((s) => cfg.players[s].name).join(" & ");
      state.clownHatSeat = winners[0];
      state.phase = "reveal";
      state.headline = `The Room Picked: ${winnerNames}!`;
      state.subline = `${maxVotes} vote${maxVotes === 1 ? "" : "s"} — Everyone who matched scored +1 pt.`;
      const p = cfg.players[winners[0]];
      state.narratorLine = p.jokes?.[0] || `The room unanimously points at ${winnerNames}.`;
      state.events.push({ kind: "court_pick", seat: winners[0], round: state.round });
    }
    return { changed: true };
  }

  // Imposter / Sanity Check
  if (state.mode === "imposter") {
    if (state.phase === "active" && input.type === "answer") {
      const val = String(input.value ?? "").trim().slice(0, 32);
      if (!val) return { changed: false };
      state.answers[seat] = val;
      if (Object.keys(state.answers).length >= state.seats.length) {
        state.phase = "vote";
        state.headline = "Spot the Imposter!";
        state.subline = `Crew Prompt: "${state.currentPrompt.crew}" — Vote for who got the fake prompt!`;
        state.narratorLine = "All answers are in. Look at the TV, grill each other, and vote for the imposter.";
      }
      return { changed: true };
    }
    if (state.phase === "vote" && input.type === "vote") {
      const target = Number(input.value);
      if (!state.seats.includes(target) || target === seat) return { changed: false };
      state.votes[seat] = target;
      if (Object.keys(state.votes).length >= state.seats.length) {
        const votesOnImposter = Object.values(state.votes).filter((v) => v === state.imposterSeat).length;
        const caught = votesOnImposter >= state.thresholds.catchVotes;
        if (caught) {
          for (const [voter, pickSeat] of Object.entries(state.votes)) {
            if (pickSeat === state.imposterSeat) state.scores[Number(voter)] += 2;
          }
          state.clownHatSeat = state.imposterSeat;
        } else {
          state.scores[state.imposterSeat] += 3;
        }
        const impName = cfg.players[state.imposterSeat].name;
        state.phase = "reveal";
        state.headline = caught ? `🎯 CAUGHT! ${impName} was the Imposter!` : `😈 ESCAPED! ${impName} fooled the room!`;
        state.subline = `Fake prompt was: "${state.currentPrompt.fake}" (${votesOnImposter}/${state.thresholds.catchVotes} votes needed)`;
        state.narratorLine = caught
          ? `Busted! ${impName} had the fake prompt and takes the clown hat.`
          : `${impName} pulled off the bluff and steals 3 points!`;
        state.events.push({ kind: caught ? "imposter_caught" : "imposter_escaped", seat: state.imposterSeat });
      }
      return { changed: true };
    }
  }

  // Couples Therapy
  if (state.mode === "therapy" && state.phase === "active") {
    const t = state.therapy;
    if (input.type === "answer" && (seat === t.subjectSeat || seat === t.partnerSeat)) {
      const idx = Number(input.value);
      if (idx !== 0 && idx !== 1) return { changed: false };
      state.answers[seat] = idx;
    } else if (input.type === "predict" && t.counselors.includes(seat)) {
      t.predictions[seat] = input.value === "match" ? "match" : "clash";
    } else {
      return { changed: false };
    }

    const pairDone = state.answers[t.subjectSeat] !== undefined && state.answers[t.partnerSeat] !== undefined;
    const counselorsDone = t.counselors.every((c) => t.predictions[c] !== undefined);
    if (pairDone && counselorsDone) {
      const matched = state.answers[t.subjectSeat] === state.answers[t.partnerSeat];
      if (matched) {
        state.scores[t.subjectSeat] += 2;
        state.scores[t.partnerSeat] += 2;
      }
      for (const c of t.counselors) {
        if ((matched && t.predictions[c] === "match") || (!matched && t.predictions[c] === "clash")) {
          state.scores[c] += 2;
        }
      }
      const subName = cfg.players[t.subjectSeat].name;
      const partName = cfg.players[t.partnerSeat].name;
      const subAns = state.currentPrompt.opts[state.answers[t.subjectSeat]];
      const partAns = state.currentPrompt.opts[state.answers[t.partnerSeat]];
      state.phase = "reveal";
      state.headline = matched ? `💖 SYNCED! ${subName} & ${partName} matched!` : `💥 CLASH! ${subName} & ${partName} disagreed!`;
      state.subline = `${subName}: "${subAns}" vs ${partName}: "${partAns}"`;
      state.narratorLine = matched
        ? `Telepathy confirmed! ${subName} and ${partName} both picked ${subAns}.`
        : `Awkward silence on the couch! ${subName} picked ${subAns}, while ${partName} guessed ${partAns}.`;
    }
    return { changed: true };
  }

  // Trust Nobody & Mission Meltdown (Campaign)
  if ((state.mode === "trust" || state.mode === "campaign") && state.phase === "active") {
    if (input.type === "jam" && seat === state.saboteur && state.jamsLeft > 0) {
      const target = Number(input.value);
      const puz = state.puzzles[target];
      if (!puz || puz.fixed || target === seat) return { changed: false };
      puz.progress = [];
      puz.jammed = true;
      state.jamsLeft -= 1;
      state.events.push({ kind: "sabotage", target, round: state.round });
      return { changed: true };
    }

    if (input.type === "console") {
      const puz = state.puzzles[seat];
      if (!puz || puz.fixed) return { changed: false };
      puz.jammed = false;
      const val = String(input.value ?? "");
      const expected = puz.target[puz.progress.length];
      if (val === expected) {
        puz.progress.push(val);
        if (puz.progress.length >= puz.target.length) {
          puz.fixed = true;
          state.scores[seat] += 1;
        }
      } else {
        puz.progress = [];
        state.misses.push({
          seat,
          station: puz.station,
          charge: `Blew a fuse at ${puz.station}`,
          used: false,
        });
      }

      const fixedCount = Object.values(state.puzzles).filter((p) => p.fixed).length;
      if (fixedCount >= state.thresholds.repairsNeeded) {
        state.sectorsSaved += 1;
        // Check if Emergency Court should trigger on a recorded miss
        const pendingMiss = cfg.features.emergencyCourt ? state.misses.find((m) => !m.used) : null;
        if (pendingMiss && state.round < state.totalRounds - 1) {
          pendingMiss.used = true;
          triggerEmergencyCourt(cfg, state, pendingMiss.seat, pendingMiss.charge);
        } else if (state.mode === "trust" && state.round === state.totalRounds - 1) {
          state.phase = "vote";
          state.headline = "Vote Out the Saboteur!";
          state.subline = `${state.sectorsSaved} sectors saved — ${state.thresholds.catchVotes} votes needed to catch the traitor!`;
          state.narratorLine = "Repairs are done. Time to expose the saboteur. Cast your vote on your phone!";
        } else {
          state.phase = "reveal";
          state.headline = `✅ Sector ${state.round + 1} Stabilized!`;
          state.subline = `${fixedCount}/${state.seats.length} consoles repaired.`;
          state.narratorLine = `Nice work, crew! Sector ${state.round + 1} is back online.`;
        }
      }
      return { changed: true };
    }
  }

  // Trust Nobody Final Saboteur Vote
  if (state.mode === "trust" && state.phase === "vote" && input.type === "vote") {
    const target = Number(input.value);
    if (!state.seats.includes(target) || target === seat) return { changed: false };
    state.votes[seat] = target;
    if (Object.keys(state.votes).length >= state.seats.length) {
      const votesOnSab = Object.values(state.votes).filter((v) => v === state.saboteur).length;
      const caught = votesOnSab >= state.thresholds.catchVotes;
      if (caught) {
        for (const [voter, pickSeat] of Object.entries(state.votes)) {
          if (pickSeat === state.saboteur) state.scores[Number(voter)] += 3;
        }
        state.clownHatSeat = state.saboteur;
      } else {
        state.scores[state.saboteur] += 4;
      }
      const sabName = cfg.players[state.saboteur].name;
      state.phase = "gameover";
      state.headline = caught ? `🛡️ CREW WINS! ${sabName} was the Saboteur!` : `🔥 SABOTEUR WINS! ${sabName} got away with it!`;
      state.subline = `${votesOnSab} votes on ${sabName} (${state.thresholds.catchVotes} needed)`;
      state.winnerText = state.headline;
      state.narratorLine = caught
        ? `Justice served! ${sabName} was sabotaging the ship the whole time.`
        : `Total betrayal! ${sabName} fooled the entire crew!`;
    }
    return { changed: true };
  }

  return { changed: false };
}

export function advancePhase(cfg, state, rng = Math.random) {
  if (state.phase === "briefing") {
    return startRound(cfg, state, rng);
  }
  if (state.phase === "reveal") {
    if (state.round + 1 >= state.totalRounds) {
      state.phase = "gameover";
      const ranked = [...state.seats].sort((a, b) => (state.scores[b] || 0) - (state.scores[a] || 0));
      const topScore = state.scores[ranked[0]] || 0;
      const winners = ranked.filter((s) => (state.scores[s] || 0) === topScore);
      const names = winners.map((s) => cfg.players[s].name).join(" & ");
      state.headline = `🏆 Winner: ${names}!`;
      state.subline = `Final top score: ${topScore} pts`;
      state.winnerText = state.headline;
      const winPlayer = cfg.players[winners[0]];
      state.narratorLine = winPlayer.winLines?.[0] || `Game over! ${names} takes the trophy tonight!`;
      return state;
    }
    state.round += 1;
    return startRound(cfg, state, rng);
  }
  return state;
}

/**
 * Privacy-safe phone view builder: NEVER exposes secret roles, fake prompts,
 * or other players' private answers before reveal.
 */
export function buildPhoneView(cfg, state, seat) {
  const player = cfg.players[seat];
  const base = {
    mode: state.mode,
    phase: state.phase,
    round: state.round + 1,
    totalRounds: state.totalRounds,
    seat,
    playerName: player.name,
    playerColor: player.color,
    score: state.scores[seat] || 0,
    clownHat: state.clownHatSeat === seat,
    headline: state.headline,
    subline: state.subline,
    roster: state.seats.map((s) => ({
      seat: s,
      id: cfg.players[s].id,
      name: cfg.players[s].name,
      color: cfg.players[s].color,
      emoji: cfg.players[s].emoji,
    })),
  };

  if (state.phase === "briefing" || state.phase === "reveal" || state.phase === "gameover") {
    return { ...base, action: "wait", prompt: state.subline };
  }

  if (state.phase === "emergency_court") {
    const ec = state.emergencyCourt;
    const isJury = ec.jury.includes(seat);
    return {
      ...base,
      action: isJury ? (ec.votes[seat] ? "voted" : "verdict") : "accused",
      accusedName: cfg.players[ec.accusedSeat].name,
      charge: ec.charge,
      myVote: ec.votes[seat] || null,
    };
  }

  if (state.mode === "court" && state.phase === "active") {
    return {
      ...base,
      action: state.votes[seat] !== undefined ? "voted" : "vote_player",
      allowSelf: true,
      prompt: state.currentPrompt.text,
      myVote: state.votes[seat] ?? null,
    };
  }

  if (state.mode === "imposter") {
    const isImposter = seat === state.imposterSeat;
    if (state.phase === "active") {
      return {
        ...base,
        action: state.answers[seat] !== undefined ? "voted" : "imposter_answer",
        promptKind: state.currentPrompt.kind,
        prompt: isImposter ? state.currentPrompt.fake : state.currentPrompt.crew,
        opts: state.currentPrompt.opts || null,
        low: state.currentPrompt.low || "1",
        high: state.currentPrompt.high || "10",
        myAnswer: state.answers[seat] ?? null,
      };
    }
    if (state.phase === "vote") {
      return {
        ...base,
        action: state.votes[seat] !== undefined ? "voted" : "vote_player",
        allowSelf: false,
        prompt: "Vote for the Imposter!",
        myVote: state.votes[seat] ?? null,
      };
    }
  }

  if (state.mode === "therapy" && state.phase === "active") {
    const t = state.therapy;
    if (seat === t.subjectSeat || seat === t.partnerSeat) {
      return {
        ...base,
        action: state.answers[seat] !== undefined ? "voted" : "therapy_answer",
        roleLabel: seat === t.subjectSeat ? "You are the Subject" : `Guess for ${cfg.players[t.subjectSeat].name}`,
        prompt: state.currentPrompt.text,
        opts: state.currentPrompt.opts,
        myAnswer: state.answers[seat] ?? null,
      };
    }
    return {
      ...base,
      action: t.predictions[seat] !== undefined ? "voted" : "therapy_predict",
      roleLabel: "Counselor Forecast",
      prompt: `Will ${cfg.players[t.subjectSeat].name} & ${cfg.players[t.partnerSeat].name} match?`,
      myAnswer: t.predictions[seat] ?? null,
    };
  }

  if (state.mode === "trust" || state.mode === "campaign") {
    if (state.phase === "vote") {
      return {
        ...base,
        action: state.votes[seat] !== undefined ? "voted" : "vote_player",
        allowSelf: false,
        prompt: "Vote for the hidden Saboteur!",
        myVote: state.votes[seat] ?? null,
      };
    }
    const myPuz = state.puzzles[seat];
    const partnerSeat = state.guideMap[seat];
    const partnerPuz = state.puzzles[partnerSeat];
    const isSab = seat === state.saboteur;
    return {
      ...base,
      action: "console",
      roleLabel: isSab ? "SECRET SABOTEUR" : "CREW ENGINEER",
      isSaboteur: isSab,
      jamsLeft: isSab ? state.jamsLeft : 0,
      console: {
        station: myPuz.station,
        options: myPuz.options,
        progressCount: myPuz.progress.length,
        targetCount: myPuz.target.length,
        fixed: myPuz.fixed,
        jammed: myPuz.jammed,
      },
      guide: {
        partnerName: cfg.players[partnerSeat].name,
        station: partnerPuz.station,
        clueLabel: partnerPuz.clueLabel,
        clue: partnerPuz.clue,
        fixed: partnerPuz.fixed,
      },
    };
  }

  return base;
}

/**
 * Drives bot seats in 1-click Solo Bot Preview mode.
 */
export function stepBots(cfg, state, botSeats, rng = Math.random) {
  let acted = false;
  for (const seat of botSeats) {
    if (!state.seats.includes(seat)) continue;

    if (state.phase === "emergency_court" && state.emergencyCourt?.jury.includes(seat) && !state.emergencyCourt.votes[seat]) {
      applyInput(cfg, state, seat, { type: "verdict", value: rng() > 0.35 ? "guilty" : "innocent" });
      acted = true;
      continue;
    }

    if (state.mode === "court" && state.phase === "active" && state.votes[seat] === undefined) {
      applyInput(cfg, state, seat, { type: "vote", value: pick(state.seats, rng) });
      acted = true;
      continue;
    }

    if (state.mode === "imposter") {
      if (state.phase === "active" && state.answers[seat] === undefined) {
        const p = state.currentPrompt;
        let val = "Chaos";
        if (p.kind === "choice") val = pick(p.opts, rng);
        else if (p.kind === "rate") val = String(1 + Math.floor(rng() * 10));
        else val = pick(["Vibes", "Tacos", "Chaos", "Coffee", "Legend"], rng);
        applyInput(cfg, state, seat, { type: "answer", value: val });
        acted = true;
        continue;
      }
      if (state.phase === "vote" && state.votes[seat] === undefined) {
        const choices = state.seats.filter((s) => s !== seat);
        applyInput(cfg, state, seat, { type: "vote", value: pick(choices, rng) });
        acted = true;
        continue;
      }
    }

    if (state.mode === "therapy" && state.phase === "active") {
      const t = state.therapy;
      if ((seat === t.subjectSeat || seat === t.partnerSeat) && state.answers[seat] === undefined) {
        applyInput(cfg, state, seat, { type: "answer", value: rng() > 0.45 ? 0 : 1 });
        acted = true;
        continue;
      }
      if (t.counselors.includes(seat) && t.predictions[seat] === undefined) {
        applyInput(cfg, state, seat, { type: "predict", value: rng() > 0.5 ? "match" : "clash" });
        acted = true;
        continue;
      }
    }

    if ((state.mode === "trust" || state.mode === "campaign") && state.phase === "active") {
      const puz = state.puzzles[seat];
      if (puz && !puz.fixed) {
        const nextSym = puz.target[puz.progress.length];
        applyInput(cfg, state, seat, { type: "console", value: nextSym });
        acted = true;
        continue;
      }
    }

    if (state.mode === "trust" && state.phase === "vote" && state.votes[seat] === undefined) {
      const choices = state.seats.filter((s) => s !== seat);
      applyInput(cfg, state, seat, { type: "vote", value: pick(choices, rng) });
      acted = true;
      continue;
    }
  }
  return acted;
}
