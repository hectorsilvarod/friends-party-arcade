import {
  MODE_META,
  createMatch,
  applyInput,
  advancePhase,
  buildPhoneView,
  stepBots,
} from "./engine.js";
import { escapeHtml, renderAvatar, renderModeCover } from "./avatars.js";
import { initAudio, speak, toggleMute, isMuted } from "./audio.js";

const appEl = document.getElementById("app");
const brandTitleEl = document.getElementById("brand-title");
const roomPillEl = document.getElementById("room-pill");
const toastEl = document.getElementById("toast");
const muteBtn = document.getElementById("btn-mute");

let publicConfig = null;
let hostConfig = null;
let lanInfo = { address: window.location.origin + "/" };

// Session state
let role = "home"; // home | host | phone
let selectedMode = "court";
let roomCode = "";
let roomSecret = "";
let soloBotsEnabled = false;
let hostSlots = {}; // seatIdx -> clientId | "BOT"
let peers = new Map(); // clientId -> { seat, seen }
let match = null;
let syncTimer = null;
let botTimer = null;
let lastSpoken = "";

// Phone state
let clientId = localStorage.getItem("fpa_cid") || createClientId();
localStorage.setItem("fpa_cid", clientId);
let phoneView = null;
let phoneSeat = null;
let phoneTab = "console"; // console | guide
let phoneWs = null;

function createClientId() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.remove("show"), 2600);
}

async function apiPost(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

function memoryKey() {
  return `fpa_memory_${publicConfig?.rosterHash || "default"}`;
}

function loadMemory() {
  try {
    return JSON.parse(localStorage.getItem(memoryKey()) || "null");
  } catch {
    return null;
  }
}

function saveMemory(headline) {
  if (!publicConfig?.features?.nextNightMemory) return;
  try {
    localStorage.setItem(
      memoryKey(),
      JSON.stringify({ lastHeadline: headline, at: new Date().toLocaleDateString() })
    );
  } catch {
    // ignore storage errors
  }
}

function clearMemory() {
  try {
    localStorage.removeItem(memoryKey());
  } catch {
    // ignore
  }
  showToast("Local game-night history cleared.");
  render();
}

function stopTimers() {
  if (syncTimer) clearInterval(syncTimer);
  if (botTimer) clearInterval(botTimer);
  syncTimer = null;
  botTimer = null;
  if (phoneWs) {
    try { phoneWs.close(); } catch {}
    phoneWs = null;
  }
}

function makeQrSvg(text) {
  if (typeof window.qrcode !== "function") return "";
  const qr = window.qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 5, margin: 2 });
}

function enabledModes() {
  return MODE_META.filter((m) => publicConfig?.modes?.[m.id] !== false);
}

function activeSeats() {
  const seats = [];
  const players = (hostConfig || publicConfig)?.players || [];
  for (let i = 0; i < players.length; i++) {
    const holder = hostSlots[i];
    if (holder === "BOT") {
      seats.push(i);
    } else if (holder && peers.has(holder) && Date.now() - peers.get(holder).seen < 12000) {
      seats.push(i);
    }
  }
  return seats;
}

function botSeats() {
  const bots = [];
  const players = (hostConfig || publicConfig)?.players || [];
  for (let i = 0; i < players.length; i++) {
    if (hostSlots[i] === "BOT") bots.push(i);
  }
  return bots;
}

function speakIfNew(line) {
  if (!line || line === lastSpoken) return;
  lastSpoken = line;
  speak(line, publicConfig?.audio?.provider || "auto");
}

