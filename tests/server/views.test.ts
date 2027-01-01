import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { expect, test } from "vitest";
import { createServer } from "../../src/server/createServer.js";
import { TOOLS } from "../../src/server/tools/index.js";
import { loadViews, uiDomain, VIEW_URIS } from "../../src/server/views.js";
import { ds } from "../helpers/ds.js";
import { STUB_VIEWS } from "../helpers/views.js";

const PUBLIC_URL = "https://bwdp.moodyco.dev/mcp";
/** `printf '%s' https://bwdp.moodyco.dev/mcp | shasum -a 256 | cut -c1-32` */
const DOMAIN = "7416507c63304cbe0fd2c451a0242124.claudemcpcontent.com";
const URI = "ui://bwdp/county-compare-v1.html";

async function connect(publicServerUrl: string | null = null): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "t", version: "1" });
  await createServer(ds, { views: STUB_VIEWS, publicServerUrl }).connect(a);
  await client.connect(b);
  return client;
}

test("Claude's view domain comes from the public URL, and there is none without one", () => {
  expect(uiDomain(PUBLIC_URL)).toBe(DOMAIN);
  expect(uiDomain(null)).toBeUndefined();
});

test.each([
  [PUBLIC_URL, { prefersBorder: true, csp: {}, domain: DOMAIN }],
  [null, { prefersBorder: true, csp: {} }],
])("reading the panel with public URL %s", async (url, ui) => {
  const client = await connect(url);
  const { contents } = await client.readResource({ uri: URI });
  expect(contents).toStrictEqual(
    [{ uri: URI, mimeType: RESOURCE_MIME_TYPE, text: STUB_VIEWS["county-compare"], _meta: { ui } }]);
  await client.close();
});

test("only compare_counties points at a panel", async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  expect(VIEW_URIS["county-compare"]).toBe(URI);
  expect(tools.filter((t) => t._meta?.ui).map((t) => [t.name, t._meta?.ui]))
    .toEqual([["compare_counties", { resourceUri: URI }]]);
  await client.close();
});

test("a missing built file stops start-up and says what to run", () => {
  expect(() => loadViews("/nowhere/views")).toThrow(/county-compare\.html.*pnpm build:views/);
});

/** The in-memory transport skips the JSON a real one writes, which drops fields set to undefined. */
const asSent = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

const ARGS: Record<string, Record<string, unknown>> = {
  list_catalog: {},
  get_measure: { measures: ["own"], places: ["state"] },
  explain_change: { measure: "own", place: "state" },
  compare_counties: { measure: "childpov" },
  calculate_gap: { measure: "own" },
  get_topic_brief: { topic: "housing" },
  find_help: {},
  find_business_support: {},
  search_sources: {},
  get_source: { sourceId: ds.sources.tracked[0]!.id },
  get_data_status: {},
  search_library: {},
  search_clinical_trials: {},
  get_newest_figures: {},
};

test("every tool answers over the wire exactly as it does itself", async () => {
  expect(Object.keys(ARGS).sort()).toEqual(TOOLS.map((t) => t.name).sort());
  const client = await connect(PUBLIC_URL);
  for (const tool of TOOLS) {
    const args = ARGS[tool.name]!;
    const own = await tool.run(ds, tool.inputSchema.parse(args));
    expect(own.isError, tool.name).toBeFalsy();
    const wire = await client.callTool({ name: tool.name, arguments: args });
    expect(wire.content, tool.name).toStrictEqual([{ type: "text", text: own.text }]);
    expect(asSent(wire.structuredContent), tool.name).toStrictEqual(asSent(own.envelope));
  }
  await client.close();
});
