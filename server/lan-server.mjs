// Static dist/ hosting plus the authoritative WebSocket endpoint.
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { WebSocketServer, WebSocket } from "ws";
import * as P from "../src/shared/protocol.js";
import { createRoom } from "./room.js";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

const RATE_LIMITS = { state: 30, fire: 20 };
const DEFAULT_RATE = 10;

function allowed(client, type) {
  const second = Math.floor(Date.now() / 1000);
  if (client.second !== second) {
    client.second = second;
    client.counts = {};
  }
  const limit = RATE_LIMITS[type] || DEFAULT_RATE;
  const count = (client.counts[type] || 0) + 1;
  client.counts[type] = count;
  return count <= limit;
}

async function serveStatic(req, res, rootDir) {
  const url = new URL(req.url || "/", "http://localhost");
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end("Bad request");
    return;
  }
  if (pathname.endsWith("/")) pathname += "index.html";
  let filePath = path.resolve(rootDir, `.${pathname}`);
  const relative = path.relative(rootDir, filePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  let info = null;
  try {
    info = await stat(filePath);
  } catch {}
  if (!info || info.isDirectory()) {
    filePath = path.join(rootDir, "index.html");
    try {
      info = await stat(filePath);
    } catch {
      res.writeHead(404);
      res.end("Not built yet. Run npm run build.");
      return;
    }
  }
  const ext = path.extname(filePath).toLowerCase();
  const immutable = pathname.startsWith("/assets/");
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Content-Length": info.size,
    "Cache-Control": immutable
      ? "public, max-age=31536000, immutable"
      : "no-cache",
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(filePath).pipe(res);
}

