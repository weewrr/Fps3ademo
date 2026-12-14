import test from "node:test";
import assert from "node:assert/strict";
import { serverHostFrom } from "../src/net/client.js";

test("serverHostFrom keeps the page origin when the LAN server serves it", () => {
  assert.equal(
    serverHostFrom({ hostname: "192.168.1.23", port: "8787", host: "192.168.1.23:8787" }),
    "192.168.1.23:8787",
  );
  assert.equal(
    serverHostFrom({ hostname: "127.0.0.1", port: "9000", host: "127.0.0.1:9000" }),
    "127.0.0.1:9000",
  );
});

test("serverHostFrom maps the Vite dev port to the LAN server port", () => {
  assert.equal(
    serverHostFrom({ hostname: "127.0.0.1", port: "5173", host: "127.0.0.1:5173" }),
    "127.0.0.1:8787",
  );
});

test("serverHostFrom falls back for file and hostless pages", () => {
  assert.equal(
    serverHostFrom({ hostname: "", port: "", host: "" }),
    "127.0.0.1:8787",
  );
  assert.equal(
    serverHostFrom({ hostname: "example.com", port: "", host: "example.com" }),
    "example.com",
  );
});
