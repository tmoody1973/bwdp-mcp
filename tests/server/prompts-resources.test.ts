import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { expect, test } from "vitest";
import { z } from "zod";
import { num } from "../../src/core/format.js";
import { allMeasures } from "../../src/data/catalog.js";
import { createServer } from "../../src/server/createServer.js";
import { CARE_CAVEAT, dataLine, SOURCE_DATA_NOTE, UNOFFICIAL } from "../../src/server/envelope.js";
import { PROMPTS } from "../../src/server/prompts.js";
import { readResource, RESOURCE_TEMPLATES, STATIC_RESOURCES } from "../../src/server/resources.js";
import { TOOLS } from "../../src/server/tools/index.js";
import { ds } from "../helpers/ds.js";

const ARGS = { topic: "housing", place: "state", measure: "own", need: "loans", counties: "Dane, Brown" };

async function connect(): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "t", version: "1" });
  await createServer(ds).connect(a);
  await client.connect(b);
  return client;
}

const json = (uri: string) => JSON.parse(readResource(ds, uri)![0]!.text);
const markdown = (uri: string): string => readResource(ds, uri)![1]!.text;

/** One concrete uri for each thing the data holds behind each template and static resource. */
const everyUri = (): string[] => [
  ...STATIC_RESOURCES,
  ...ds.bwdp.topics.map((t) => `bwdp://topics/${t.id}`),
  ...ds.bwdp.places.map((p) => `bwdp://places/${p.id}`),
  ...allMeasures(ds).map((m) => `bwdp://measures/${m.id}`),
  ...[...ds.sources.tracked, ...ds.sources.library].map((s) => `bwdp://sources/${s.id}`),
];

test("five prompts, each forbids estimating and forecasting", () => {
  expect(PROMPTS.map((p) => p.name)).toEqual(["brief", "explain", "next-steps", "compare", "sources-for"]);
  for (const p of PROMPTS) expect(p.build(ARGS)).toMatch(/Do not forecast\.$/);
});

test("every prompt carries the honesty rules", () => {
  for (const p of PROMPTS) {
    const text = p.build(ARGS);
    for (const rule of [
      "Numbers come only from the tools, never from your own knowledge.",
      "its source, data period and the date it was copied",
      '"use with caution"', '"Not published for this place"', "Do not estimate, project or forecast.",
      CARE_CAVEAT, UNOFFICIAL, SOURCE_DATA_NOTE,
    ]) expect(text, p.name).toContain(rule);
  }
});

test("prompts name only registered tools", () => {
  const registered = new Set(TOOLS.map((t) => t.name));
  const named = PROMPTS.flatMap((p) => p.build(ARGS).match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []);
  expect(named.length).toBeGreaterThan(0);
  expect(named.filter((name) => !registered.has(name))).toEqual([]);
});

test("3 static resources and 4 templates", () => {
  expect([STATIC_RESOURCES.length, RESOURCE_TEMPLATES.length]).toEqual([3, 4]);
});

test("a published measure id works in a resource uri", () => {
  expect(markdown("bwdp://measures/p:third-graders-who-read-at-grade-level")).toContain("Third graders");
  expect(markdown("bwdp://measures/p%3Athird-graders-who-read-at-grade-level")).toContain("Third graders");
});

test("catalog resource has JSON and Markdown and lists exactly the data", () => {
  const r = readResource(ds, "bwdp://catalog")!;
  expect(r.map((c) => c.mimeType)).toEqual(["application/json", "text/markdown"]);
  const envelope = json("bwdp://catalog");
  expect(envelope.isForecast).toBe(false);
  const column = (title: string) => envelope.tables.find((t: { title: string }) => t.title === title).rows
    .map((row: string[]) => row[0]);
  expect(column("Topics")).toEqual(ds.bwdp.topics.map((t) => t.id));
  expect(column("Measures")).toEqual(allMeasures(ds).map((m) => m.id));
  expect(envelope.query.counts).toMatchObject({ topics: ds.bwdp.topics.length, places: ds.bwdp.places.length });
});