export function createLanServer({ port = 8787, root = "dist" } = {}) {
  const rootDir = path.resolve(root);
  const room = createRoom();
  const httpServer = createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405);
      res.end("Method not allowed");
      return;
    }
    serveStatic(req, res, rootDir).catch((err) => {
      console.error("[lan] static error", err);
      if (!res.headersSent) res.writeHead(500);
      res.end("Server error");
    });
  });

  const wss = new WebSocketServer({
    server: httpServer,
    path: "/ws",
    maxPayload: P.MAX_PAYLOAD,
  });

  const clients = new Map();
  const byId = new Map();

  function send(ws, msg) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  function broadcast(msg) {
    for (const [ws, client] of clients) {
      if (client.id != null) send(ws, msg);
    }
  }

  function dispatch(messages) {
    for (const entry of messages || []) {
      if (!entry || !entry.msg) continue;
      if (entry.to === "all") {
        broadcast(entry.msg);
      } else {
        const target = byId.get(entry.to);
        if (target) send(target, entry.msg);
      }
    }
  }

  function sendError(ws, code, message) {
    send(ws, { type: P.MSG.ERROR, code, message });
  }

  wss.on("connection", (ws) => {
    const client = {
      ws,
      id: null,
      joined: false,
      alive: true,
      misses: 0,
      second: 0,
      counts: {},
    };
    clients.set(ws, client);
    const joinTimer = setTimeout(() => {
      if (!client.joined) {
        ws.close(4001, "join timeout");
      }
    }, 15000);

    ws.on("pong", () => {
      client.alive = true;
    });

    ws.on("message", (buffer) => {
      if (buffer.length > P.MAX_PAYLOAD) return;
      let msg;
      try {
        msg = JSON.parse(buffer.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== "string") return;
      if (!allowed(client, msg.type)) return;

      if (!client.joined) {
        if (msg.type !== P.MSG.JOIN) return;
        if (msg.protocol !== P.PROTOCOL_VERSION) {
          sendError(ws, "protocol", "Protocol version mismatch. Reload the game.");
          ws.close(4002, "protocol");
          return;
        }
        const result = room.join(msg.name);
        if (result.error) {
          sendError(ws, result.error, "Room is full.");
          ws.close(4003, "full");
          return;
        }
        clearTimeout(joinTimer);
        client.id = result.player.id;
        client.joined = true;
        byId.set(client.id, ws);
        send(ws, {
          type: P.MSG.WELCOME,
          protocol: P.PROTOCOL_VERSION,
          id: client.id,
          hostId: room.hostId,
          name: result.player.name,
        });
        broadcast(room.lobby());
        if (result.matchInfo) send(ws, result.matchInfo);
        return;
      }

      switch (msg.type) {
        case P.MSG.STATE: {
          room.setState(client.id, msg);
          break;
        }
        case P.MSG.FIRE: {
          dispatch(room.fire(client.id, msg).messages);
          break;
        }
        case P.MSG.COLLIDERS: {
          if (!room.setColliders(client.id, msg.boxes)) {
            sendError(ws, "colliders", "Rejected collider upload.");
          }
          break;
        }
        case P.MSG.START: {
          const result = room.start(client.id);
          if (result.error) {
            sendError(ws, result.error, "Only the host can start a match.");
            break;
          }
          dispatch(result.messages);
          break;
        }
        case P.MSG.LEAVE: {
          ws.close(1000, "left");
          break;
        }
        case P.MSG.PING: {
          send(ws, { type: P.MSG.PONG, t: msg.t });
          break;
        }
        default:
          break;
      }
    });

    ws.on("close", () => {
      clearTimeout(joinTimer);
      const removed = clients.get(ws);
      clients.delete(ws);
      if (!removed || !removed.joined) return;
      byId.delete(removed.id);
      const result = room.leave(removed.id);
      dispatch(result.messages);
      if (room.state === "lobby") broadcast(room.lobby());
    });

    ws.on("error", (err) => {
      console.error("[lan] socket error", err && err.message);
    });
  });

  const heartbeat = setInterval(() => {
    for (const [ws, client] of clients) {
      if (!client.alive) {
        client.misses++;
        if (client.misses >= 3) {
          ws.terminate();
          continue;
        }
      } else {
        client.misses = 0;
      }
      client.alive = false;
      try {
        ws.ping();
      } catch {}
    }
  }, 5000);

  const tick = setInterval(() => {
    const out = room.tick();
    dispatch(out.messages);
    if (room.state === "live") broadcast(room.snapshot());
  }, P.SNAPSHOT_MS);

  function listen(listenPort = port, host = "0.0.0.0") {
    return new Promise((resolve, reject) => {
      httpServer.once("error", reject);
      httpServer.listen(listenPort, host, () => {
        httpServer.removeListener("error", reject);
        resolve(httpServer.address().port);
      });
    });
  }

  function close() {
    clearInterval(heartbeat);
    clearInterval(tick);
    for (const ws of clients.keys()) {
      try {
        ws.terminate();
      } catch {}
    }
    return new Promise((resolve) => {
      wss.close(() => {
        httpServer.close(() => resolve());
      });
    });
  }

  return { port, root: rootDir, httpServer, wss, room, listen, close };
}

function lanUrls(port) {
  const urls = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const net of entries || []) {
      if (net.family === "IPv4" && !net.internal) {
        urls.push(`http://${net.address}:${port}/`);
      }
    }
  }
  return urls;
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const argPort = process.argv.indexOf("--port");
  const port =
    argPort >= 0
      ? Number(process.argv[argPort + 1])
      : Number(process.env.PORT) || 8787;
  const server = createLanServer({ port });
  server
    .listen(port, "0.0.0.0")
    .then((actual) => {
      console.log("Saltline LAN server");
      console.log(`  Local:   http://127.0.0.1:${actual}/`);
      for (const url of lanUrls(actual)) console.log(`  Network: ${url}`);
      console.log("  Same Wi-Fi only. Allow port " + actual + " in the firewall.");
    })
    .catch((err) => {
      console.error("[lan] failed to listen", err);
      process.exitCode = 1;
    });
  const stop = () => {
    server.close().finally(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
