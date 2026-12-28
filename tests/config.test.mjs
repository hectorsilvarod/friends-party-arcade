import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadActiveConfig, validateConfig, publicProjection } from "../server/config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

test("default friends.config.json loads cleanly with 5 players", () => {
  const res = loadActiveConfig(rootDir);
  assert.equal(res.valid, true, res.errors.join("; "));
  assert.equal(res.config.players.length, 5);
  assert.equal(res.config.couples.length, 2);
});

test("minimal 4-player and 6-player configs pass validation", () => {
  const four = validateConfig({
    schemaVersion: 1,
    game: { title: "Quad Night", hostName: "V.E.G.A." },
    players: [
      { id: "p1", name: "Ada" },
      { id: "p2", name: "Ben" },
      { id: "p3", name: "Cleo" },
      { id: "p4", name: "Dev" },
    ],
  });
  assert.equal(four.valid, true, four.errors.join("; "));
  assert.equal(four.normalized.players.length, 4);

  const six = validateConfig({
    schemaVersion: 1,
    game: { title: "Six Pack", hostName: "N.O.V.A." },
    players: [
      { id: "p1", name: "Ada" },
      { id: "p2", name: "Ben" },
      { id: "p3", name: "Cleo" },
      { id: "p4", name: "Dev" },
      { id: "p5", name: "Eli" },
      { id: "p6", name: "Faye" },
    ],
  });
  assert.equal(six.valid, true, six.errors.join("; "));
  assert.equal(six.normalized.players.length, 6);
});

test("invalid configs produce friendly errors", () => {
  const tooFew = validateConfig({
    schemaVersion: 1,
    game: { title: "Tiny" },
    players: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
  });
  assert.equal(tooFew.valid, false);
  assert.ok(tooFew.errors.some((e) => e.includes("4 to 6")));

  const badColor = validateConfig({
    schemaVersion: 1,
    game: { title: "Colors" },
    players: [
      { id: "a", name: "A", color: "not-hex" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
      { id: "d", name: "D" },
    ],
  });
  assert.equal(badColor.valid, false);
  assert.ok(badColor.errors.some((e) => e.includes("hex color")));

  const overlapCouples = validateConfig({
    schemaVersion: 1,
    game: { title: "Overlap" },
    players: [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
      { id: "d", name: "D" },
    ],
    couples: [
      { a: "a", b: "b" },
      { a: "b", b: "c" },
    ],
  });
  assert.equal(overlapCouples.valid, false);
  assert.ok(overlapCouples.errors.some((e) => e.includes("overlaps")));

  const noModes = validateConfig({
    schemaVersion: 1,
    game: { title: "No Modes" },
    players: [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
      { id: "d", name: "D" },
    ],
    modes: { campaign: false, trust: false, court: false, therapy: false, imposter: false },
  });
  assert.equal(noModes.valid, false);
});

test("publicProjection strips private prompt banks", () => {
  const { config } = loadActiveConfig(rootDir);
  const pub = publicProjection(config);
  assert.equal(pub.prompts, undefined);
  assert.equal(pub.players.length, 5);
  assert.equal(pub.players[0].jokes, undefined);
});
