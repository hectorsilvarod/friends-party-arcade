import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadActiveConfig, validateConfig } from "../server/config.mjs";
import {
  thresholdsFor,
  createMatch,
  startRound,
  applyInput,
  advancePhase,
  buildPhoneView,
  stepBots,
  triggerEmergencyCourt,
} from "../public/engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const { config } = loadActiveConfig(rootDir);

function seededRng(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

test("4, 5, and 6 player thresholds match specification", () => {
  assert.deepEqual(thresholdsFor(4), { repairsNeeded: 3, syncTaps: 3, catchVotes: 3, jurySize: 2, guiltyNeeded: 2 });
  assert.deepEqual(thresholdsFor(5), { repairsNeeded: 4, syncTaps: 4, catchVotes: 3, jurySize: 3, guiltyNeeded: 2 });
  assert.deepEqual(thresholdsFor(6), { repairsNeeded: 5, syncTaps: 5, catchVotes: 4, jurySize: 4, guiltyNeeded: 3 });
});

test("all 5 modes run cleanly with 4, 5, and 6 players using bot AI", () => {
  const sixCfg = validateConfig({
    ...config,
    players: [
      ...config.players,
      { id: "nina", name: "Nina", color: "#b388ff", emoji: "🎯" },
    ],
  }).normalized;

  for (const count of [4, 5, 6]) {
    const seats = Array.from({ length: count }, (_, i) => i);
    for (const mode of ["campaign", "trust", "court", "therapy", "imposter"]) {
      const rng = seededRng(100 + count);
      const st = createMatch(sixCfg, mode, seats, { rng });
      assert.equal(st.phase, "briefing");
      advancePhase(sixCfg, st, rng);
      assert.equal(st.phase, "active");

      let guard = 0;
      while (st.phase !== "gameover" && guard < 120) {
        stepBots(sixCfg, st, seats, rng);
        if (st.phase === "reveal") advancePhase(sixCfg, st, rng);
        guard++;
      }
      assert.equal(st.phase, "gameover", `${mode} with ${count} players should reach gameover`);
    }
  }
});

test("Imposter mode phone views keep fake prompt strictly private", () => {
  const rng = seededRng(7);
  const seats = [0, 1, 2, 3, 4];
  const st = createMatch(config, "imposter", seats, { rng });
  startRound(config, st, rng);

  const impSeat = st.imposterSeat;
  const crewSeat = seats.find((s) => s !== impSeat);

  const impView = buildPhoneView(config, st, impSeat);
  const crewView = buildPhoneView(config, st, crewSeat);

  assert.equal(impView.prompt, st.currentPrompt.fake);
  assert.equal(crewView.prompt, st.currentPrompt.crew);
  assert.notEqual(impView.prompt, crewView.prompt);
});

test("Trust Nobody phone views keep secret saboteur role strictly private", () => {
  const rng = seededRng(9);
  const seats = [0, 1, 2, 3, 4];
  const st = createMatch(config, "trust", seats, { rng });
  startRound(config, st, rng);

  const sabSeat = st.saboteur;
  const crewSeat = seats.find((s) => s !== sabSeat);

  assert.equal(buildPhoneView(config, st, sabSeat).isSaboteur, true);
  assert.equal(buildPhoneView(config, st, crewSeat).isSaboteur, false);
});

test("Emergency Court assigns clown hat when jury votes guilty", () => {
  const seats = [0, 1, 2, 3, 4];
  const st = createMatch(config, "campaign", seats, { rng: seededRng(3) });
  startRound(config, st, seededRng(3));
  triggerEmergencyCourt(config, st, 2, "Blew a fuse at Signal Lock");

  assert.equal(st.phase, "emergency_court");
  assert.equal(st.emergencyCourt.jury.length, 3);

  for (const juror of st.emergencyCourt.jury) {
    applyInput(config, st, juror, { type: "verdict", value: "guilty" });
  }
  assert.equal(st.phase, "reveal");
  assert.equal(st.clownHatSeat, 2);
});