// ---------- HOST FLOW ----------
async function startHostRoom({ autoBots = false } = {}) {
  stopTimers();
  const data = await apiPost("/api/create", {});
  if (!data.code) {
    showToast("Could not create room.");
    return;
  }
  role = "host";
  roomCode = data.code;
  roomSecret = data.secret;
  hostConfig = data.hostConfig;
  hostSlots = {};
  peers = new Map();
  match = null;
  soloBotsEnabled = autoBots;

  if (autoBots) {
    fillRemainingWithBots(true);
  }

  roomPillEl.textContent = `ROOM ${roomCode}`;
  roomPillEl.hidden = false;

  speakIfNew(`Welcome to ${hostConfig.game.title}. I am ${hostConfig.game.hostName}. Grab your phones and pick your seat.`);
  render();

  syncTimer = setInterval(hostSyncTick, 450);
  botTimer = setInterval(hostBotTick, 1600);
}

function fillRemainingWithBots(leaveOneHumanSeat = true) {
  const players = hostConfig.players;
  let humanReserved = false;
  for (let i = 0; i < players.length; i++) {
    if (hostSlots[i] && hostSlots[i] !== "BOT") {
      humanReserved = true;
    }
  }
  for (let i = 0; i < players.length; i++) {
    if (!hostSlots[i]) {
      if (leaveOneHumanSeat && !humanReserved) {
        humanReserved = true;
        continue;
      }
      hostSlots[i] = "BOT";
    }
  }
  soloBotsEnabled = true;
}

function clearBots() {
  for (const [k, v] of Object.entries(hostSlots)) {
    if (v === "BOT") delete hostSlots[k];
  }
  soloBotsEnabled = false;
}

async function hostSyncTick() {
  if (role !== "host" || !roomCode) return;

  // Build private per-phone views
  const views = {};
  const players = hostConfig.players;
  const takenSeats = {};
  for (let i = 0; i < players.length; i++) {
    if (hostSlots[i]) takenSeats[i] = hostSlots[i] === "BOT" ? "BOT" : "PLAYER";
  }

  for (const [cid, info] of peers.entries()) {
    if (match && info.seat !== null && match.seats.includes(info.seat)) {
      views[cid] = buildPhoneView(hostConfig, match, info.seat);
    } else {
      views[cid] = {
        phase: "lobby",
        roomCode,
        seat: info.seat,
        takenSeats,
        players: players.map((p, idx) => ({
          seat: idx,
          id: p.id,
          name: p.name,
          color: p.color,
          emoji: p.emoji,
          role: p.role,
          avatarUrl: p.avatarUrl,
        })),
      };
    }
  }

  try {
    const res = await apiPost("/api/sync", { code: roomCode, secret: roomSecret, views });
    if (res.missing) return;
    let changed = false;
    for (const ev of res.events || []) {
      const now = Date.now();
      if (!peers.has(ev.id)) {
        peers.set(ev.id, { seat: null, seen: now });
        changed = true;
      } else {
        peers.get(ev.id).seen = now;
      }

      const inp = ev.input;
      if (inp?.type === "ping") continue;

      if (inp?.type === "claim_seat") {
        const s = Number(inp.seat);
        if (s >= 0 && s < players.length) {
          // Allow replacing a BOT or claiming an open seat
          const cur = hostSlots[s];
          if (!cur || cur === "BOT" || cur === ev.id) {
            // Release any old seat held by this phone
            for (const [k, v] of Object.entries(hostSlots)) {
              if (v === ev.id) delete hostSlots[k];
            }
            hostSlots[s] = ev.id;
            peers.get(ev.id).seat = s;
            changed = true;
          }
        }
        continue;
      }

      const seat = peers.get(ev.id).seat;
      if (match && seat !== null) {
        const r = applyInput(hostConfig, match, seat, inp);
        if (r.changed) {
          changed = true;
          speakIfNew(match.narratorLine);
          if (match.phase === "gameover") saveMemory(match.headline);
        }
      }
    }
    if (changed) render();
  } catch {
    // transient network hiccup
  }
}

function hostBotTick() {
  if (role !== "host" || !match) return;
  const bots = botSeats();
  if (bots.length === 0) return;
  if (stepBots(hostConfig, match, bots)) {
    speakIfNew(match.narratorLine);
    if (match.phase === "gameover") saveMemory(match.headline);
    render();
  }
}

