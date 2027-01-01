/** What answers say about the Census check, from a fixture checks file, never the real data/checks.json. */
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createAcsConnector } from "../../scripts/ingest/acs.js";
import { compare } from "../../scripts/ingest/compare.js";
import { ALL_GROUPS } from "../../src/core/measures.js";
import { allMeasures } from "../../src/data/catalog.js";
import type { Finding } from "../../src/data/checks-schema.js";
import { loadDataset, type Dataset } from "../../src/data/load.js";
import { readResource } from "../../src/server/resources.js";
import { calculateGap } from "../../src/server/tools/calculate-gap.js";
import { compareCounties } from "../../src/server/tools/compare-counties.js";
import { explainChange } from "../../src/server/tools/explain-change.js";
import { getMeasure } from "../../src/server/tools/get-measure.js";
import { getTopicBrief } from "../../src/server/tools/get-topic-brief.js";
import { TOOLS } from "../../src/server/tools/index.js";
import { acsFixture, fixtureFetcher } from "../helpers/acs.js";
import { ds } from "../helpers/ds.js";

const CHECKED_AT = "2027-01-05T06:00:00.000Z";
const LINE = "Checked against the Census Bureau's own data on 2027-01-05: ";
const dirs: string[] = [];

/** A data folder holding the real figures and whatever checks file the test wants. */
function folder(checks?: string): string {
  const dir = mkdtempSync(join(tmpdir(), "bwdp-checks-"));
  dirs.push(dir);
  for (const file of ["bwdp.json", "sources.json", "build.json"]) copyFileSync(join("data", file), join(dir, file));
  if (checks !== undefined) writeFileSync(join(dir, "checks.json"), checks);
  return dir;
}
const withChecks = (findings: readonly Finding[]): Dataset =>
  loadDataset(folder(JSON.stringify({ checkedAt: CHECKED_AT, source: "acs-core", findings })));

let full: Finding[] = [];
let checked: Dataset;

beforeAll(async () => {
  expect(acsFixture("B25003B-2024-state.json")).toContain("B25003B");
  const connector = createAcsConnector({ fetcher: fixtureFetcher(), dataset: () => ds });
  const artifacts = await connector.fetch({ apiKey: "not-a-key", now: new Date(CHECKED_AT) });
  const records = (await Promise.all(artifacts.map((a) => connector.parse(a)))).flat();
  full = compare(ds, records);
  checked = withChecks(full);
});
afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const find = (placeId: string, measureId: string, group: "b" | "pb"): Finding =>
  full.find((f) => f.placeId === placeId && f.measureId === measureId && f.group === group)!;
const ownB = () => find("state", "own", "b");
const ownPb = () => find("state", "own", "pb");

const own = (data: Dataset, groups: Array<"black" | "prior" | "white"> = ["black", "prior"]) =>
  getMeasure.run(data, { measures: ["own"], places: ["state"], groups });
const checkedLine = (text: string): string | undefined => text.split("\n").find((line) => line.startsWith("Checked "));

/** A figure whose Census result differs, with a number no answer may print. */
const differs = (f: Finding): Finding =>
  ({ ...f, outcome: "value-differs", census: { v: 0.123456, m: f.site!.m } });

describe("loading", () => {
  test("no checks file means no checks", () => {
    expect(loadDataset(folder()).checks.size).toBe(0);
  });

  test.each([["not JSON", "{"], ["the wrong shape", '{"findings":[]}']])("a checks file that is %s stops start-up", (_, body) => {
    expect(() => loadDataset(folder(body))).toThrow(/checks\.json/);
  });

  test.each([
    ["value", (f: Finding): Finding => ({ ...f, site: { ...f.site!, v: f.site!.v + 0.001 } })],
    ["margin", (f: Finding): Finding => ({ ...f, site: { ...f.site!, m: f.site!.m! + 0.001 } })],
    ["period", (f: Finding): Finding => ({ ...f, period: "2014-2018" })],
  ])("a finding whose stored %s is no longer current is dropped", (_, stale) => {
    const o = own(withChecks([stale(ownB())]), ["black"]);
    expect(o.envelope.values[0]).not.toHaveProperty("check");
    expect(checkedLine(o.text)).toBeUndefined();
  });

  test("a withheld figure carries no check and no number", () => {
    const [place, measureId] = ds.bwdp.places.flatMap((p) => ds.bwdp.measures
      .filter((m) => m.sourceId === "acs-core" && p.m[m.id]?.b?.q === "low").map((m) => [p, m.id] as const))[0]!;
    const stored = place.m[measureId]!.b!;
    const real = find(place.id, measureId, "b");
    expect(real.outcome).toBe("site-withholds");
    // Even a finding that claims to have compared the placeholder is dropped.
    const claimed: Finding = { ...real, outcome: "value-differs", site: { v: stored.v!, m: stored.m }, census: { v: 0.5, m: 0.1 } };
    for (const finding of [real, claimed]) {
      const o = getMeasure.run(withChecks([finding]), { measures: [measureId], places: [place.id], groups: ["black"] });
      expect(o.envelope.values[0]!.value).toBeNull();
      expect(o.envelope.values[0]).not.toHaveProperty("check");
      expect(checkedLine(o.text)).toBeUndefined();
    }
  });
});