test("place resource shows the data's counts and every place measure for Black residents", () => {
  const place = ds.placeById.get("079")!;
  const text = markdown("bwdp://places/079");
  expect(text).toContain("Milwaukee County");
  expect(text).toContain(num(place.pop));
  expect(text).toContain(num(place.black));
  const { values } = json("bwdp://places/079");
  expect(values.map((v: { group: string }) => v.group)).toEqual(values.map(() => "black"));
  expect(values.map((v: { measureId: string }) => v.measureId))
    .toEqual(ds.bwdp.measures.map((m) => m.id).filter((id) => place.m[id]?.b));
});

test("measure and source resources serve the data's record", () => {
  expect(json("bwdp://measures/own").values.every((v: { placeId: string }) => v.placeId === "state")).toBe(true);
  const tracked = ds.sources.tracked[0]!;
  expect(json(`bwdp://sources/${tracked.id}`).sources[0]).toMatchObject({ id: tracked.id, name: tracked.name });
  expect(json("bwdp://sources/status").tables[0].rows).toHaveLength(ds.sources.tracked.length);
});

test("a topic resource is the statewide brief", () => {
  const { view, headline, query } = json("bwdp://topics/housing");
  expect(view).toBe("brief");
  expect(headline).toContain("Wisconsin");
  expect(query).toMatchObject({ topic: "housing" });
});

test("cite-only sources say not copied", () => {
  for (const id of ["pew-religious-landscape", "williams-institute", "us-religion-census-2020"]) {
    expect(markdown(`bwdp://sources/${id}`)).toContain("Copied on: not copied");
    expect(json(`bwdp://sources/${id}`).sources[0].copiedOn).toBe("not copied");
  }
});

test("about says unofficial and counts come from the data", () => {
  const text = markdown("bwdp://about");
  expect(text).toContain(UNOFFICIAL);
  expect(text).toContain(ds.build.buildId);
  expect(text).toContain("https://data.fieldsinstitute.org/");
  expect(json("bwdp://about").query.counts).toEqual({
    topics: ds.bwdp.topics.length, measures: allMeasures(ds).length, places: ds.bwdp.places.length,
    trackedSources: ds.sources.tracked.length, library: ds.sources.library.length,
  });
});

test("every resource ends with the data line and stays under the size budget", () => {
  for (const uri of everyUri()) {
    const [data, text] = readResource(ds, uri)!;
    expect(text!.text.endsWith(dataLine(ds)), uri).toBe(true);
    expect(text!.text.length, uri).toBeLessThan(40_000);
    expect(data!.text.length, uri).toBeLessThan(40_000);
  }
});

test("unknown ids", () => {
  for (const uri of [
    "bwdp://places/999", "bwdp://nope", "bwdp://places/milwaukee", "bwdp://measures/nope",
    "bwdp://sources/nope", "bwdp://topics/nope", "bwdp://measures/%", "bwdp://catalog/x",
  ]) expect(readResource(ds, uri), uri).toBeNull();
});

test("a client can list and read the resources", async () => {
  const client = await connect();
  const { resources } = await client.listResources();
  expect(resources.map((r) => r.uri)).toEqual(STATIC_RESOURCES);
  const { resourceTemplates } = await client.listResourceTemplates();
  expect(resourceTemplates.map((r) => r.uriTemplate)).toEqual(RESOURCE_TEMPLATES);
  const { contents } = await client.readResource({ uri: "bwdp://places/079" });
  expect(contents).toEqual(readResource(ds, "bwdp://places/079"));
  await expect(client.readResource({ uri: "bwdp://places/999" })).rejects.toMatchObject({ code: -32602 });
  await expect(client.readResource({ uri: "bwdp://nope" })).rejects.toMatchObject({ code: -32602 });
  await client.close();
});

test("a client can list and get the prompts, arguments as typed", async () => {
  const client = await connect();
  const { prompts } = await client.listPrompts();
  expect(prompts.map((p) => p.name)).toEqual(PROMPTS.map((p) => p.name));
  const args = { measure: "Home ownrship", counties: "dane co, Brwn" };
  const { messages } = await client.getPrompt({ name: "compare", arguments: args });
  const { text } = z.object({ text: z.string() }).parse(messages[0]!.content);
  expect(text).toContain("Compare dane co, Brwn on Home ownrship using bwdp tools only.");
  await expect(client.getPrompt({ name: "compare", arguments: { ...args, extra: "x" } })).rejects.toThrow();
  await expect(client.getPrompt({ name: "compare", arguments: { measure: "own" } })).rejects.toThrow();
  await client.close();
});
