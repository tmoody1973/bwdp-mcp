import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { run } from "../../scripts/check-sources.js";
import { createAcsConnector } from "../../scripts/ingest/acs.js";
import { compare, report } from "../../scripts/ingest/compare.js";
import type { NormalizedRecord, Value } from "../../scripts/ingest/types.js";
import { ChecksFile, Finding } from "../../src/data/checks-schema.js";
import { acsFixture, fixtureFetcher } from "../helpers/acs.js";
import { ds } from "../helpers/ds.js";

const record = (placeId: string, measureId: string, value?: Value, group: "b" | "pb" = "b"): NormalizedRecord => ({
  placeId, measureId, values: value ? { [group]: value } : {},
  period: group === "b" ? "2020-2024" : "2015-2019", year: group === "b" ? "2024" : "2019",
  source: { id: "acs-core", url: "https://api.census.gov/data/2024/acs/acs5" },
});

const findingFor = (records: NormalizedRecord[], placeId: string, measureId: string, group: "b" | "pb" = "b") =>
  compare(ds, records).find((f) => f.placeId === placeId && f.measureId === measureId && f.group === group)!;

const stateOwn = ds.placeById.get("state")!.m.own!.b!; // 0.2727, margin 0.0091
const low = ds.bwdp.places.find((p) => p.m.poverty!.b?.q === "low")!;
const absent = ds.bwdp.places.find((p) => p.m.own!.pb === null)!;

describe("compare", () => {
  test("covers every place, nine measures and both groups, in a stable order", () => {
    const findings = compare(ds, []);
    expect(findings).toHaveLength(73 * 9 * 2);
    expect(findings.slice(0, 3).map((f) => `${f.placeId} ${f.measureId} ${f.group} ${f.period}`)).toEqual([
      "state own b 2020-2024", "state own pb 2015-2019", "state poverty b 2020-2024",
    ]);
    expect(compare(ds, [])).toEqual(findings);
  });

  test("match", () => {
    expect(findingFor([record("state", "own", { v: 0.2727, m: 0.0091, n: 134171 })], "state", "own")).toEqual({
      placeId: "state", measureId: "own", group: "b", period: "2020-2024", outcome: "match",
      site: { v: stateOwn.v, m: stateOwn.m }, census: { v: 0.2727, m: 0.0091 },
    });
  });

  test("value-differs, even when the margin differs too", () => {
    const finding = findingFor([record("state", "own", { v: 0.2728, m: 0.02 })], "state", "own");
    expect(finding).toMatchObject({ outcome: "value-differs", census: { v: 0.2728, m: 0.02 } });
  });

  test("margin-differs when only the margin differs", () => {
    expect(findingFor([record("state", "own", { v: 0.2727, m: null })], "state", "own").outcome).toBe("margin-differs");
  });

  test("census-has-none keeps the site's figure", () => {
    for (const records of [[], [record("state", "own")]]) {
      expect(findingFor(records, "state", "own")).toMatchObject({ outcome: "census-has-none", census: null, site: { v: 0.2727 } });
    }
  });

  test("site-withholds writes neither figure, whether the site has a low placeholder or nothing", () => {
    expect(findingFor([record(low.id, "poverty", { v: 0.7777, m: 0.1 })], low.id, "poverty"))
      .toMatchObject({ outcome: "site-withholds", site: null, census: null });
    expect(findingFor([record(absent.id, "own", { v: 0.7777, m: 0.1 }, "pb")], absent.id, "own", "pb"))
      .toMatchObject({ outcome: "site-withholds", site: null, census: null });
  });

  test("the earlier income is not-checked", () => {
    expect(findingFor([record("state", "income", { v: 31351, m: 500 }, "pb")], "state", "income", "pb"))
      .toMatchObject({ outcome: "not-checked", site: null, census: null });
  });

  test("values are compared at the precision the site stores", async () => {
    const body = JSON.stringify([
      ["NAME", "B25003B_001E", "B25003B_001M", "B25003B_002E", "B25003B_002M", "state"],
      ["Wisconsin", "1000000", "1696", "272662", "1302", "55"],
    ]);
    const parsed = await createAcsConnector().parse({
      url: "https://api.census.gov/data/2024/acs/acs5", body, fetchedAt: "2026-12-31T00:00:00.000Z",
    });
    expect(findingFor(parsed, "state", "own")).toMatchObject({ outcome: "margin-differs", census: { v: 0.2727 } });
  });
});

