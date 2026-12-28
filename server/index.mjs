import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { loadActiveConfig, publicProjection } from "./config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, "..");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ttf": "font/ttf",
  ".ico": "image/x-icon",
};

export function detectLanIp() {
  const ifaces = os.networkInterfaces();
  let fallback = "127.0.0.1";
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === "IPv4" && !iface.internal) {
        if (
          iface.address.startsWith("192.168.") ||
          iface.address.startsWith("10.") ||
          /^172\.(1[6-9]|2\d|3[0-1])\./.test(iface.address)
        ) {
          return iface.address;
        }
        fallback = iface.address;
      }
    }
  }
  return fallback;
}

function readJsonBody(req, maxBytes = 160_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("invalid json"));
      }
    });
    req.on("error", reject);
  });
}

function listGeneratedAudio(rootDir) {
  const dir = path.join(rootDir, "public", "audio", "generated");
  if (!fs.existsSync(dir)) return {};
  const map = {};
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith(".mp3")) {
      map[f.slice(0, -4)] = `/audio/generated/${f}`;
    }
  }
  return map;
}

export function createArcadeServer(options = {}) {
  const rootDir = options.rootDir || DEFAULT_ROOT;
  const port = options.port ?? Number(process.env.PORT || 3000);
  const host = options.host || process.env.HOST || "0.0.0.0";
  const publicDir = path.join(rootDir, "public");
  const avatarDir = path.join(rootDir, "local-assets", "avatars");

  const loaded = loadActiveConfig(rootDir);
  if (!loaded.valid) {
    throw new Error(`Invalid configuration:\n${loaded.errors.join("\n")}`);
  }
  const config = loaded.config;
  const hostSessionToken = crypto.randomBytes(16).toString("hex");
  const rooms = new Map();

  const cleanupRooms = () => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      if (now - room.seen > 15 * 60 * 1000) rooms.delete(code);
    }
  };

  const getPublicUrl = (actualPort) => {
    if (process.env.PUBLIC_URL) {
      return process.env.PUBLIC_URL.replace(/\/+$/, "") + "/";
    }
    const ip = detectLanIp();
    return `http://${ip}:${actualPort}/`;
  };

  let boundPort = port;

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || "/", "http://localhost");
    const pathname = decodeURIComponent(urlObj.pathname);

    const sendJson = (status, data) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };

    try {
      // API routes
      if (req.method === "GET" && pathname === "/api/lan") {
        return sendJson(200, {
          address: getPublicUrl(boundPort),
          localUrl: `http://localhost:${boundPort}/`,
          configSource: loaded.source,
        });
      }

      if (req.method === "GET" && pathname === "/api/config/public") {
        return sendJson(200, publicProjection(config));
      }

      if (req.method === "GET" && pathname === "/api/audio-manifest") {
        return sendJson(200, listGeneratedAudio(rootDir));
      }

      if (req.method === "POST" && pathname === "/api/create") {
        cleanupRooms();
        if (rooms.size >= 100) return sendJson(503, { error: "too many active rooms" });
        let code = "";
        while (!code || rooms.has(code)) {
          code = String(1000 + crypto.randomInt(9000));
        }
        const secret = crypto.randomBytes(24).toString("hex");
        rooms.set(code, {
          secret,
          seen: Date.now(),
          inbox: [],
          views: {},
          sockets: new Map(),
        });
        return sendJson(200, {
          code,
          secret,
          hostConfig: config,
        });
      }

      if (req.method === "POST" && (pathname === "/api/sync" || pathname === "/api/close")) {
        cleanupRooms();
        const body = await readJsonBody(req);
        const room = rooms.get(String(body.code || ""));
        if (!room) return sendJson(200, { missing: true });

        const isHost =
          typeof body.secret === "string" &&
          body.secret.length === room.secret.length &&
          crypto.timingSafeEqual(Buffer.from(body.secret), Buffer.from(room.secret));

        if (isHost) {
          if (pathname === "/api/close") {
            rooms.delete(String(body.code));
            return sendJson(200, { closed: true });
          }
          room.seen = Date.now();
          if (body.views && typeof body.views === "object") {
            room.views = body.views;
            // Push views over WebSocket if connected
            for (const [cid, ws] of room.sockets.entries()) {
              if (ws.readyState === 1 && room.views[cid] !== undefined) {
                ws.send(JSON.stringify({ type: "state", state: room.views[cid] }));
              }
            }
          }
          const events = room.inbox;
          room.inbox = [];
          return sendJson(200, { events });
        }

        // Phone client
        const id = typeof body.id === "string" ? body.id : "";
        if (id.length < 12 || id.length > 64) {
          return sendJson(400, { error: "invalid client id" });
        }
        if (body.input !== undefined && room.inbox.length < 256) {
          room.inbox.push({ id, input: body.input, time: Date.now() });
        }
        return sendJson(200, {
          state: room.views[id] ?? null,
          hostAge: Date.now() - room.seen,
        });
      }

      // Optional gitignored local friend avatars
      if (req.method === "GET" && pathname.startsWith("/local-avatars/")) {
        const fileName = path.basename(pathname);
        const fullPath = path.join(avatarDir, fileName);
        if (!fullPath.startsWith(avatarDir) || !fs.existsSync(fullPath)) {
          res.writeHead(404);
          return res.end("Not found");
        }
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME[ext] || "application/octet-stream",
          "Cache-Control": "no-cache",
        });
        return fs.createReadStream(fullPath).pipe(res);
      }

      // Static files from public/ ONLY (never expose friends.config.json or .env)
      if (req.method === "GET" || req.method === "HEAD") {
        let rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
        const resolved = path.resolve(publicDir, rel);
        if (!resolved.startsWith(publicDir + path.sep) && resolved !== publicDir) {
          res.writeHead(403);
          return res.end("Forbidden");
        }
        if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
          res.writeHead(404);
          return res.end("Not found");
        }
        const ext = path.extname(resolved).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME[ext] || "application/octet-stream",
          "Cache-Control": "no-cache",
        });
        if (req.method === "HEAD") return res.end();
        return fs.createReadStream(resolved).pipe(res);
      }

      res.writeHead(405);
      res.end("Method not allowed");
    } catch (err) {
      sendJson(400, { error: err.message || "bad request" });
    }
  });

  // WebSocket live channel for low-latency phone updates
  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (ws, req) => {
    const u = new URL(req.url || "/ws", "http://localhost");
    const code = u.searchParams.get("room") || "";
    const cid = u.searchParams.get("id") || "";
    const room = rooms.get(code);
    if (!room || cid.length < 12 || cid.length > 64) {
      ws.close();
      return;
    }
    room.sockets.set(cid, ws);
    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg.input !== undefined && room.inbox.length < 256) {
          room.inbox.push({ id: cid, input: msg.input, time: Date.now() });
        }
      } catch {
        // ignore malformed frames
      }
    });
    ws.on("close", () => {
      if (room.sockets.get(cid) === ws) room.sockets.delete(cid);
    });
  });

  return {
    server,
    wss,
    config,
    hostSessionToken,
    start() {
      return new Promise((resolve) => {
        server.listen(port, host, () => {
          const addr = server.address();
          boundPort = typeof addr === "object" && addr ? addr.port : port;
          resolve({
            port: boundPort,
            lanUrl: getPublicUrl(boundPort),
            localUrl: `http://localhost:${boundPort}/`,
            configSource: loaded.source,
          });
        });
      });
    },
    stop() {
      return new Promise((resolve) => {
        wss.close(() => server.close(() => resolve()));
      });
    },
  };
}

// Run directly via `npm start`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arcade = createArcadeServer();
  arcade.start().then((info) => {
    console.log("");
    console.log(`  🕹️  ${arcade.config.game.title.toUpperCase()}`);
    console.log(`  Config:   ${info.configSource} (${arcade.config.players.length} players)`);
    console.log(`  TV URL:   ${info.localUrl}`);
    console.log(`  LAN URL:  ${info.lanUrl}`);
    console.log(`  Solo Demo: ${info.localUrl}?demo=1`);
    console.log("  Keep this terminal open while playing. Press Ctrl+C to stop.");
    console.log("");
  });
}
