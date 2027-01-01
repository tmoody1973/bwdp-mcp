import { createServer, request } from "node:http";
import { connect } from "node:net";
import { gzipSync } from "node:zlib";
import { afterEach, expect, test, vi } from "vitest";
import { listCatalog } from "../../src/server/tools/list-catalog.js";
import { createHttpApp, createRateLimiter, hardenServer, logSafe, readConfig } from "../../src/server/http.js";
import { STUB_VIEWS } from "../helpers/views.js";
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
  expect(readConfig({})).toEqual({ port: 3001, publicServerUrl: null, trustProxyHops: 0, commit: "unknown" });
  expect(readConfig({ PORT: "0" }).port).toBe(0);
  expect(readConfig({ TRUST_PROXY_HOPS: "2" }).trustProxyHops).toBe(2);
});

test.each(["abc", "-1", "65536", "3001.5", "0x10", " "])("PORT %j stops start-up", (PORT) => {
  expect(() => readConfig({ PORT })).toThrow("PORT must be a whole number from 0 to 65535");
});

test.each(["3", "-1", "1.5", "true", " "])("TRUST_PROXY_HOPS %j stops start-up without echoing it", (value) => {
  expect(() => readConfig({ TRUST_PROXY_HOPS: value }))
    .toThrow(new Error("TRUST_PROXY_HOPS must be a whole number from 0 to 2"));
});

test("a PUBLIC_SERVER_URL that is not a web address stops start-up", () => {
  expect(() => readConfig({ PUBLIC_SERVER_URL: "bwdp.moodyco.dev" })).toThrow("PUBLIC_SERVER_URL must be");
});

const SHA = "0123456789abcdef0123456789abcdef01234567";
test.each<[env: Record<string, string>, commit: string]>([
  [{}, "unknown"],
  [{ GIT_COMMIT: SHA }, "0123456"],
  [{ GIT_COMMIT: "abcdef0" }, "abcdef0"],
  [{ SOURCE_COMMIT: SHA }, "0123456"],
  [{ GIT_COMMIT: "", SOURCE_COMMIT: SHA }, "0123456"],
  [{ GIT_COMMIT: "abcdef0", SOURCE_COMMIT: SHA }, "abcdef0"],
  [{ GIT_COMMIT: "abcdef" }, "unknown"],
  [{ GIT_COMMIT: SHA + "0" }, "unknown"],
  [{ GIT_COMMIT: "abcdef0\n" }, "unknown"],
  [{ GIT_COMMIT: "<script>" }, "unknown"],
])("commit from %j is %s", (env, commit) => {
  expect(readConfig(env).commit).toBe(commit);
});

test("health check says unknown when no commit is given", async () => {
  const s = await start();
  expect(await (await fetch(s.url + "/healthz")).json()).toMatchObject({ ok: true, commit: "unknown" });
});

