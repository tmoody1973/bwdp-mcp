import { beforeAll, describe, expect, test } from "vitest";
import { createAcsConnector } from "../../scripts/ingest/acs.js";
import type { NormalizedRecord, RawArtifact } from "../../scripts/ingest/types.js";
import { acsFixture, fixtureFetcher } from "../helpers/acs.js";
import { ds } from "../helpers/ds.js";

const KEY = "FAKEKEY123";
const now = new Date("2026-12-31T12:00:00Z");
const measures = ds.bwdp.measures.filter((m) => m.kind === "acs").map((m) => m.id);
const connector = createAcsConnector({ fetcher: fixtureFetcher(), dataset: () => ds });

const urls: string[] = [];
let artifacts: RawArtifact[];
let records: NormalizedRecord[];
beforeAll(async () => {
  artifacts = await createAcsConnector({ fetcher: fixtureFetcher(urls), dataset: () => ds }).fetch({ apiKey: KEY, now });
  records = (await Promise.all(artifacts.map((a) => connector.parse(a)))).flat();
});

const find = (placeId: string, measureId: string, year: string) =>
  records.find((r) => r.placeId === placeId && r.measureId === measureId && r.year === year);

test("the connector is the registered bulk source", () => {
  expect(connector).toMatchObject({ id: "acs-summary-5yr", sourceIds: ["acs-core"], mode: "bulk", schedule: "annual" });
});

describe("fetch", () => {
  test("asks for eight tables, two years, state and counties", () => {
    expect(artifacts).toHaveLength(32);
    expect(urls[0]).toContain(`&key=${KEY}`);
  });

  test("no artifact holds a query string or the key", () => {
    for (const a of artifacts) {
      expect(a.url).toMatch(/^https:\/\/api\.census\.gov\/data\/(2019|2024)\/acs\/acs5$/);
      expect(a.fetchedAt).toBe(now.toISOString());
    }
    expect(JSON.stringify(artifacts)).not.toMatch(/key=|FAKEKEY123/);
  });

  test("a missing key is an error that names no address", async () => {
    const error = await connector.fetch({ now }).catch((e: Error) => e.message);
    expect(error).toContain("key is missing");
    expect(error).not.toMatch(/https?:|key=/);
  });

  test("a refusal from the Census is an error without the query", async () => {
    const refusing = (async () => new Response(acsFixture("error-unknown-variable.txt"), { status: 400 })) as typeof fetch;
    const error = await createAcsConnector({ fetcher: refusing, dataset: () => ds })
      .fetch({ apiKey: KEY, now }).catch((e: Error) => e.message);
    expect(error).toContain("answered 400");
    expect(error).not.toMatch(/key=|FAKEKEY123/);
  });

  test("a 503 or a timeout is asked again, and the run still finishes", async () => {
    let calls = 0;
    const real = fixtureFetcher();
    const flaky = (async (input: string | URL) => {
      calls += 1;
      if (calls === 1) return new Response("busy", { status: 503 });
      if (calls === 3) throw new DOMException("timed out", "TimeoutError");
      return real(input);
    }) as typeof fetch;
    const artifacts = await createAcsConnector({ fetcher: flaky, dataset: () => ds, retryPauseMs: 0 })
      .fetch({ apiKey: "not-a-key", now: new Date() });
    expect(artifacts).toHaveLength(32);
    expect(calls).toBe(34);
  });

  test("gives up after three tries, and a refusal is not asked again", async () => {
    let calls = 0;
    const down = (async () => { calls += 1; return new Response("busy", { status: 503 }); }) as typeof fetch;
    const failing = createAcsConnector({ fetcher: down, dataset: () => ds, retryPauseMs: 0 });
    await expect(failing.fetch({ apiKey: "not-a-key", now: new Date() })).rejects.toThrow("answered 503");
    expect(calls).toBe(3);
    calls = 0;
    const refuses = (async () => { calls += 1; return new Response("no", { status: 400 }); }) as typeof fetch;
    const refused = createAcsConnector({ fetcher: refuses, dataset: () => ds, retryPauseMs: 0 });
    await expect(refused.fetch({ apiKey: "not-a-key", now: new Date() })).rejects.toThrow("answered 400");
    expect(calls).toBe(1);
  });

  test("stops when the data set is on other periods", async () => {
    const moved = { ...ds, bwdp: { ...ds.bwdp, meta: { ...ds.bwdp.meta, period: "2021-2025" } } };
    await expect(createAcsConnector({ fetcher: fixtureFetcher(), dataset: () => moved }).fetch({ apiKey: KEY, now }))
      .rejects.toThrow("2020-2024");
  });
});

