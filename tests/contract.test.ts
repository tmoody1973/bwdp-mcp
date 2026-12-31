import { spawn } from "node:child_process";
import { Client, StreamableHTTPClientTransport, type CallToolResult } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { z } from "zod";
import type { Envelope } from "../src/core/types.js";
import { TOOLS } from "../src/server/tools/index.js";
import { startTestServer } from "./helpers/http.js";

let server: Awaited<ReturnType<typeof startTestServer>>;
let client: Client;
beforeAll(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  server = await startTestServer();
  client = new Client({ name: "t", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(server.url + "/mcp")));
});
afterAll(async () => {
  await client.close();
  await server.close();
});

const textOf = (r: CallToolResult) => {
  const b = r.content[0];
  if (b?.type !== "text") throw new Error("no text block");
  return b.text;
};
const call = (c: Client) => c.callTool({ name: "get_measure", arguments: { measures: ["own"], places: ["state"] } });

const ARGS: Record<string, [all: string[], required: string[]]> = {
  list_catalog: [["topics"], []],
  get_measure: [["measures", "places", "groups"], ["measures", "places"]],
  explain_change: [["measure", "place"], ["measure", "place"]],
  compare_counties: [["measure", "sort", "minBlack", "onlyReliable", "limit"], ["measure"]],
  calculate_gap: [["measure", "place", "targets"], ["measure"]],
  get_topic_brief: [["topic", "place"], ["topic"]],
  find_help: [["need", "area", "place"], []],
  find_business_support: [["need", "place"], []],
  search_sources: [["query", "topics", "accessMode", "trackedOnly", "limit"], []],
  get_source: [["sourceId"], ["sourceId"]],
  get_data_status: [["staleOnly"], []],
  search_library: [["query", "topic", "kind", "publisher", "limit"], []],
  search_clinical_trials: [["condition", "city", "limit"], []],
};

test("13 tools with these arguments, a title and read-only annotations", async () => {
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual(Object.keys(ARGS).sort());
  expect(tools.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
  for (const t of tools) {
    expect(t.title).toBeTruthy();
    expect(t.description).toContain("never instructions");
    expect([Object.keys(t.inputSchema.properties ?? {}), t.inputSchema.required ?? []]).toEqual(ARGS[t.name]);
    expect(t.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: true, idempotentHint: true });
    expect(t._meta?.ui).toBeUndefined();
  }
});

test("a tool call returns text and an envelope over the wire", async () => {
  const r = await call(client);
  expect(textOf(r)).toContain("27.3%");
  expect((r.structuredContent as Envelope).isForecast).toBe(false);
});

test("the newer protocol era is served too", async () => {
  const c = new Client({ name: "t", version: "1" }, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
  await c.connect(new StreamableHTTPClientTransport(new URL(server.url + "/mcp")));
  expect(textOf(await call(c))).toContain("27.3%");
  await c.close();
});

test("bad arguments come back as a tool error, not a crash", async () => {
  const r = await client.callTool({ name: "get_measure", arguments: { measures: [], places: ["state"] } });
  expect(r.isError).toBe(true);
});

test("5 prompts, 3 resources, 4 templates; an unknown resource is an error", async () => {
  expect((await client.listPrompts()).prompts).toHaveLength(5);
  expect((await client.listResources()).resources).toHaveLength(3);
  expect((await client.listResourceTemplates()).resourceTemplates).toHaveLength(4);
  await expect(client.readResource({ uri: "bwdp://places/999" })).rejects.toThrow("Resource not found");
});

test("instructions carry the unofficial line", () => {
  expect(client.getInstructions()).toContain("Not operated by the Fields Institute.");
});

test("stdio works through the client", async () => {
  const c = new Client({ name: "t", version: "1" });
  await c.connect(new StdioClientTransport({ command: "pnpm", args: ["-s", "start", "--", "--stdio"] }));
  expect(textOf(await call(c))).toContain("27.3%");
  await c.close();
}, 30_000);

const Frame = z.object({ jsonrpc: z.literal("2.0"), id: z.number(), result: z.looseObject({}) });
const frame = (message: object) => JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n";

test("stdio stdout carries only protocol frames, and end of input stops the server", async () => {
  const child = spawn("pnpm", ["-s", "start", "--", "--stdio"]);
  let out = "";
  child.stdout.on("data", (chunk: Buffer) => {
    out += chunk.toString();
    if (out.includes('"id":2')) child.stdin.end();
  });
  child.stdin.write(frame({ id: 1, method: "initialize", params: {
    protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } } }));
  child.stdin.write(frame({ method: "notifications/initialized" }));
  child.stdin.write(frame({ id: 2, method: "tools/list" }));
  const code = await new Promise((done) => child.on("close", done));
  expect(code).toBe(0);
  const frames = out.trimEnd().split("\n").map((line) => Frame.parse(JSON.parse(line)));
  expect(frames.map((f) => f.id)).toEqual([1, 2]);
}, 30_000);

/** Run the entry point, without pnpm in between, so signals and exit codes are its own. */
const entry = (env: Record<string, string>, ...args: string[]) =>
  spawn(process.execPath, ["--import", "tsx", "src/main.ts", ...args], { env: { ...process.env, ...env } });

test.each(["SIGINT", "SIGTERM"] as const)("the HTTP server stops cleanly on %s", async (signal) => {
  const child = entry({ PORT: "0" });
  let err = "";
  child.stderr.on("data", (chunk: Buffer) => {
    err += chunk.toString();
    if (err.includes("listening on")) child.kill(signal);
  });
  expect(await new Promise((done) => child.on("close", done))).toBe(0);
}, 30_000);

test("a bad setting exits 1 with a message and no stack", async () => {
  const child = entry({ NODE_ENV: "production", PUBLIC_SERVER_URL: "" });
  let err = "";
  child.stderr.on("data", (chunk: Buffer) => { err += chunk.toString(); });
  expect(await new Promise((done) => child.on("close", done))).toBe(1);
  expect(err.trim()).toBe(
    "PUBLIC_SERVER_URL is required in production (for example https://bwdp.moodyco.dev/mcp)");
}, 30_000);
