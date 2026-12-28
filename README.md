# 🕹️ Friends Party Arcade

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](package.json)
[![Zero API Keys](https://img.shields.io/badge/API%20Keys-None%20Required-4ddaff)](#3-tier-narrator-voices-optional)
[![Players](https://img.shields.io/badge/Players-4%E2%80%936-ff72c6)](#5-party-modes-included)

**Build a deeply personal TV + phone party game starring your real friends — customize it however you want.**

Make it as light or as brutally personal as you like: plug in your crew's real names, nicknames, couples, inside jokes, photos, and even a custom or cloned host voice — by editing one JSON file or letting AI interview you about your friends in 2 minutes. Scan a QR code to play on phones. Free, local, zero accounts, no API keys required.

![Friends Party Arcade — TV + Phone Split-Screen Demo](assets/demo.gif)

---

## ✨ Key Features

- **TV + Phone Controller Gameplay** — Open the TV host on a laptop or living-room screen; friends scan the auto-detected Wi-Fi QR code and play right in their phone browser. No app downloads, no accounts, no sign-ups.
- **1-Click "Try Solo with Bots" Preview** — Testing alone at your desk? Click **🤖 Try Solo with Bots** (or visit `http://localhost:3000/?demo=1`) to spin up AI teammates and test both the TV and a Phone Controller tab in 10 seconds.
- **4–6 Players Across 5 Party Modes** — Thresholds, votes, station repairs, and jury sizes automatically scale for 4, 5, or 6 friends.
- **3-Path Personalization** — Plug in your real crew's names, nicknames, couples, and inside jokes via a copy-paste AI interview prompt, an interactive terminal wizard, or Codex / Claude Code — saved to a gitignored `friends.local.json` so your friends' info stays private.
- **Optional Custom Friend Photos** — Drop real friend photos into gitignored `local-assets/avatars/` and they automatically appear on the TV scoreboard and Emergency Court clown-hat screen.
- **3-Tier Narrator Voices** — Built-in browser speech works out of the box ($0), with one-command upgrades for free Edge TTS / Kokoro or optional ElevenLabs custom voice cloning.

---

## 🚀 Quick Start (3 Commands)

```bash
git clone https://github.com/hectorsilvarod/friends-party-arcade.git
cd friends-party-arcade
npm install && npm start
```

Then open **`http://localhost:3000`** on your TV or laptop:
- Click **🤖 Try Solo with Bots** to try it solo immediately (click **Open Phone Controller Tab** to play as Maya alongside 4 AI bots).
- Click **📺 Host on TV** when friends are in the room — they scan the QR code on their phones and pick their seats.

---

## 🎮 5 Party Modes Included

| Mode | Style | How It Plays |
|---|---|---|
| **Mission Meltdown** | Co-op Story | 5-chapter crew crisis campaign driven by your friends' bios & inside jokes. Fix phone consoles using your partner's guide clues — and watch out for Emergency Court when someone blows a fuse. |
| **Trust Nobody** | Social Deduction | Work together to repair ship sectors while one secret saboteur jams consoles, then vote out the traitor before time runs out. |
| **Friendship Court** | Party Vote | Private phone voting on hilarious custom charges about your crew. Match the room's top vote to score points — and watch the winner wear the Clown Hat. |
| **Couples Therapy** | Duos & Counselors | Configured couples (or auto-paired duos) try to match answers while everyone else acts as Counselors betting on whether they sync or clash. |
| **Imposter Check** | Quick Bluff | Everyone answers a prompt on their phone — except one secret imposter got a slightly different question. Reveal all answers on the TV and spot the odd one out. |

---

## 🧩 3 Ways to Personalize for Your Friends

The repo ships with 5 fictional characters (`friends.config.json`) so it works immediately. To put **your real friends** in the game without ever risking pushing personal details to GitHub, save your crew to gitignored **`friends.local.json`**:

1. **Copy-Paste AI Interview (ChatGPT / Claude / Cursor / Codex):**
   Open [`PROMPTS/PERSONALIZE.md`](PROMPTS/PERSONALIZE.md), copy the 8-question interview prompt, paste it into your favorite AI chat, answer the 8 fun questions, and save the output as `friends.local.json`.
2. **Interactive Terminal Wizard:**
   ```bash
   npm run setup-friends
   ```
   Answers those same 8 questions right in your terminal and writes a validated `friends.local.json`.
3. **Automatic Coding Agent Interview (`AGENTS.md`):**
   Open this folder in Codex, Claude Code, or Cursor and say: *"Make this for my friends."* The agent follows [`AGENTS.md`](AGENTS.md) to interview you, write `friends.local.json`, and validate it.

Always verify your custom config with:
```bash
npm run validate-config
```

---

## 📸 Optional Custom Friend Photos

By default, every player gets a crisp auto-generated avatar using their color, emoji, and initials.
Want your friends' real faces on the TV scoreboard and **Emergency Court Clown Hat** screen?

Drop images into the gitignored `local-assets/avatars/` folder named after each player's `id`:
```text
local-assets/avatars/
  maya.png
  jordan.jpg
  priya.webp
```
Restart `npm start` and their photos load automatically — and stay 100% private on your computer.

---

## 🎙️ 3-Tier Narrator Voices (Optional)

1. **Tier 1 — $0 Default (Zero Setup):** Built-in browser speech (`Web Speech API`) narrates out of the box.
2. **Tier 2 — $0 Free Upgrade (Edge TTS or Local Kokoro):**
   ```bash
   npm run generate-voices -- --provider edge
   # or offline with Kokoro:
   npm run generate-voices -- --provider kokoro
   ```
3. **Tier 3 — Optional ElevenLabs (Clone a Friend's Voice!):**
   Copy `.env.example` to `.env`, add your `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID`, and run:
   ```bash
   npm run generate-voices -- --provider elevenlabs
   ```
Generated MP3s are saved to gitignored `public/audio/generated/` and picked up automatically by the TV host.

---

## 🌐 Play Over Wi-Fi or Remotely

- **Same Room (Local Wi-Fi):** `npm start` automatically detects your computer's local LAN IPv4 address and puts it in the TV QR code.
- **Long-Distance Friends (FaceTime / Discord):** Expose your local server in one free command with Cloudflare Tunnel — no hosting account needed:
  ```bash
  npx cloudflared tunnel --url http://localhost:3000
  ```
  Share the `https://....trycloudflare.com` link (or set `PUBLIC_URL=https://....trycloudflare.com npm start` so the TV QR code points to the tunnel!).

---

## 📁 Project Structure

```text
friends-party-arcade/
├── friends.config.json        # Fictional default crew (4–6 players)
├── friends.config.schema.json # JSON Schema for editor autocomplete
├── PROMPTS/PERSONALIZE.md     # Copy-paste 8-question AI interview prompt
├── AGENTS.md                  # Instructions for Codex / Claude Code / Cursor
├── server/
│   ├── index.mjs              # Node.js HTTP + WebSocket/JSON room relay
│   ├── config.mjs             # Config loader, validator & privacy projection
│   └── dialogue.mjs           # Shared narrator line catalog
├── public/
│   ├── engine.js              # All 5 game modes, Emergency Court & bot AI
│   ├── app.js                 # TV host + Phone controller UI
│   ├── avatars.js             # Safe HTML escaping, SVG avatars & clown hat
│   └── audio.js               # 3-tier narrator playback
├── scripts/
│   ├── setup-friends.mjs      # Interactive 8-question terminal wizard
│   ├── validate-config.mjs    # Friendly config validator
│   ├── generate-voices.mjs    # Edge / Kokoro / ElevenLabs voice generator
│   └── privacy-check.mjs      # Privacy & secret scanner
└── tests/                     # Unit, server & headless Chrome E2E tests
```

---

## 🧪 Running Tests

```bash
npm run validate-config
npm test
npm run test:e2e
npm run privacy-check
```

---

## 📄 License

MIT License — Copyright (c) 2026 Hector Silva. See [`LICENSE`](LICENSE) and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
