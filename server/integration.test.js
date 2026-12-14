import test from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { createLanServer } from "./lan-server.mjs";

function makeClient(url) {
  const messages = [];
  const waiters = [];
  let ws = null;

  function ensure() {
    if (ws) return ws;
    ws = new WebSocket(url);
    ws.on("error", () => {});
    ws.on("message", (buffer) => {
      let msg;
      try {
        msg = JSON.parse(buffer.toString());
      } catch {
        return;
      }
      const waiter = waiters.find((w) => w.type === msg.type);
      if (waiter) {
        waiters.splice(waiters.indexOf(waiter), 1);
        clearTimeout(waiter.timer);
        waiter.resolve(msg);
      } else {
        messages.push(msg);
      }
    });
    return ws;
  }

  return {
    open() {
      const socket = ensure();
      return Promise.race([
        new Promise((resolve, reject) => {
          if (socket.readyState === WebSocket.OPEN) resolve();
          else {
            socket.once("open", resolve);
            socket.once("error", reject);
          }
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("open timeout")), 5000),
        ),
      ]);
    },
    send: (msg) => ensure().send(JSON.stringify(msg)),
    wait(type, timeout = 3000) {
      const index = messages.findIndex((m) => m.type === type);
      if (index >= 0) return Promise.resolve(messages.splice(index, 1)[0]);
      return new Promise((resolve, reject) => {
        const waiter = { type, resolve };
        waiter.timer = setTimeout(() => {
          const i = waiters.indexOf(waiter);
          if (i >= 0) waiters.splice(i, 1);
          reject(new Error(`timeout waiting for ${type}`));
        }, timeout);
        waiters.push(waiter);
      });
    },
    close: () => {
      if (!ws) return;
      try {
        ws.close();
      } catch {}
    },
  };
}

test("two clients join, start and receive snapshots", async () => {
  const server = createLanServer({ port: 0, root: "dist" });
  const port = await server.listen(0, "127.0.0.1");
  const url = `ws://127.0.0.1:${port}/ws`;
  const a = makeClient(url);
  const b = makeClient(url);
  try {
    await a.open();
    await b.open();
    a.send({ type: "join", name: "A", protocol: 1 });
    b.send({ type: "join", name: "B", protocol: 1 });
    const welcomeA = await a.wait("welcome");
    const welcomeB = await b.wait("welcome");
    assert.notEqual(welcomeA.id, welcomeB.id);
    assert.ok(
      welcomeA.hostId === welcomeA.id || welcomeA.hostId === welcomeB.id,
    );

    const host = welcomeA.hostId === welcomeA.id ? a : b;
    host.send({ type: "start" });
    const [startA, startB] = await Promise.all([
      a.wait("matchStart"),
      b.wait("matchStart"),
    ]);
    assert.equal(startA.players.length, 2);
    assert.equal(startB.players.length, 2);
    assert.notDeepEqual(startA.spawn, startB.spawn);

    const snapshot = await a.wait("snapshot");
    assert.equal(snapshot.players.length, 2);
    assert.ok(snapshot.remaining > 0);
    assert.ok(snapshot.players.every((p) => p.alive));
  } finally {
    a.close();
    b.close();
    await server.close();
  }
});

test("room cap rejects the ninth client and host migration broadcasts", async () => {
  const server = createLanServer({ port: 0, root: "dist" });
  const port = await server.listen(0, "127.0.0.1");
  const url = `ws://127.0.0.1:${port}/ws`;
  const clients = Array.from({ length: 8 }, () => makeClient(url));
  const extra = makeClient(url);
  try {
    for (const client of clients) await client.open();
    await extra.open();
    clients.forEach((c, i) =>
      c.send({ type: "join", name: "P" + i, protocol: 1 }),
    );
    const welcomes = await Promise.all(clients.map((c) => c.wait("welcome")));
    extra.send({ type: "join", name: "P8", protocol: 1 });
    const rejected = await extra.wait("error");
    assert.equal(rejected.code, "full");

    const hostIndex = welcomes.findIndex((w) => w.id === w.hostId);
    assert.ok(hostIndex >= 0);
    const witness = clients[(hostIndex + 1) % clients.length];
    clients[hostIndex].close();
    const migrated = await witness.wait("hostChanged");
    assert.notEqual(migrated.hostId, welcomes[hostIndex].id);
    assert.ok(welcomes.some((w) => w.id === migrated.hostId));
  } finally {
    clients.forEach((c) => c.close());
    extra.close();
    await server.close();
  }
});

test("protocol mismatch is rejected", async () => {
  const server = createLanServer({ port: 0, root: "dist" });
  const port = await server.listen(0, "127.0.0.1");
  const url = `ws://127.0.0.1:${port}/ws`;
  const client = makeClient(url);
  try {
    await client.open();
    client.send({ type: "join", name: "old", protocol: 999 });
    const error = await client.wait("error");
    assert.equal(error.code, "protocol");
  } finally {
    client.close();
    await server.close();
  }
});
