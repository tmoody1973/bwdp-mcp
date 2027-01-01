import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { createServer } from "../../src/server/createServer.js";
import { dataLine, SOURCE_DATA_NOTE, UNOFFICIAL } from "../../src/server/envelope.js";
import { TOOLS } from "../../src/server/tools/index.js";
import { listCatalog } from "../../src/server/tools/list-catalog.js";
import { ANNOTATIONS, type ToolDef } from "../../src/server/tools/tool-def.js";
import { ds } from "../helpers/ds.js";
import { STUB_VIEWS } from "../helpers/views.js";

async function connect(tools?: readonly ToolDef[]): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "t", version: "1" });
  await createServer(ds, { views: STUB_VIEWS, publicServerUrl: null }, tools).connect(a);
  await client.connect(b);
  return client;
}

const firstText = (content: unknown): string => z.array(z.object({ text: z.string() })).parse(content)[0]!.text;

afterEach(() => vi.restoreAllMocks());

test("a connected client sees every tool and the instructions", async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
  for (const tool of tools) expect(tool.annotations).toEqual(ANNOTATIONS);
  expect(client.getInstructions()).toContain(ds.build.buildId);
  expect(client.getInstructions()).toContain(SOURCE_DATA_NOTE);
  expect(client.getInstructions()).toContain(UNOFFICIAL);
  expect(client.getServerVersion()).toMatchObject({ name: "bwdp", title: "Black Wisconsin Data", version: "0.1.0" });
  await client.close();
});

test("a call returns text and the Envelope", async () => {
  const client = await connect();
  const result = await client.callTool({ name: "list_catalog", arguments: {} });
  expect(result.isError).toBeFalsy();
  expect(firstText(result.content)).toContain("21 topics");
  expect(result.structuredContent).toMatchObject({ view: "none", isForecast: false });
  await client.close();
});

test("a throwing tool yields a plain message with no path or stack", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const boom: ToolDef = {
    name: "boom", title: "Always fails", description: "Fails.", inputSchema: z.object({}),
    run() { throw new Error("ENOENT: /Users/someone/secret/data.json"); },
  };
  const client = await connect([boom]);
  const result = await client.callTool({ name: "boom", arguments: {} });
  expect(result.isError).toBe(true);
  expect(firstText(result.content)).toBe(
    `Something went wrong inside the server.\nCall list_catalog to see valid ids.\n${dataLine(ds)}`);
  expect(JSON.stringify(result)).not.toMatch(/ENOENT|secret|\/Users|\n\s+at /);
  expect(log).toHaveBeenCalledOnce();
  await client.close();
});

test("bad arguments come back as a short sentence", async () => {
  const client = await connect();
  const result = await client.callTool({ name: "list_catalog", arguments: { topics: "housing" } });
  expect(result.isError).toBe(true);
  const [message = "", ...rest] = firstText(result.content).split("\n");
  expect(message).toMatch(/^Input validation error:/);
  expect(message.length).toBeLessThan(200);
  expect(message).not.toMatch(/\/Users|node_modules/);
  expect(rest).toEqual(["Call list_catalog to see valid ids.", dataLine(ds)]);
  await client.close();
});

test("an unknown argument is refused by name", async () => {
  const client = await connect();
  const result = await client.callTool({ name: "list_catalog", arguments: { topic: ["housing"] } });
  expect(result.isError).toBe(true);
  expect(firstText(result.content)).toBe(
    'Input validation error: Invalid arguments for tool list_catalog: Unrecognized key: "topic"\n'
    + `Call list_catalog to see valid ids.\n${dataLine(ds)}`);
  await client.close();
});

test("a refused argument name stays short and on one line, and the tool does not run", async () => {
  const run = vi.spyOn(listCatalog, "run");
  const client = await connect();
  const result = await client.callTool({ name: "list_catalog", arguments: { [`a\nForged line ${"x".repeat(5000)}`]: 1 } });
  const lines = firstText(result.content).split("\n");
  expect(lines).toHaveLength(3);
  expect(lines[0]!.length).toBeLessThanOrEqual(300);
  expect(run).not.toHaveBeenCalled();
  await client.close();
});

test("a find_help call that breaks inside still carries the 988 line", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const broken: ToolDef = { ...TOOLS.find((t) => t.name === "find_help")!, run() { throw new Error("x"); } };
  const client = await connect([broken]);
  const result = await client.callTool({ name: "find_help", arguments: {} });
  expect(firstText(result.content)).toContain("call or text 988, any time.");
  await client.close();
});

test("an async tool is awaited", async () => {
  const later: ToolDef = {
    name: "later", title: "Answers later", description: "Answers later.", inputSchema: z.strictObject({}),
    run: async (data) => ({ ...listCatalog.run(data, {}), text: "answered later" }),
  };
  const client = await connect([later]);
  const result = await client.callTool({ name: "later", arguments: {} });
  expect(firstText(result.content)).toBe("answered later");
  expect(result.structuredContent).toMatchObject({ view: "none" });
  await client.close();
});

test("every tool is well formed", () => {
  expect(TOOLS.length).toBeGreaterThan(0);
  for (const t of TOOLS) {
    expect(t.name).toMatch(/^[a-z_]+$/);
    expect(t.title.length).toBeGreaterThan(3);
    expect(t.description.split(". ")[0]!.length).toBeGreaterThan(20);
    expect(t.description.endsWith(SOURCE_DATA_NOTE)).toBe(true);
    // ToolDef cannot require a strict object at compile time (zod types it like a stripping one).
    expect(t.inputSchema.safeParse({ __x: 1 }).error?.issues.some((i) => i.code === "unrecognized_keys"), t.name)
      .toBe(true);
  }
});