test("health check returns exactly the five fields", async () => {
  const s = await start({ commit: "0123456" });
  const r = await fetch(s.url + "/healthz");
  expect(r.status).toBe(200);
  expect(await r.json())
    .toEqual({ ok: true, buildId: ds.build.buildId, siteBuilt: ds.build.siteBuilt, tools: 13, commit: "0123456" });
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

test("by default a forged X-Forwarded-For does not change the key", async () => {
  quiet();
  const s = await start({ now: () => 0 });
  const from = (i: number) => post(s.url, PING, { "x-forwarded-for": `10.0.${i}.1` });
  for (let i = 0; i < 60; i++) expect((await from(i)).status).toBe(200);
  expect((await from(60)).status).toBe(429);
});

test("with one trusted proxy, only its own X-Forwarded-For entry picks the key", async () => {
  quiet();
  const s = await start({ limitPerMinute: 1, now: () => 0, trustProxyHops: 1 });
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
])("%s %s answers %i with no banner or detail", async (method, path, status) => {
  quiet();
  const s = await start();
  const r = await fetch(s.url + path, { method });
  expect(r.status).toBe(status);
  expect(r.headers.get("x-powered-by")).toBeNull();
  expect(await r.text()).not.toMatch(/express|<html|node_modules|\/Users\//i);
});

test.each(["GET", "DELETE", "PUT", "PATCH", "HEAD", "TRACE", "PROPFIND"])("%s /mcp is 405 with Allow", async (method) => {
  quiet();
  const s = await start();
  const res = await new Promise<{ status?: number; allow?: string }>((resolve, reject) => {
    request(s.url + "/mcp", { method }, (r) => {
      r.resume();
      resolve({ status: r.statusCode, allow: r.headers.allow });
    }).on("error", reject).end();
  });
  expect(res).toEqual({ status: 405, allow: "POST, OPTIONS" });
});

const listCall = (id: number) =>
  ({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "list_catalog", arguments: {} } });

test.each([
  "application/json", "application/json;", "application/json; x", "application/json;;a",
  "APPLICATION/JSON", "text/plain",
])("a batch typed %j is refused and no tool runs", async (type) => {
  quiet();
  const run = vi.spyOn(listCatalog, "run");
  const s = await start();
  const r = await post(s.url, JSON.stringify([listCall(1), listCall(2)]), { "content-type": type });
  expect(r.status).toBe(type === "text/plain" ? 415 : 400);
  if (type !== "text/plain") {
    expect(await r.json()).toEqual({ jsonrpc: "2.0", error: { code: -32600, message: "Invalid request" }, id: null });
  }
  expect(run).not.toHaveBeenCalled();
  expect((await post(s.url, JSON.stringify(listCall(3)))).status).toBe(200);
  expect(run).toHaveBeenCalledTimes(1);
});

test("a refused batch still counts against the limit", async () => {
  quiet();
  const s = await start({ limitPerMinute: 1, now: () => 0 });
  expect((await post(s.url, "[]")).status).toBe(400);
  expect((await post(s.url)).status).toBe(429);
});

test("control characters and length are removed from logged values", () => {
  expect(logSafe("a\nb\u001b[31m\u0000\u007f")).not.toMatch(/[\x00-\x1f\x7f]/);
  expect(logSafe("a\u0080\u009b\u009f\u2028\u2029b")).toBe("a?????b");
  expect(logSafe("x".repeat(500))).toHaveLength(64);
  expect(logSafe("x".repeat(500), 200)).toHaveLength(200);
});

test("a client cannot forge or colour a log line", async () => {
  const log = quiet();
  const s = await start();
  const version = "2099-01-01\nmcp FORGED 200\u001b[31m";
  await (await post(s.url, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: {
    "io.modelcontextprotocol/protocolVersion": version,
    "io.modelcontextprotocol/clientInfo": { name: "t", version: "1" },
    "io.modelcontextprotocol/clientCapabilities": {},
  } } }), { "mcp-protocol-version": "2099-01-01", "mcp-method": "tools/list" })).text();
  await vi.waitFor(() => expect(String(log.mock.calls)).toContain("mcp POST"));
  expect(log.mock.calls.length).toBeGreaterThan(1);
  for (const call of log.mock.calls) expect(call.join(" ")).not.toMatch(/[\x00-\x1f\x7f]/);
});

test("the request log names only known HTTP methods", async () => {
  const log = quiet();
  const s = await start();
  await (await fetch(s.url + "/mcp", { method: "PUT" })).text();
  await vi.waitFor(() => expect(String(log.mock.calls)).toContain("mcp OTHER - - 405"));
});

test("the limiter keeps only the first 64 characters of a key", () => {
  const limiter = createRateLimiter(1, () => 0);
  limiter.hit("k".repeat(64) + "a");
  expect(limiter.hit("k".repeat(64) + "b")).toBeGreaterThan(0);
  expect(limiter.size()).toBe(1);
});

test("headers must arrive well before the whole request", () => {
  const server = createServer();
  hardenServer(server);
  expect([server.headersTimeout, server.requestTimeout]).toEqual([10_000, 30_000]);
});

/** Write exactly these header bytes (latin1) and body: fetch would tidy or refuse them. */
function rawPost(url: string, headers: string[], body: Buffer, host = "127.0.0.1"): Promise<{ status: number; bytes: number; text: string }> {
  const chunked = headers.some((line) => /^transfer-encoding:/i.test(line));
  const head = ["POST /mcp HTTP/1.1", `Host: ${host}`, "Connection: close", "Accept: application/json, text/event-stream",
    ...headers, ...(chunked ? [] : [`Content-Length: ${body.length}`])].join("\r\n") + "\r\n\r\n";
  const payload = chunked
    ? Buffer.concat([Buffer.from(body.length.toString(16) + "\r\n"), body, Buffer.from("\r\n0\r\n\r\n")])
    : body;
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const socket = connect(Number(new URL(url).port), "127.0.0.1", () => {
      socket.write(Buffer.concat([Buffer.from(head, "latin1"), payload]));
    });
    socket.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
      // A 200 stream says keep-alive whatever we ask, so stop at its last chunk.
      if (chunk.toString("latin1").endsWith("0\r\n\r\n")) socket.end();
    });
    // A server that refuses unread may reset after answering: only a reset with no answer is a failure.
    socket.on("error", (error) => {
      if (chunks.length === 0) reject(error);
    });
    socket.on("close", () => {
      const all = Buffer.concat(chunks);
      resolve({ status: Number(all.toString("latin1", 9, 12)), bytes: all.length, text: all.toString() });
    });
  });
}