test("the schema refuses a figure on a row the site withholds", () => {
  const row = { placeId: "001", measureId: "own", group: "b", period: "2020-2024", outcome: "site-withholds" };
  expect(Finding.safeParse({ ...row, site: null, census: null }).success).toBe(true);
  expect(Finding.safeParse({ ...row, site: null, census: { v: 0.5, m: 0.1 } }).success).toBe(false);
});

describe("report", () => {
  const records = [
    record("state", "own", { v: 0.4, m: 0.0091 }),
    record("079", "income", { v: 40643, m: 1405 }),
    record(low.id, "poverty", { v: 0.7777, m: 0.1 }),
  ];
  const text = report(ds, compare(ds, records).filter((f) =>
    records.some((r) => r.placeId === f.placeId && r.measureId === f.measureId) && f.group === "b"));

  test("counts by outcome come before the differences", () => {
    expect(text).toContain("value-differs: 2");
    expect(text).toContain("site-withholds: 1");
    expect(text.indexOf("value-differs: 2")).toBeLessThan(text.indexOf("Wisconsin"));
  });

  test("a difference names the place, measure, period, both figures and the table", () => {
    expect(text).toContain(
      "Wisconsin, Homeownership rate, 2020-2024: the site has 27.27% (margin 0.91 points); " +
      "the Census has 40.00% (margin 0.91 points), large difference. " +
      "https://data.census.gov/table/ACSDT5Y2024.B25003B?g=040XX00US55");
    expect(text).toContain("the site has $40,642 (margin $1,405); the Census has $40,643 (margin $1,405). https://");
    expect(text).toContain("?g=050XX00US55079");
  });

  test("a withheld row is only counted: no place, no number", () => {
    expect(text).not.toContain(low.name);
    expect(text).not.toContain("77.77");
  });
});

describe("the whole job", () => {
  const KEY = "FAKEKEY123";
  const now = new Date("2026-12-31T12:00:00Z");
  let outDir: string;
  let printed: string[];
  beforeEach(() => {
    outDir = mkdtempSync(join(tmpdir(), "check-sources-"));
    printed = [];
    vi.spyOn(console, "log").mockImplementation((...args) => void printed.push(args.join(" ")));
    vi.spyOn(console, "error").mockImplementation((...args) => void printed.push(args.join(" ")));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(outDir, { recursive: true, force: true });
  });

  const files = () => readdirSync(outDir, { recursive: true, encoding: "utf8" }).sort();

  test("writes the findings and the report, prints counts, and never the key", async () => {
    await run({ apiKey: KEY, fetcher: fixtureFetcher(), now, outDir });
    expect(files()).toEqual(["candidate", "candidate/acs-core-report.md", "checks.json"]);
    const written = readFileSync(join(outDir, "checks.json"), "utf8");
    const checks = ChecksFile.parse(JSON.parse(written));
    expect(checks).toMatchObject({ checkedAt: now.toISOString(), source: "acs-core" });
    expect(checks.findings).toHaveLength(73 * 9 * 2);
    expect(checks.findings.filter((f) => f.placeId === "state" && f.outcome === "match")).toHaveLength(17);
    const everything = written + readFileSync(join(outDir, "candidate/acs-core-report.md"), "utf8") + printed.join("\n");
    expect(everything).not.toMatch(/FAKEKEY123|key=/);
    expect(printed.join("\n")).toContain("match:");
    expect(printed.join("\n")).not.toContain("%");
  });

  const answering = (change: (body: string) => [string, number]): typeof fetch => (async (input: string | URL) => {
    const real = await (await fixtureFetcher()(input)).text();
    const [body, status] = change(real);
    return new Response(body, { status });
  }) as typeof fetch;

  test.each([
    ["the Census cannot be reached", (async () => { throw new Error(`failed: key=${KEY}`); }) as typeof fetch, "could not reach"],
    ["the Census refuses", answering(() => [acsFixture("error-unknown-variable.txt"), 400]), "answered 400"],
    ["validation fails", answering((body) => [body.replaceAll('"55"', '"27"'), 200]), "unknown place"],
    ["rows are missing", answering((body) => [JSON.stringify((JSON.parse(body) as unknown[]).slice(0, 2)), 200]), "incomplete"],
  ])("when %s it fails and writes nothing", async (_what, fetcher, message) => {
    const error = await run({ apiKey: KEY, fetcher, now, outDir, retryPauseMs: 0 }).catch((e: Error) => e.message);
    expect(error).toContain(message);
    expect(error).not.toContain(KEY);
    expect(files()).toEqual([]);
  });
});