function startSelectedMatch() {
  const seats = activeSeats();
  if (seats.length < 4) {
    showToast("Need at least 4 players (or click Try Solo with Bots!).");
    return;
  }
  match = createMatch(hostConfig, selectedMode, seats);
  speakIfNew(match.narratorLine);
  render();
}

function hostAdvance() {
  if (!match) return;
  advancePhase(hostConfig, match);
  speakIfNew(match.narratorLine);
  if (match.phase === "gameover") saveMemory(match.headline);
  render();
}

// ---------- PHONE FLOW ----------
function joinRoomAsPhone(code) {
  stopTimers();
  role = "phone";
  roomCode = String(code).trim();
  phoneView = null;
  phoneSeat = null;
  roomPillEl.textContent = `ROOM ${roomCode}`;
  roomPillEl.hidden = false;
  render();

  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  try {
    phoneWs = new WebSocket(`${proto}//${window.location.host}/ws?room=${encodeURIComponent(roomCode)}&id=${encodeURIComponent(clientId)}`);
    phoneWs.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "state" && msg.state) {
          const nextStr = JSON.stringify(msg.state);
          if (nextStr !== JSON.stringify(phoneView)) {
            phoneView = msg.state;
            if (typeof msg.state.seat === "number") phoneSeat = msg.state.seat;
            render();
          }
        }
      } catch {}
    };
  } catch {}

  sendPhoneInput({ type: "ping" });
  syncTimer = setInterval(phonePollTick, 550);
}

async function phonePollTick() {
  if (role !== "phone" || !roomCode) return;
  try {
    const res = await apiPost("/api/sync", { code: roomCode, id: clientId, input: { type: "ping" } });
    if (res.missing) {
      phoneView = { missing: true };
      render();
      return;
    }
    if (res.state) {
      const nextStr = JSON.stringify(res.state);
      if (nextStr !== JSON.stringify(phoneView)) {
        phoneView = res.state;
        if (typeof res.state.seat === "number") phoneSeat = res.state.seat;
        render();
      }
    }
  } catch {}
}

async function sendPhoneInput(input) {
  if (!roomCode) return;
  if (phoneWs && phoneWs.readyState === 1) {
    phoneWs.send(JSON.stringify({ input }));
  }
  try {
    const res = await apiPost("/api/sync", { code: roomCode, id: clientId, input });
    if (res.state) {
      phoneView = res.state;
      render();
    }
  } catch {}
}

// ---------- RENDERERS ----------
function renderHome() {
  const modes = enabledModes();
  const mem = loadMemory();
  const cfg = publicConfig;

  appEl.innerHTML = `
    <section class="hero">
      <h1>${escapeHtml(cfg.game.title)}</h1>
      <p>${escapeHtml(cfg.game.tagline)}</p>
      <div class="cta-row">
        <button class="btn btn-primary" data-action="host-tv">📺 Host on TV</button>
        <button class="btn btn-cyan" data-action="solo-demo">🤖 Try Solo with Bots</button>
        <button class="btn" data-action="join-phone-form">📱 Join on Phone</button>
      </div>
      ${mem ? `
        <div class="memory-banner">
          <span>🗓️ Last Game Night (${escapeHtml(mem.at)}): <strong>${escapeHtml(mem.lastHeadline)}</strong></span>
          <button class="btn btn-sm" data-action="clear-memory">Reset</button>
        </div>
      ` : ""}
    </section>

    <section class="mode-grid">
      ${modes.map((m) => `
        <button class="mode-card ${selectedMode === m.id ? "selected" : ""}" data-action="pick-mode" data-val="${escapeHtml(m.id)}">
          ${renderModeCover(m.id, m.accent)}
          <span class="badge">${escapeHtml(m.badge)}</span>
          <h3>${escapeHtml(m.title)}</h3>
          <p>${escapeHtml(m.tagline)}</p>
        </button>
      `).join("")}
    </section>
  `;
}

