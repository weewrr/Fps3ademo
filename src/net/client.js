// Browser WebSocket client: connection, retry, heartbeat and RTT.
import { PROTOCOL_VERSION } from "../shared/protocol.js";
import { t } from "../core/i18n.js";

export function serverHostFrom(loc) {
  const host = (loc && loc.hostname) || "127.0.0.1";
  if (loc && loc.port === "5173") return `${host}:8787`;
  if (loc && loc.host) return loc.host;
  return `${host}:8787`;
}

export function defaultServerHost() {
  return serverHostFrom(location);
}

export function buildSocketUrl(hostInput) {
  let raw = String(hostInput || "").trim() || defaultServerHost();
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  if (/^wss?:\/\//i.test(raw)) {
    raw = raw.replace(/\/+$/, "");
    return raw.endsWith("/ws") ? raw : `${raw}/ws`;
  }
  raw = raw.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (raw.endsWith("/ws")) raw = raw.slice(0, -3);
  return `${proto}//${raw}/ws`;
}

export function createNetClient({ onMessage, onStatus } = {}) {
  let socket = null;
  let closedByUser = false;
  let fatal = false;
  let attempt = 0;
  let retryTimer = null;
  let pingTimer = null;
  let latency = null;
  const queue = [];

  function status(patch) {
    try {
      onStatus && onStatus(patch);
    } catch {}
  }

  function flush() {
    while (
      queue.length &&
      socket &&
      socket.readyState === WebSocket.OPEN
    ) {
      socket.send(queue.shift());
    }
  }

  function stopPing() {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  }

  function startPing() {
    stopPing();
    pingTimer = setInterval(() => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "ping", t: performance.now() }));
      }
    }, 2000);
  }

  function scheduleRetry() {
    if (closedByUser || fatal) {
      status({ status: fatal ? "error" : "closed", message: t("net.closed") });
      return;
    }
    if (attempt >= 3) {
      fatal = true;
      status({
        status: "error",
        message: t("net.unreachable"),
      });
      return;
    }
    const delay = [1000, 2000, 4000][attempt] || 4000;
    attempt++;
    status({
      status: "reconnecting",
      attempt,
      message: t("net.reconnecting", { n: attempt }),
    });
    retryTimer = setTimeout(() => open(), delay);
  }

  function open() {
    retryTimer = null;
    if (closedByUser) return;
    status({ status: "connecting", attempt });
    let next;
    try {
      next = new WebSocket(url);
    } catch (error) {
      scheduleRetry();
      return;
    }
    socket = next;
    socket.addEventListener("open", () => {
      attempt = 0;
      status({ status: "open" });
      flush();
      startPing();
    });
    socket.addEventListener("message", (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== "string") return;
      if (msg.type === "pong") {
        const sent = Number(msg.t);
        if (Number.isFinite(sent)) latency = Math.max(0, performance.now() - sent);
        return;
      }
      if (msg.type === "error") {
        fatal = true;
        status({
          status: "error",
          message: msg.message || msg.code || t("net.error"),
        });
      }
      try {
        onMessage && onMessage(msg);
      } catch (error) {
        console.error("[net] message handler threw", error);
      }
    });
    socket.addEventListener("close", () => {
      stopPing();
      socket = null;
      scheduleRetry();
    });
    socket.addEventListener("error", () => {
      // close will follow; keep errors quiet in the console.
    });
  }

  let url = "";

  return {
    connect(nextUrl) {
      url = nextUrl;
      closedByUser = false;
      fatal = false;
      attempt = 0;
      if (retryTimer) clearTimeout(retryTimer);
      if (socket) {
        try {
          socket.close(1000, "reconnect");
        } catch {}
        socket = null;
      }
      open();
    },
    send(type, payload = {}) {
      const text = JSON.stringify({ type, ...payload });
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(text);
        return true;
      }
      if (queue.length < 50) queue.push(text);
      return false;
    },
    join(name) {
      return this.send("join", { name, protocol: PROTOCOL_VERSION });
    },
    close() {
      closedByUser = true;
      stopPing();
      if (retryTimer) clearTimeout(retryTimer);
      if (socket) {
        try {
          socket.close(1000, "left");
        } catch {}
      }
      socket = null;
    },
    get latency() {
      return latency;
    },
    get connected() {
      return !!socket && socket.readyState === WebSocket.OPEN;
    },
  };
}