const batch = Buffer.from(JSON.stringify(Array.from({ length: 100 }, (_, i) => listCall(i))));
const json = (value: string) => `Content-Type: ${value}`;
const JSON_TYPE = json("application/json");

test.each<[name: string, headers: string[], body: Buffer, status: number]>([
  ["a trailing 0xA0 byte", [json("application/json\xa0")], batch, 415],
  ["a leading 0xA0 byte", [json("\xa0application/json")], batch, 415],
  ["0xA0 before a parameter", [json("application/json\xa0; charset=utf-8")], batch, 415],
  ["a trailing 0x85 byte", [json("application/json\x85")], batch, 415],
  ["a trailing tab", [json("application/json\t")], batch, 400],
  ["trailing spaces", [json("application/json   ")], batch, 400],
  ["upper case", [json("APPLICATION/JSON")], batch, 400],
  ["mixed case", [json("application/JSON")], batch, 400],
  ["a bare semicolon", [json("application/json;")], batch, 400],
  ["application/x-json", [json("application/x-json")], batch, 415],
  ["a +json suffix", [json("application/vnd.x+json")], batch, 415],
  ["text/json", [json("text/json")], batch, 415],
  ["text/plain", [json("text/plain")], batch, 415],
  ["no content type", [], batch, 415],
  ["two types, JSON first", [JSON_TYPE, json("text/plain")], batch, 400],
  ["two types, JSON last", [json("text/plain"), JSON_TYPE], batch, 415],
  ["charset latin1", [json("application/json; charset=latin1")], batch, 415],
  ["charset utf-16le", [json("application/json; charset=utf-16le")], Buffer.from(batch.toString(), "utf16le"), 400],
  ["gzip", [JSON_TYPE, "Content-Encoding: gzip"], gzipSync(batch), 415],
  ["GZIP", [JSON_TYPE, "Content-Encoding: GZIP"], gzipSync(batch), 415],
  ["br on a plain body", [JSON_TYPE, "Content-Encoding: br"], batch, 415],
  ["an encoding with 0xA0", [JSON_TYPE, "Content-Encoding: identity\xa0"], batch, 415],
  ["identity", [JSON_TYPE, "Content-Encoding: identity"], batch, 400],
  ["chunked JSON", [JSON_TYPE, "Transfer-Encoding: chunked"], batch, 400],
  ["chunked with 0xA0", [json("application/json\xa0"), "Transfer-Encoding: chunked"], batch, 415],
  ["chunked with no type", ["Transfer-Encoding: chunked"], batch, 415],
  ["a byte-order mark", [JSON_TYPE], Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), batch]), 400],
  ["a leading 0xA0 in the body", [JSON_TYPE], Buffer.concat([Buffer.from([0xc2, 0xa0]), batch]), 400],
  ["body null", [JSON_TYPE], Buffer.from("null"), 400],
  ["body string", [JSON_TYPE], Buffer.from('"x"'), 400],
  ["body number", [JSON_TYPE], Buffer.from("5"), 400],
])("%s is refused before any tool runs", async (_, headers, body, status) => {
  quiet();
  const run = vi.spyOn(listCatalog, "run");
  const s = await start();
  const r = await rawPost(s.url, headers, body);
  expect(r.status).toBe(status);
  expect(r.bytes).toBeLessThan(1024);
  expect(run).not.toHaveBeenCalled();
});

test("a single object with a charset still works, byte for byte as a client sends it", async () => {
  quiet();
  const s = await start();
  const r = await rawPost(s.url, [json("application/json; charset=utf-8")], Buffer.from(PING));
  expect(r.status).toBe(200);
});

test("the request log names only the JSON-RPC methods the server handles", async () => {
  const log = quiet();
  const s = await start();
  for (const method of ["zzzsecretword", "__proto__", "constructor", "notifications/zzzsecretword", "resources/templates/list"])
    await (await post(s.url, JSON.stringify({ jsonrpc: "2.0", id: 1, method }))).text();
  const lines = () => log.mock.calls.map(([line]) => String(line)).filter((line) => line.startsWith("mcp "));
  await vi.waitFor(() => expect(lines()).toHaveLength(5));
  expect(lines().map((line) => line.split(" ")[2])).toEqual(
    ["OTHER", "OTHER", "OTHER", "notifications", "resources/templates/list"]);
});