describe("answers", () => {
  test("a match is said once, under the sources, and marked on the value", () => {
    const o = own(withChecks([ownB()]));
    const lines = o.text.split("\n");
    const at = lines.findIndex((line) => line.startsWith(LINE));
    expect(lines[at]).toBe(`${LINE}the Census survey figure for Black residents here matches.`);
    expect(lines[at - 1]).toMatch(/^\[2\] Source: |^\[1\] Source: /);
    expect(o.text).toContain("copied from the site on");
    const [black, prior] = ["black", "prior"].map((g) => o.envelope.values.find((v) => v.group === g)!);
    expect(black!.check).toEqual({ outcome: "match", checkedAt: CHECKED_AT });
    expect(prior).not.toHaveProperty("check");
  });

  test("several matches are counted, and other groups are never checked", () => {
    const o = own(checked, ["black", "prior", "white"]);
    expect(checkedLine(o.text)).toBe(`${LINE}the 2 Census survey figures for Black residents here match.`);
    expect(o.envelope.values.find((v) => v.group === "white")).not.toHaveProperty("check");
  });

  const OWN = "For Homeownership rate in Wisconsin (2020-2024), ";
  const censusOwn = (v: number, m: number | null, outcome: "value-differs" | "margin-differs"): Dataset =>
    withChecks([{ ...ownB(), outcome, census: { v, m } }, ownPb()]);
  const summary = `${LINE}1 of the 2 Census survey figures for Black residents here match. `;

  test("a value difference gives both figures and the site's one is served", () => {
    const o = own(censusOwn(0.279, ownB().site!.m, "value-differs"));
    expect(checkedLine(o.text)).toBe(`${summary}${OWN}the site shows 27.3% and the Census Bureau's data gives 27.9%; `
      + "the figure above is the site's.");
    const black = o.envelope.values.find((v) => v.group === "black")!;
    expect(black.value).toBe(ownB().site!.v);
    expect(black.check).toEqual(
      { outcome: "value-differs", checkedAt: CHECKED_AT, census: { value: 0.279, margin: ownB().site!.m } });
  });

  test("a margin difference gives both margins", () => {
    const o = own(censusOwn(ownB().site!.v, 0.012, "margin-differs"));
    expect(checkedLine(o.text)).toBe(`${summary}${OWN}the site's margin of error is 0.9% and the Census Bureau's `
      + "data gives 1.2%; the figures above are the site's.");
  });

  test("a margin the Census does not give is said plainly", () => {
    const o = own(censusOwn(ownB().site!.v, null, "margin-differs"));
    expect(checkedLine(o.text)).toContain("and the Census Bureau's data gives none; the figures above");
  });

  test("a difference too small to show at the printed precision says so", () => {
    const o = own(censusOwn(ownB().site!.v + 0.0001, ownB().site!.m, "value-differs"));
    expect(checkedLine(o.text)).toContain("gives 27.3% (they differ only past the digits shown); the figure above");
  });

  test("one differing figure alone keeps the singular", () => {
    const o = own(censusOwn(0.279, ownB().site!.m, "value-differs"), ["black"]);
    expect(checkedLine(o.text)).toMatch(/: 0 of 1 Census survey figure for Black residents here matches\. For /);
  });

  test("dollars are written to the dollar", () => {
    const income = find("state", "income", "b");
    const data = withChecks([{ ...income, outcome: "value-differs", census: { v: 12345, m: income.site!.m } }]);
    const o = getMeasure.run(data, { measures: ["income"], places: ["state"], groups: ["black"] });
    expect(checkedLine(o.text)).toContain(
      `the site shows ${o.envelope.values[0]!.display} and the Census Bureau's data gives $12,345;`);
  });

  test("a match carries no Census figure", () => {
    expect(own(checked, ["black"]).envelope.values[0]!.check).toEqual({ outcome: "match", checkedAt: CHECKED_AT });
  });

  test("past fifteen differences the rest are counted, not listed", () => {
    const data = withChecks(full.map((f) => (f.census ? differs(f) : f)));
    const o = getMeasure.run(data, { measures: ["own"], places: ["all_counties"], groups: ["black"] });
    const line = checkedLine(o.text)!;
    const total = o.envelope.values.filter((v) => v.check).length;
    expect(total).toBeGreaterThan(15);
    expect(line.match(/the figure above is the site's/g)).toHaveLength(15);
    expect(line.endsWith(` ${total - 15} more differ in the same way or in their margin of error; `
      + "structuredContent.values marks each one.")).toBe(true);
  });

  test("a figure the Census publishes none for is marked but not counted as compared", () => {
    const o = own(withChecks([{ ...ownB(), outcome: "census-has-none", census: null }]));
    expect(o.envelope.values.find((v) => v.group === "black")!.check?.outcome).toBe("census-has-none");
    expect(checkedLine(o.text)).toBeUndefined();
  });

  test("every tool that lists figures says it", () => {
    const answers = [
      explainChange.run(checked, { measure: "own", place: "state" }),
      compareCounties.run(checked, { measure: "own" }),
      calculateGap.run(checked, { measure: "own" }),
      getTopicBrief.run(checked, { topic: "housing" }),
    ];
    for (const o of answers) expect(checkedLine(o.text)).toMatch(/^Checked .* Census survey figures for Black residents here match\.$/);
    expect(checkedLine(readResource(checked, "bwdp://places/state")![1]!.text)).toBeDefined();
  });
});

test("with an empty findings list every tool answers exactly as it does with no checks", async () => {
  const empty = withChecks([]);
  const inputs: Record<string, unknown[]> = {
    get_measure: [{ measures: ["own", "income"], places: ["state", "079"] }],
    explain_change: [{ measure: "own", place: "state" }],
    compare_counties: [{ measure: "own", limit: 72 }],
    calculate_gap: [{ measure: "own" }, { measure: "poverty", place: "079" }],
    get_newest_figures: [{}],
    get_topic_brief: [{ topic: "housing" }, { topic: "housing", place: "079" }],
    list_catalog: [{}], find_help: [{ need: "buy a home" }], find_business_support: [{}], search_sources: [{}],
    get_source: [{ sourceId: "acs-core" }], get_data_status: [{}], search_library: [{}],
  };
  const none = { ...ds, checks: new Map() };
  for (const tool of TOOLS.filter((t) => t.name !== "search_clinical_trials")) { // that one calls out
    for (const input of inputs[tool.name]!) {
      const parsed = tool.inputSchema.parse(input);
      const [a, b] = await Promise.all([tool.run(none, parsed), tool.run(empty, parsed)]);
      expect(JSON.stringify(b), tool.name).toBe(JSON.stringify(a));
      expect(JSON.stringify(b)).not.toMatch(/Checked against|"check"/);
    }
  }
});

/** The longest text among the answers that can carry the line. */
function longest(data: Dataset): number {
  const places = data.bwdp.places.map((p) => p.id);
  const measures = allMeasures(data).map((m) => m.id);
  return Math.max(...[
    ...measures.map((id) => getMeasure.run(data, { measures: [id], places: ["all_counties"], groups: [...ALL_GROUPS] })),
    ...measures.map((id) => compareCounties.run(data, { measure: id, limit: 72, minBlack: 0 })),
    ...data.bwdp.topics.flatMap((t) => places.map((place) => getTopicBrief.run(data, { topic: t.id, place }))),
  ].map((o) => o.text.length), ...places.map((id) => readResource(data, `bwdp://places/${id}`)![1]!.text.length));
}

test("answers stay under 40,000 characters with every comparable figure checked", () => {
  expect(full.filter((f) => f.outcome === "match").length).toBeGreaterThan(0);
  expect(longest(checked)).toBeLessThan(40_000);
}, 60_000);

test("answers stay under 40,000 characters even if every compared figure differs", () => {
  expect(longest(withChecks(full.map((f) => (f.census ? differs(f) : f))))).toBeLessThan(40_000);
}, 60_000);