describe("parse", () => {
  test.each(measures.flatMap((id) => [[id, "b", "2024"], [id, "pb", "2019"]] as const))(
    "state %s %s equals the site's stored figure", (id, group, year) => {
      const site = ds.placeById.get("state")!.m[id]![group];
      const census = find("state", id, year)?.values[group];
      if (!site) {
        expect([id, group]).toEqual(["income", "pb"]);
        expect(census).toBeUndefined();
        return;
      }
      expect(census).toEqual({ v: site.v, m: site.m, ...(site.n === undefined ? {} : { n: site.n }) });
    });

  test("labels the period, the year and the source without a query", () => {
    expect(find("state", "own", "2024")).toMatchObject({
      period: "2020-2024",
      source: { id: "acs-core", table: "B25003B", url: "https://api.census.gov/data/2024/acs/acs5" },
    });
    expect(find("state", "own", "2019")!.period).toBe("2015-2019");
  });

  test("counties: 72 records per measure and year, three-digit ids, no state row", async () => {
    const counties = (await Promise.all(artifacts
      .filter((a) => a.body.includes('"county"]'))
      .map((a) => connector.parse(a)))).flat();
    const keys = counties.map((r) => `${r.measureId}-${r.year}`);
    expect(new Set(keys).size).toBe(17); // nine measures twice, less the prior income
    for (const key of new Set(keys)) expect(keys.filter((k) => k === key)).toHaveLength(72);
    expect(counties.every((r) => /^\d{3}$/.test(r.placeId))).toBe(true);
  });

  test("a special-code estimate gives no value", () => {
    expect(find("003", "income", "2024")!.values).toEqual({});
  });

  test("a special-code margin gives a null margin and keeps the figure", () => {
    expect(find("043", "income", "2019")).toBeUndefined();
    expect(find("055", "income", "2024")!.values.b).toEqual({ v: 2499, m: null });
  });

  test("a bottom number of zero gives no value", () => {
    expect(find("007", "own", "2024")!.values).toEqual({});
  });

  const state = (header: string[], row: (string | null)[]): RawArtifact => ({
    url: "https://api.census.gov/data/2024/acs/acs5",
    body: JSON.stringify([["NAME", ...header, "state"], ["Wisconsin", ...row, "55"]]),
    fetchedAt: now.toISOString(),
  });
  const POVERTY = ["B17001B_001E", "B17001B_001M", "B17001B_002E", "B17001B_002M"];

  test("a special-code margin on either side of a rate gives a null margin", async () => {
    const [record] = await connector.parse(state(POVERTY, ["100", "-555555555", "25", "5"]));
    expect(record!.values.b).toEqual({ v: 0.25, m: null, n: 100 });
  });

  test("an empty cell is no estimate, not zero", async () => {
    const [record] = await connector.parse(state(POVERTY, ["100", "10", null, "5"]));
    expect(record!.values).toEqual({});
  });

  test("when the square root would be negative, the margins are added", async () => {
    const [record] = await connector.parse(state(POVERTY, ["100", "40", "50", "10"]));
    expect(record!.values.b!.m).toBe(0.2236); // sqrt(10² + 0.5² × 40²) / 100
  });

  test("an answer that is not a Census table is an error that does not repeat it", async () => {
    const bad = { ...state(POVERTY, []), body: acsFixture("error-unknown-variable.txt") };
    await expect(connector.parse(bad)).rejects.toThrow("not a Census table");
  });
});

describe("validate", () => {
  const good: NormalizedRecord = {
    placeId: "079", measureId: "own", values: { b: { v: 0.5, m: 0.01, n: 10 } }, period: "2020-2024", year: "2024",
    source: { id: "acs-core", url: "https://api.census.gov/data/2024/acs/acs5" },
  };

  test("accepts what the fixtures parse to", () => {
    expect(connector.validate(records)).toEqual({ ok: true, problems: [] });
  });

  test.each([
    ["an unknown place", { placeId: "999" }, "place"],
    ["an unknown measure", { measureId: "nope" }, "measure"],
    ["a rate over 1", { values: { b: { v: 27.3, m: 0.01 } } }, "between 0 and 1"],
    ["an income of zero", { measureId: "income", values: { b: { v: 0, m: 1 } } }, "above 0"],
    ["a negative margin", { values: { b: { v: 0.5, m: -1 } } }, "margin"],
    ["a negative base", { values: { b: { v: 0.5, m: 0.1, n: -1 } } }, "base"],
    ["no period", { period: "" }, "period"],
    ["no source url", { source: { id: "acs-core", url: "" } }, "url"],
    ["a source url with a query", { source: { id: "acs-core", url: "https://x.test/?key=1" } }, "url"],
  ])("refuses %s", (_what, change, word) => {
    const report = connector.validate([{ ...good, ...change }]);
    expect(report.ok).toBe(false);
    expect(report.problems.join()).toContain(word);
    expect(report.problems.join()).not.toContain("key=");
  });
});