function renderHostLobby() {
  const cfg = hostConfig;
  const joinUrl = `${lanInfo.address}?room=${roomCode}`;
  const localJoinUrl = `${window.location.origin}/?room=${roomCode}`;
  const seats = activeSeats();
  const canStart = seats.length >= 4;
  const modeObj = MODE_META.find((m) => m.id === selectedMode) || MODE_META[0];

  appEl.innerHTML = `
    <div class="lobby-grid">
      <section class="panel">
        <div class="stage-kicker">Scan on Phone</div>
        <div class="room-code-big">${escapeHtml(roomCode)}</div>
        <div class="qr-box">${makeQrSvg(joinUrl)}</div>
        <p class="join-url">${escapeHtml(joinUrl)}</p>
        <div class="choice-stack" style="margin-top:14px">
          <a class="btn btn-cyan btn-sm btn-block" href="${escapeHtml(localJoinUrl)}" target="_blank" rel="noopener">📱 Open Phone Controller Tab</a>
          ${botSeats().length === 0
            ? `<button class="btn btn-sm btn-block" data-action="fill-bots">🤖 Fill Open Seats with Bots</button>`
            : `<button class="btn btn-sm btn-block" data-action="clear-bots">🧹 Remove Bots</button>`}
        </div>
      </section>

      <section class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
          <div>
            <span class="badge">${escapeHtml(modeObj.badge)}</span>
            <h2 style="font-family:BarlowDisplay,sans-serif;font-size:1.7rem;margin-top:4px">${escapeHtml(modeObj.title)}</h2>
          </div>
          <button class="btn btn-primary" data-action="start-match" ${canStart ? "" : "disabled"}>
            ▶ Start Game (${seats.length}/${cfg.players.length})
          </button>
        </div>

        <div class="cta-row" style="justify-content:flex-start;margin-top:12px">
          ${enabledModes().map((m) => `
            <button class="btn btn-sm ${selectedMode === m.id ? "btn-primary" : ""}" data-action="pick-mode" data-val="${escapeHtml(m.id)}">
              ${escapeHtml(m.title)}
            </button>
          `).join("")}
        </div>

        <div class="crew-grid">
          ${cfg.players.map((p, idx) => {
            const holder = hostSlots[idx];
            const isBot = holder === "BOT";
            const isLive = holder && !isBot && peers.has(holder) && Date.now() - peers.get(holder).seen < 12000;
            const cls = isBot ? "bot" : isLive ? "ready" : "";
            const status = isBot ? "🤖 AI Bot Ready" : isLive ? "✅ Phone Connected" : "Waiting...";
            return `
              <div class="seat-card ${cls}">
                ${renderAvatar(p, { size: 68 })}
                <div class="seat-name">${escapeHtml(p.name)}</div>
                <div class="seat-sub">${escapeHtml(p.nickname || p.role)}</div>
                <span class="badge">${escapeHtml(status)}</span>
              </div>
            `;
          }).join("")}
        </div>
      </section>
    </div>
  `;
}

