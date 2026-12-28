# AGENTS.md — AI Coding Agent Instructions

This repository is **Friends Party Arcade**, a local TV + phone multiplayer party game template (Node.js + vanilla JS, zero build step, 4–6 players, 5 active game modes).

## When a User Says "Personalize This for My Friends"
1. **Run the 8-question interview** (see `PROMPTS/PERSONALIZE.md`):
   - Arcade title & TV host name
   - 4 to 6 friend names, nicknames, pronouns, and favorite colors/emojis
   - Any couples or close duos (for Couples Therapy)
   - Each friend's funniest habit / bio / win & miss quips
   - Favorite hangout spot
   - Legendary group fail or inside jokes (for Friendship Court & Imposter prompts)
   - Roast level (1–5, always friendly — never invent sensitive details about real people)
2. **Write to `friends.local.json`** (NOT `friends.config.json`), because `friends.local.json` is gitignored so real friends' info never accidentally gets committed to GitHub.
3. **Validate & verify:**
   ```bash
   npm run validate-config
   npm test
   ```
4. **Offer optional upgrades:**
   - Dropping friend photos into gitignored `local-assets/avatars/<playerId>.png` (or `.jpg`).
   - Generating custom narrator voices with `npm run generate-voices -- --provider edge` (free) or `--provider elevenlabs` (optional API key in `.env`).

## Architecture Notes
- `server/index.mjs`: Node.js HTTP + WebSocket/JSON relay server; auto-detects LAN IP for the TV QR code.
- `server/config.mjs`: Loads `friends.local.json` (falling back to `friends.config.json`), validates against the schema rules, and strips private prompt banks from `/api/config/public`.
- `public/engine.js`: Pure ES module containing all 5 modes (Mission Meltdown, Trust Nobody, Friendship Court, Couples Therapy, Imposter Check), Emergency Court, 4–6 player scaling thresholds, and Solo Bot AI.
- `public/app.js`: TV host + Phone controller UI using safe HTML escaping and event delegation (no inline JS handlers).

## Guardrails
- Never commit `friends.local.json`, `.env`, `local-assets/avatars/*`, or `public/audio/generated/*`.
- Always run `npm run validate-config`, `npm test`, and `npm run privacy-check` before pushing changes.