const PUBLIC = { publicServerUrl: "https://bwdp.moodyco.dev/mcp" };
const callWithHost = (url: string, host: string, headers: string[] = []) =>
  rawPost(url, [JSON_TYPE, ...headers], Buffer.from(JSON.stringify(listCall(1))), host);

test.each<[host: string, opts: { publicServerUrl?: string }]>([
  ["evil.example", PUBLIC], ["evil.example:3001", PUBLIC], ["bwdp.moodyco.dev.evil.example", PUBLIC],
  ["x.bwdp.moodyco.dev", PUBLIC], ["", PUBLIC], ["not a host", PUBLIC],
  // A Host is a name and an optional port. Anything shaped like an address with a path or a login is refused.
  ["localhost/x", PUBLIC], ["localhost#.evil.example", PUBLIC], ["localhost\\.evil.example", PUBLIC],
  ["evil.example@localhost", PUBLIC], ["localhost?x", PUBLIC],
  ["bwdp.moodyco.dev", {}], ["evil.example", {}],
])("Host %j with %j gets 403 and no tool runs", async (host, opts) => {
  quiet();
  const run = vi.spyOn(listCatalog, "run");
  const s = await start(opts);
  const r = await callWithHost(s.url, host);
  expect(r.status).toBe(403);
  expect(r.text).toContain('{"jsonrpc":"2.0","error":{"code":-32000,"message":"Host not allowed"},"id":null}');
  expect(run).not.toHaveBeenCalled();
});

test.each<[host: string, opts: { publicServerUrl?: string }]>([
  ["bwdp.moodyco.dev", PUBLIC], ["bwdp.moodyco.dev:443", PUBLIC], ["BWDP.moodyco.dev", PUBLIC],
  ["bwdp.moodyco.dev", { publicServerUrl: "https://bwdp.moodyco.dev:8443/mcp" }],
  ["localhost:3001", PUBLIC], ["127.0.0.1", PUBLIC], ["[::1]:9999", PUBLIC],
  ["localhost", {}], ["127.0.0.1:1", {}], ["[::1]", {}],
])("Host %j with %j is answered", async (host, opts) => {
  quiet();
  const run = vi.spyOn(listCatalog, "run");
  const s = await start(opts);
  expect((await callWithHost(s.url, host)).status).toBe(200);
  expect(run).toHaveBeenCalledOnce();
});

test("a foreign Origin with a correct Host gets a normal answer", async () => {
  quiet();
  const s = await start(PUBLIC);
  const r = await callWithHost(s.url, "bwdp.moodyco.dev", ["Origin: https://example.org"]);
  expect(r.status).toBe(200);
  expect(r.text).toContain("21 topics");
  expect(r.text).toMatch(/^access-control-allow-origin: \*\r$/im);
  expect(r.text).not.toMatch(/access-control-allow-credentials/i);
});

test("a preflight with a foreign Host is refused too", async () => {
  quiet();
  const s = await start(PUBLIC);
  const status = await new Promise((resolve, reject) => {
    request(s.url + "/mcp", { method: "OPTIONS", headers: { host: "evil.example" } }, (r) => {
      r.resume();
      resolve(r.statusCode);
    }).on("error", reject).end();
  });
  expect(status).toBe(403);
});

test("the health check answers any Host", async () => {
  const s = await start(PUBLIC);
  const status = await new Promise((resolve, reject) => {
    request(s.url + "/healthz", { headers: { host: "10.0.0.7:3001" } }, (r) => {
      r.resume();
      resolve(r.statusCode);
    }).on("error", reject).end();
  });
  expect(status).toBe(200);
});

test("a refused Host is logged short and without control characters", async () => {
  const log = quiet();
  const s = await start(PUBLIC);
  await callWithHost(s.url, "evil\x9b31m" + "x".repeat(500));
  const lines = log.mock.calls.map(([line]) => String(line));
  expect(lines).toEqual([`Host refused: evil?31m${"x".repeat(56)}`]);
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
  expect(status).toBe(415);
});

test("a request that throws gets a generic 500 and the server keeps answering", async () => {
  const log = quiet();
  let broken = false;
  const flaky = { ...ds, get build() {
    if (broken) throw new Error("secret /srv/path");
    return ds.build;
  } };
  const s = await listen(createHttpApp(flaky, { views: STUB_VIEWS }));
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