function renderHostMatch() {
  const cfg = hostConfig;
  const g = match;
  const modeObj = MODE_META.find((m) => m.id === g.mode) || MODE_META[0];

  let bodyHtml = "";

  if (g.phase === "briefing") {
    bodyHtml = `
      <div class="cta-row">
        <button class="btn btn-primary" data-action="advance">🚀 Begin Round 1</button>
        <button class="btn" data-action="back-lobby">Back to Lobby</button>
      </div>
    `;
  } else if (g.phase === "reveal") {
    bodyHtml = `
      <div class="cta-row">
        <button class="btn btn-primary" data-action="advance">
          ${g.round + 1 >= g.totalRounds ? "🏆 Show Final Results" : "Next Round →"}
        </button>
      </div>
    `;
  } else if (g.phase === "gameover") {
    bodyHtml = `
      <div class="cta-row">
        <button class="btn btn-primary" data-action="start-match">🔁 Play Again</button>
        <button class="btn btn-cyan" data-action="back-lobby">Switch Mode</button>
      </div>
    `;
  }

  // Show answers grid during Imposter vote/reveal
  let extraGrid = "";
  if (g.mode === "imposter" && (g.phase === "vote" || g.phase === "reveal")) {
    extraGrid = `
      <div class="answer-grid">
        ${g.seats.map((s) => `
          <div class="answer-tile">
            <span>${escapeHtml(cfg.players[s].name)}</span>
            <strong>${escapeHtml(g.answers[s] ?? "—")}</strong>
          </div>
        `).join("")}
      </div>
    `;
  }

  // Show station repair status during Trust Nobody / Campaign
  if ((g.mode === "trust" || g.mode === "campaign") && g.phase === "active") {
    extraGrid = `
      <div class="answer-grid">
        ${g.seats.map((s) => {
          const puz = g.puzzles[s];
          const label = puz?.fixed ? "✅ FIXED" : puz?.jammed ? "⚡ JAMMED!" : `${puz?.progress.length || 0}/${puz?.target.length || 1}`;
          return `
            <div class="answer-tile">
              <span>${escapeHtml(cfg.players[s].name)} • ${escapeHtml(puz?.station || "")}</span>
              <strong>${escapeHtml(label)}</strong>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  appEl.innerHTML = `
    <section class="stage-card">
      <div class="stage-kicker">${escapeHtml(modeObj.title)} • Round ${g.round + 1} of ${g.totalRounds}</div>
      <h1 class="stage-headline">${escapeHtml(g.headline)}</h1>
      <p class="stage-subline">${escapeHtml(g.subline)}</p>
      <div class="narrator-bar">🎙️ <strong>${escapeHtml(cfg.game.hostName)}:</strong> ${escapeHtml(g.narratorLine)}</div>
      ${extraGrid}
      ${bodyHtml}
    </section>

    <section class="crew-grid" style="margin-top:20px">
      ${g.seats.map((s) => {
        const p = cfg.players[s];
        const hasHat = g.clownHatSeat === s;
        const done =
          (g.phase === "active" && (g.votes[s] !== undefined || g.answers[s] !== undefined || g.puzzles[s]?.fixed)) ||
          (g.phase === "vote" && g.votes[s] !== undefined) ||
          (g.phase === "emergency_court" && g.emergencyCourt?.votes[s] !== undefined);
        return `
          <div class="seat-card ${hasHat ? "clown" : done ? "ready" : ""}">
            ${renderAvatar(p, { size: 64, clownHat: hasHat })}
            <div class="seat-name">${escapeHtml(p.name)}</div>
            <div class="seat-score">${g.scores[s] || 0} pts</div>
            <div class="seat-sub">${hasHat ? "🤡 Clown Hat" : done ? "Locked In ✓" : "Playing..."}</div>
          </div>
        `;
      }).join("")}
    </section>
  `;
}

function renderPhone() {
  if (!roomCode) {
    appEl.innerHTML = `
      <section class="phone-shell">
        <div class="phone-card">
          <h2 style="font-family:BarlowDisplay,sans-serif;font-size:1.6rem">Join a TV Room</h2>
          <p style="color:var(--muted);margin:8px 0 14px">Enter the 4-digit room code shown on the TV.</p>
          <input id="join-code-input" class="input-field" inputmode="numeric" maxlength="6" placeholder="e.g. 4821" />
          <div class="choice-stack">
            <button class="btn btn-primary btn-block" data-action="submit-join-code">Join Room</button>
            <button class="btn btn-block" data-action="home">Back</button>
          </div>
        </div>
      </section>
    `;
    return;
  }

  if (!phoneView) {
    appEl.innerHTML = `<section class="phone-shell"><div class="phone-card"><h2>Connecting to Room ${escapeHtml(roomCode)}...</h2></div></section>`;
    return;
  }

  if (phoneView.missing) {
    appEl.innerHTML = `
      <section class="phone-shell">
        <div class="phone-card">
          <h2>Room ${escapeHtml(roomCode)} ended</h2>
          <p style="color:var(--muted);margin:10px 0">The TV host closed or refreshed this room.</p>
          <button class="btn btn-primary btn-block" data-action="home">Back to Home</button>
        </div>
      </section>
    `;
    return;
  }

  // Phone lobby: pick your character
  if (phoneView.phase === "lobby") {
    appEl.innerHTML = `
      <section class="phone-shell">
        <div class="phone-card">
          <div class="stage-kicker">Room ${escapeHtml(roomCode)}</div>
          <h2 style="font-family:BarlowDisplay,sans-serif;font-size:1.5rem;margin-top:4px">Pick Your Seat</h2>
          <div class="choice-stack">
            ${phoneView.players.map((p) => {
              const taken = phoneView.takenSeats?.[p.seat];
              const mine = phoneView.seat === p.seat;
              const disabled = taken === "PLAYER" && !mine;
              return `
                <button class="btn ${mine ? "btn-mint" : ""}" data-action="claim-seat" data-val="${p.seat}" ${disabled ? "disabled" : ""}>
                  <span>${escapeHtml(p.emoji)} ${escapeHtml(p.name)}</span>
                  <span style="margin-left:auto;font-size:0.8rem;opacity:0.8">
                    ${mine ? "YOU ✓" : taken === "BOT" ? "Take over Bot" : taken === "PLAYER" ? "Taken" : "Join"}
                  </span>
                </button>
              `;
            }).join("")}
          </div>
        </div>
      </section>
    `;
    return;
  }

  // Active phone gameplay controller
  const v = phoneView;
  let ctrlHtml = "";

  if (v.action === "wait") {
    ctrlHtml = `<p style="color:var(--muted);font-size:1.05rem;margin-top:8px">Eyes on the TV! ${escapeHtml(v.prompt || "")}</p>`;
  } else if (v.action === "voted") {
    ctrlHtml = `<div class="clue-box">✅ Locked In! Waiting for crew...</div>`;
  } else if (v.action === "accused") {
    ctrlHtml = `
      <p style="color:var(--red);font-family:BarlowBold,sans-serif;margin-top:8px">🚨 YOU ARE ON TRIAL!</p>
      <p style="margin-top:6px">${escapeHtml(v.charge)}</p>
      <p style="color:var(--muted);margin-top:8px">Plead your case out loud while the jury votes!</p>
    `;
  } else if (v.action === "verdict") {
    ctrlHtml = `
      <p style="margin:8px 0"><strong>${escapeHtml(v.accusedName)}</strong>: ${escapeHtml(v.charge)}</p>
      <div class="choice-stack">
        <button class="btn btn-danger btn-block" data-action="phone-input" data-type="verdict" data-val="guilty">🤡 GUILTY (Clown Hat!)</button>
        <button class="btn btn-mint btn-block" data-action="phone-input" data-type="verdict" data-val="innocent">✅ NOT GUILTY</button>
      </div>
    `;
  } else if (v.action === "vote_player") {
    const candidates = v.roster.filter((r) => v.allowSelf || r.seat !== v.seat);
    ctrlHtml = `
      <p style="margin:8px 0;font-size:1.05rem">${escapeHtml(v.prompt)}</p>
      <div class="choice-stack">
        ${candidates.map((r) => `
          <button class="btn btn-block" data-action="phone-input" data-type="vote" data-val="${r.seat}">
            ${escapeHtml(r.emoji)} ${escapeHtml(r.name)}
          </button>
        `).join("")}
      </div>
    `;
  } else if (v.action === "imposter_answer") {
    if (v.promptKind === "choice") {
      ctrlHtml = `
        <p style="margin:8px 0;font-size:1.1rem"><strong>${escapeHtml(v.prompt)}</strong></p>
        <div class="choice-stack">
          ${(v.opts || []).map((opt) => `
            <button class="btn btn-primary btn-block" data-action="phone-input" data-type="answer" data-val="${escapeHtml(opt)}">
              ${escapeHtml(opt)}
            </button>
          `).join("")}
        </div>
      `;
    } else if (v.promptKind === "rate") {
      ctrlHtml = `
        <p style="margin:8px 0;font-size:1.1rem"><strong>${escapeHtml(v.prompt)}</strong></p>
        <div style="display:flex;justify-content:space-between;color:var(--muted);font-size:0.85rem">
          <span>1 = ${escapeHtml(v.low)}</span><span>10 = ${escapeHtml(v.high)}</span>
        </div>
        <div class="rate-grid">
          ${Array.from({ length: 10 }, (_, idx) => idx + 1).map((n) => `
            <button class="btn btn-sm" data-action="phone-input" data-type="answer" data-val="${n}">${n}</button>
          `).join("")}
        </div>
      `;
    } else {
      ctrlHtml = `
        <p style="margin:8px 0;font-size:1.1rem"><strong>${escapeHtml(v.prompt)}</strong></p>
        <input id="word-answer-input" class="input-field" maxlength="24" placeholder="Type one word..." />
        <div class="choice-stack">
          <button class="btn btn-primary btn-block" data-action="submit-word-answer">Send Answer</button>
        </div>
      `;
    }
  } else if (v.action === "therapy_answer") {
    ctrlHtml = `
      <span class="badge">${escapeHtml(v.roleLabel)}</span>
      <p style="margin:10px 0;font-size:1.08rem">${escapeHtml(v.prompt)}</p>
      <div class="choice-stack">
        ${v.opts.map((opt, idx) => `
          <button class="btn btn-primary btn-block" data-action="phone-input" data-type="answer" data-val="${idx}">
            ${escapeHtml(opt)}
          </button>
        `).join("")}
      </div>
    `;
  } else if (v.action === "therapy_predict") {
    ctrlHtml = `
      <span class="badge">${escapeHtml(v.roleLabel)}</span>
      <p style="margin:10px 0;font-size:1.08rem">${escapeHtml(v.prompt)}</p>
      <div class="choice-stack">
        <button class="btn btn-mint btn-block" data-action="phone-input" data-type="predict" data-val="match">💖 They Will Match</button>
        <button class="btn btn-danger btn-block" data-action="phone-input" data-type="predict" data-val="clash">💥 They Will Clash</button>
      </div>
    `;
  } else if (v.action === "console") {
    const isGuide = phoneTab === "guide";
    ctrlHtml = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <span class="badge" style="color:${v.isSaboteur ? "var(--red)" : "var(--mint)"}">${escapeHtml(v.roleLabel)}</span>
        ${v.isSaboteur ? `<span class="badge">Jams Left: ${v.jamsLeft}</span>` : ""}
      </div>
      <div class="console-tabs">
        <button class="btn btn-sm ${!isGuide ? "btn-primary" : ""}" data-action="phone-tab" data-val="console">🔧 My Console</button>
        <button class="btn btn-sm ${isGuide ? "btn-cyan" : ""}" data-action="phone-tab" data-val="guide">📖 Partner Guide</button>
      </div>
      ${!isGuide ? `
        <p><strong>${escapeHtml(v.console.station)}</strong> (${v.console.progressCount}/${v.console.targetCount})</p>
        ${v.console.jammed ? `<p style="color:var(--red);margin-top:4px">⚡ SIGNAL JAMMED! Re-enter sequence!</p>` : ""}
        ${v.console.fixed
          ? `<div class="clue-box">✅ Console Repaired! Help your partner!</div>`
          : `<div class="choice-stack">
               ${v.console.options.map((opt) => `
                 <button class="btn btn-block" data-action="phone-input" data-type="console" data-val="${escapeHtml(opt)}">
                   ${escapeHtml(opt)}
                 </button>
               `).join("")}
             </div>`}
      ` : `
        <p>Guide for <strong>${escapeHtml(v.guide.partnerName)}</strong> (${escapeHtml(v.guide.station)})</p>
        <p style="color:var(--muted);font-size:0.9rem;margin-top:4px">Read this out loud to them:</p>
        <div class="clue-box">${escapeHtml(v.guide.clueLabel)}: ${escapeHtml(v.guide.clue)}</div>
      `}
    `;
  }

  appEl.innerHTML = `
    <section class="phone-shell">
      <div class="phone-card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong style="color:${escapeHtml(v.playerColor)}">${escapeHtml(v.playerName)} ${v.clownHat ? "🤡" : ""}</strong>
          <span class="seat-score">${v.score} pts</span>
        </div>
        <div style="margin-top:12px">${ctrlHtml}</div>
      </div>
    </section>
  `;
}

function render() {
  if (!publicConfig) return;
  if (role === "home") renderHome();
  else if (role === "host") {
    if (match) renderHostMatch();
    else renderHostLobby();
  } else if (role === "phone") {
    renderPhone();
  }
}

// ---------- GLOBAL EVENT DELEGATION (zero inline JS!) ----------
document.addEventListener("click", (ev) => {
  const btn = ev.target.closest("[data-action]");
  if (!btn) return;
  const act = btn.dataset.action;

  if (act === "home") {
    stopTimers();
    role = "home";
    roomCode = "";
    match = null;
    roomPillEl.hidden = true;
    render();
  } else if (act === "toggle-mute") {
    const m = toggleMute();
    muteBtn.textContent = m ? "🔇" : "🔊";
  } else if (act === "fullscreen") {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  } else if (act === "pick-mode") {
    selectedMode = btn.dataset.val;
    render();
  } else if (act === "host-tv") {
    startHostRoom({ autoBots: false });
  } else if (act === "solo-demo") {
    startHostRoom({ autoBots: true });
  } else if (act === "fill-bots") {
    fillRemainingWithBots(true);
    render();
  } else if (act === "clear-bots") {
    clearBots();
    render();
  } else if (act === "start-match") {
    startSelectedMatch();
  } else if (act === "advance") {
    hostAdvance();
  } else if (act === "back-lobby") {
    match = null;
    render();
  } else if (act === "clear-memory") {
    clearMemory();
  } else if (act === "join-phone-form") {
    stopTimers();
    role = "phone";
    roomCode = "";
    render();
  } else if (act === "submit-join-code") {
    const val = document.getElementById("join-code-input")?.value?.trim();
    if (val) joinRoomAsPhone(val);
  } else if (act === "claim-seat") {
    sendPhoneInput({ type: "claim_seat", seat: Number(btn.dataset.val) });
  } else if (act === "phone-tab") {
    phoneTab = btn.dataset.val;
    render();
  } else if (act === "phone-input") {
    sendPhoneInput({ type: btn.dataset.type, value: btn.dataset.val });
  } else if (act === "submit-word-answer") {
    const val = document.getElementById("word-answer-input")?.value?.trim();
    if (val) sendPhoneInput({ type: "answer", value: val });
  }
});

// ---------- BOOT ----------
async function boot() {
  const [cfgRes, lanRes] = await Promise.all([
    fetch("/api/config/public"),
    fetch("/api/lan"),
  ]);
  publicConfig = await cfgRes.json();
  lanInfo = await lanRes.json();
  brandTitleEl.textContent = publicConfig.game.title.toUpperCase();
  document.title = publicConfig.game.title;
  await initAudio(publicConfig.audio?.provider || "auto");
  muteBtn.textContent = isMuted() ? "🔇" : "🔊";

  const modes = enabledModes();
  if (modes.length > 0 && !modes.some((m) => m.id === selectedMode)) {
    selectedMode = modes[0].id;
  }

  const params = new URLSearchParams(window.location.search);
  const joinCode = params.get("room");
  const isDemo = params.get("demo") === "1";

  if (joinCode) {
    joinRoomAsPhone(joinCode);
  } else if (isDemo) {
    await startHostRoom({ autoBots: true });
  } else {
    render();
  }
}

boot();
