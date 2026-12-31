import { request } from "node:http";
import { afterEach, expect, test, vi } from "vitest";
import { createHttpApp, createRateLimiter, readConfig } from "../../src/server/http.js";
import { ds } from "../helpers/ds.js";
import { listen, startTestServer } from "../helpers/http.js";

const open: Array<{ close: () => Promise<void> }> = [];
const start = async (opts?: Parameters<typeof startTestServer>[0]) => {
  const s = await startTestServer(opts);
  open.push(s);
  return s;
};
afterEach(async () => {
  await Promise.all(open.splice(0).map((s) => s.close()));
  vi.restoreAllMocks();
});

const HEADERS = { "content-type": "application/json", accept: "application/json, text/event-stream" };
const PING = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" });
const post = (url: string, body: string = PING, headers: Record<string, string> = {}) =>
  fetch(url + "/mcp", { method: "POST", headers: { ...HEADERS, ...headers }, body });
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

test("production refuses to start without a public URL", () => {
  expect(() => readConfig({ NODE_ENV: "production" })).toThrow("PUBLIC_SERVER_URL is required in production");
  expect(() => readConfig({ NODE_ENV: "production", PUBLIC_SERVER_URL: "http://bwdp.moodyco.dev/mcp" }))
    .toThrow("PUBLIC_SERVER_URL is required in production");
  expect(readConfig({ NODE_ENV: "production", PUBLIC_SERVER_URL: "https://bwdp.moodyco.dev/mcp" }).publicServerUrl)
    .toBe("https://bwdp.moodyco.dev/mcp");
  expect(readConfig({})).toEqual({ port: 3001, publicServerUrl: null });
  expect(readConfig({ PORT: "0" }).port).toBe(0);
});

test.each(["abc", "-1", "65536", "3001.5", "0x10", " "])("PORT %j stops start-up", (PORT) => {
  expect(() => readConfig({ PORT })).toThrow("PORT must be a whole number from 0 to 65535");
});

test("a PUBLIC_SERVER_URL that is not a web address stops start-up", () => {
  expect(() => readConfig({ PUBLIC_SERVER_URL: "bwdp.moodyco.dev" })).toThrow("PUBLIC_SERVER_URL must be");
});

test("health check returns exactly the four fields", async () => {
  const s = await start();
  const r = await fetch(s.url + "/healthz");
  expect(r.status).toBe(200);
  expect(await r.json())
    .toEqual({ ok: true, buildId: ds.build.buildId, siteBuilt: ds.build.siteBuilt, tools: 13 });
});

test("request 4 of 3 in a minute is refused, and the window resets", async () => {
  quiet();
  let t = 0;
  const s = await start({ limitPerMinute: 3, now: () => t });
  for (let i = 0; i < 3; i++) expect((await post(s.url)).status).toBe(200);
  const r = await post(s.url);
  expect(r.status).toBe(429);
  expect(r.headers.get("retry-after")).toBe("60");
  expect(r.headers.get("access-control-allow-origin")).toBe("*");
  expect(await r.json()).toEqual({
    jsonrpc: "2.0", id: null,
    error: { code: -32000, message: "Rate limit exceeded. Try again shortly.", data: { retryAfter: 60 } },
  });
  expect((await fetch(s.url + "/healthz")).status).toBe(200);
  t = 61_000;
  expect((await post(s.url)).status).toBe(200);
});

test("the default limit is 60 a minute, and unreadable bodies count", async () => {
  quiet();
  const s = await start({ now: () => 0 });
  for (let i = 0; i < 60; i++) expect((await post(s.url, "{bad")).status).toBe(400);
  expect((await post(s.url)).status).toBe(429);
});

test("only the proxy's own X-Forwarded-For entry picks the key", async () => {
  quiet();
  const s = await start({ limitPerMinute: 1, now: () => 0 });
  const from = (value: string) => post(s.url, PING, { "x-forwarded-for": value });
  expect((await from("10.0.0.1")).status).toBe(200);
  expect((await from("6.6.6.6, 10.0.0.1")).status).toBe(429);
  expect((await from("10.0.0.2")).status).toBe(200);
});

