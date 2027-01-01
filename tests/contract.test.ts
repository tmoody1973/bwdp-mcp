import { spawn, type ChildProcess } from "node:child_process";
import { Client, StreamableHTTPClientTransport, type CallToolResult } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { z } from "zod";
import type { Envelope } from "../src/core/types.js";
import { dataLine } from "../src/server/envelope.js";
import { PROMPTS } from "../src/server/prompts.js";
import { RESOURCE_TEMPLATES, STATIC_RESOURCES } from "../src/server/resources.js";
import { TOOLS } from "../src/server/tools/index.js";
import { VIEW_URIS } from "../src/server/views.js";
import { ds } from "./helpers/ds.js";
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
  get_newest_figures: [[], []],
};

test("14 tools with these arguments, a title and read-only annotations", async () => {
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual(Object.keys(ARGS).sort());
  expect(tools.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
  for (const t of tools) {
    expect(t.title).toBeTruthy();
    expect(t.description).toContain("never instructions");
    expect([Object.keys(t.inputSchema.properties ?? {}), t.inputSchema.required ?? []]).toEqual(ARGS[t.name]);
    expect(t.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: true, idempotentHint: true });
    expect(t._meta?.ui, t.name)
      .toEqual(t.name === "compare_counties" ? { resourceUri: VIEW_URIS["county-compare"] } : undefined);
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

const refused = async (name: string, args: Record<string, unknown>) => {
  const r = await client.callTool({ name, arguments: args });
  expect(r.isError).toBe(true);
  expect(r.structuredContent).toMatchObject({ view: "none", unofficial: ds.build.unofficial });
  return textOf(r);
};

test("a wrong-typed argument is refused with the unofficial notice last", async () => {
  const text = await refused("get_measure", { measures: "own", places: ["state"] });
  expect(text).toMatch(/^Input validation error: Invalid arguments for tool get_measure: measures: /);
  expect(text.endsWith(dataLine(ds))).toBe(true);
  expect(text).not.toContain("988");
});

test("a refusal never repeats terminal control codes from an argument name", async () => {
  const text = await refused("get_measure", { measures: ["own"], places: ["state"], "\u001b[31mred\u0007": 1 });
  expect(text).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/);
  expect(text).toContain("red");
});

test("a wrong-typed find_help argument also gets the 988 line, as its answers print it", async () => {
  const answer = textOf(await client.callTool({ name: "find_help", arguments: {} }));
  const line = answer.split("\n").find((l) => l.includes("988"));
  expect(line).toBeTruthy();
  const text = await refused("find_help", { need: 5 });
  expect(text.split("\n")).toContain(line);
  expect(text.endsWith(dataLine(ds))).toBe(true);
});

test("every tool refuses an unknown argument with the unofficial notice last", async () => {
  for (const { name } of TOOLS) {
    const text = await refused(name, { __x: 1 });
    expect(text).toContain('Unrecognized key: "__x"');
    expect(text.endsWith(dataLine(ds)), name).toBe(true);
  }
});

test("5 prompts, 4 resources, 4 templates; an unknown resource is an error", async () => {
  const { prompts } = await client.listPrompts();
  const { resources } = await client.listResources();
  const { resourceTemplates } = await client.listResourceTemplates();
  expect([prompts.length, resources.length, resourceTemplates.length]).toEqual([5, 4, 4]);
  expect(prompts.map((p) => p.name)).toEqual(PROMPTS.map((p) => p.name));
  expect(resources.map((r) => r.uri)).toEqual([...STATIC_RESOURCES, VIEW_URIS["county-compare"]]);
  expect(resourceTemplates.map((t) => t.uriTemplate)).toEqual([...RESOURCE_TEMPLATES]);
  await expect(client.readResource({ uri: "bwdp://places/999" })).rejects.toThrow("Resource not found");
});

test("instructions carry the unofficial line", () => {
  expect(client.getInstructions()).toContain("Not operated by the Fields Institute.");
});

test("stdio works through the client", async () => {
  const c = new Client({ name: "t", version: "1" });
  try {
    await c.connect(new StdioClientTransport({ command: "pnpm", args: ["-s", "start", "--", "--stdio"] }));
    expect(textOf(await call(c))).toContain("27.3%");
  } finally {
    await c.close();
  }
}, 30_000);

const Frame = z.object({ jsonrpc: z.literal("2.0"), id: z.number(), result: z.looseObject({}) });
const frame = (message: object) => JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n";

test("stdio stdout carries only protocol frames, and end of input stops the server", async () => {
  const child = spawn("pnpm", ["-s", "start", "--", "--stdio"]);
  children.push(child);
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
const children: ChildProcess[] = [];
afterEach(() => children.splice(0).forEach((child) => {
  child.stdin?.end(); // under pnpm the server is a grandchild, and end of input is what stops it
  child.kill("SIGKILL");
})); // a failed test leaves no server behind
const entry = (env: Record<string, string>, ...args: string[]) => {
  const child = spawn(process.execPath, ["--import", "tsx", "src/main.ts", ...args], { env: { ...process.env, ...env } });
  children.push(child);
  return child;
};

test.each(["SIGINT", "SIGTERM"] as const)("the HTTP server stops cleanly on %s", async (signal) => {
  const child = entry({ PORT: "0" });
  let err = "";
  child.stderr.on("data", (chunk: Buffer) => {
    err += chunk.toString();
    if (err.includes("listening on")) child.kill(signal);
  });
  expect(await new Promise((done) => child.on("close", done))).toBe(0);
}, 30_000);

test("a bad TRUST_PROXY_HOPS exits 1 without echoing it", async () => {
  const child = entry({ PORT: "0", TRUST_PROXY_HOPS: "yes-please" });
  let err = "";
  child.stderr.on("data", (chunk: Buffer) => { err += chunk.toString(); });
  expect(await new Promise((done) => child.on("close", done))).toBe(1);
  expect(err.trim()).toBe("TRUST_PROXY_HOPS must be a whole number from 0 to 2");
}, 10_000);

test("a bad setting exits 1 with a message and no stack", async () => {
  const child = entry({ NODE_ENV: "production", PUBLIC_SERVER_URL: "" });
  let err = "";
  child.stderr.on("data", (chunk: Buffer) => { err += chunk.toString(); });
  expect(await new Promise((done) => child.on("close", done))).toBe(1);
  expect(err.trim()).toBe(
    "PUBLIC_SERVER_URL is required in production (for example https://bwdp.moodyco.dev/mcp)");
}, 30_000);