test("the limiter never tracks more keys than its cap, and forgets old ones", () => {
  let t = 0;
  const limiter = createRateLimiter(1, () => t, 2);
  expect([limiter.hit("a"), limiter.hit("b"), limiter.hit("c")]).toEqual([0, 0, 0]);
  expect(limiter.size()).toBe(2);
  expect(limiter.hit("c")).toBe(60);
  t = 60_000;
  expect(limiter.hit("d")).toBe(0);
  expect(limiter.size()).toBe(1);
});

test.each([
  ["GET", "/", 404], ["GET", "/mcp/x", 404], ["GET", "/mcp/", 404], ["GET", "/MCP", 404],
  ["POST", "/healthz", 404], ["OPTIONS", "/nope", 404],
  ["GET", "/mcp", 405], ["DELETE", "/mcp", 405], ["PUT", "/mcp", 405],
])("%s %s answers %i with no banner or detail", async (method, path, status) => {
  quiet();
  const s = await start();
  const r = await fetch(s.url + path, { method });
  expect(r.status).toBe(status);
  expect(r.headers.get("x-powered-by")).toBeNull();
  expect(await r.text()).not.toMatch(/express|<html|node_modules|\/Users\//i);
});

test("CORS answers a preflight without credentials", async () => {
  const s = await start();
  const r = await fetch(s.url + "/mcp", {
    method: "OPTIONS", headers: { origin: "https://example.org", "access-control-request-method": "POST" },
  });
  expect(r.status).toBe(204);
  expect(r.headers.get("access-control-allow-origin")).toBe("*");
  expect(r.headers.get("access-control-allow-headers")).toBe("*");
  expect(r.headers.get("access-control-allow-credentials")).toBeNull();
});

test.each([
  ["not JSON", "{secret-argument", {}, 400],
  ["over 1 MB", JSON.stringify({ pad: "x".repeat(1024 * 1024) }), {}, 413],
  ["compressed", "xx", { "content-encoding": "gzip" }, 415],
])("a body that is %s gets a generic error", async (_, body, headers, status) => {
  const log = quiet();
  const s = await start();
  const r = await post(s.url, body, headers);
  expect(r.status).toBe(status);
  const text = await r.text();
  expect(text).not.toMatch(/stack|at |node_modules|\/Users\/|secret|body-parser|<html/);
  expect(JSON.parse(text)).toMatchObject({ jsonrpc: "2.0", id: null });
  expect(String(log.mock.calls)).not.toContain("secret-argument");
  expect((await post(s.url)).status).toBe(200);
});

// Headers only: the SDK refuses on the declared length, and a client still uploading could see a reset.
test("a declared length over 1 MB that is not JSON typed is refused unread", async () => {
  quiet();
  const s = await start();
  const status = await new Promise((resolve, reject) => {
    const req = request(s.url + "/mcp", {
      method: "POST", headers: { "content-type": "text/plain", "content-length": String(1024 * 1024 + 1) },
    }, (res) => {
      resolve(res.statusCode);
      req.destroy();
    });
    req.on("error", reject);
    req.flushHeaders();
  });
  expect(status).toBe(413);
});

test("a request that throws gets a generic 500 and the server keeps answering", async () => {
  const log = quiet();
  let broken = false;
  const flaky = { ...ds, get build() {
    if (broken) throw new Error("secret /srv/path");
    return ds.build;
  } };
  const s = await listen(createHttpApp(flaky));
  open.push(s);
  broken = true;
  const r = await post(s.url);
  expect(r.status).toBe(500);
  expect(await r.text()).not.toMatch(/secret|\/srv/);
  expect(String(log.mock.calls)).toContain("secret /srv/path");
  broken = false;
  expect((await post(s.url)).status).toBe(200);
});

test("the request log names the method and tool, never the arguments or unknown names", async () => {
  const log = quiet();
  const s = await start();
  const call = (name: string) => post(s.url, JSON.stringify(
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { query: "zebra-secret" } } }));
  await (await call("search_sources")).text();
  await (await call("zebra\nforged")).text();
  await vi.waitFor(() => expect(log.mock.calls.filter(([line]) => /^mcp /.test(String(line)))).toHaveLength(2));
  const lines = log.mock.calls.map(([line]) => String(line)).filter((line) => line.startsWith("mcp "));
  expect(lines[0]).toMatch(/^mcp POST tools\/call search_sources 200 \d+ms \d+B$/);
  expect(lines[1]).toMatch(/^mcp POST tools\/call - 200 \d+ms \d+B$/);
  expect(lines.join()).not.toContain("zebra");
});
