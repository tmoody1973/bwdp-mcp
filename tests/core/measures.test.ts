import { expect, test } from "vitest";
import { NOT_AVAILABLE } from "../../src/core/format.js";
import { OTHER_GROUP_TABLE_CAVEAT, noteCaveats, valuesFor } from "../../src/core/measures.js";
import { resolveMeasure } from "../../src/data/catalog.js";
import { ds } from "../helpers/ds.js";

const state = ds.placeById.get("state")!, mke = ds.placeById.get("079")!;
const ref = (s: string) => { const r = resolveMeasure(ds, s); if (!r.ok) throw new Error(s); return r.value; };
const grade3 = "p:third-graders-who-read-at-grade-level";

test("homeownership, state, Black residents", () => {
  const v = valuesFor(ds, state, ref("own"), ["black"])[0]!;
  expect(v).toMatchObject({ value: 0.2727, display: "27.3%", unit: "rate", reliability: "ok", group: "black" });
  expect(v.source).toMatchObject({ id: "acs-core", table: "B25003B", period: "2020-2024",
    url: "https://data.census.gov/table/ACSDT5Y2024.B25003B?g=040XX00US55", ingestKind: "site-copy" });
});
test("prior period cites the prior table year", () => {
  const v = valuesFor(ds, state, ref("own"), ["prior"])[0]!;
  expect(v.display).toBe("25.5%");
  expect(v.source.period).toBe("2015-2019");
  expect(v.source.url).toContain("ACSDT5Y2019.B25003B");
});
test("county geography in the link", () => {
  expect(valuesFor(ds, mke, ref("own"), ["black"])[0]!.source.url).toContain("g=050XX00US55079");
});
test("income is dollars", () => {
  expect(valuesFor(ds, state, ref("income"), ["black"])[0]!.display).toBe("$43,296");
});
test("home-loan denial cites HMDA with no margin", () => {
  const [now, prior] = valuesFor(ds, state, ref("denial"), ["black", "prior"]);
  expect([now!.display, prior!.display]).toEqual(["36.8%", "28.5%"]);
  expect(now!).toMatchObject({ margin: null, base: 6209 });
  expect(now!.source).toMatchObject({ id: "hmda", period: "2025" });
  expect(prior!.source.period).toBe("2020");
});
test("groups with no figure are skipped", () => {
  expect(valuesFor(ds, state, ref("denial"), ["all", "hispanic"])).toEqual([]);
});
test("a low-reliability value is withheld", () => {
  const place = ds.bwdp.places.find((p) => Object.values(p.m).some((g) => g.b.q === "low"));
  expect(place).toBeDefined();
  const mid = Object.entries(place!.m).find(([, g]) => g.b.q === "low")![0];
  const v = valuesFor(ds, place!, ref(mid), ["black"])[0]!;
  expect(v).toMatchObject({ value: null, display: NOT_AVAILABLE, reliability: "low" });
});
test("published figure cites the row's own source", () => {
  const v = valuesFor(ds, mke, ref(grade3), ["black", "white"]);
  expect(v.map((x) => x.display)).toEqual(["17.8%", "67.4%"]);
  expect(v[0]!.source).toMatchObject({ name: "Wisconsin Department of Public Instruction, WISEdash data files",
    url: "https://dpi.wi.gov/wisedash/public/download-files/year", period: "2025-26", id: "dpi-wisedash" });
  expect(valuesFor(ds, mke, ref(grade3), ["prior"])[0]!.source.period).toBe("2023-24");
});
test("a published row's note becomes a source-data caveat", () => {
  const notes = noteCaveats(ds, valuesFor(ds, mke, ref(grade3), ["black", "white"]));
  expect(notes).toHaveLength(1);
  expect(notes[0]).toMatch(/^\[source-data\] Share meeting or above on the state reading test\./);
});
test("the state carries the national Black figure", () => {
  const v = valuesFor(ds, state, ref("bachelors"), ["us"])[0]!;
  expect(v.display).toBe("25.4%");
  expect(v.source.url).toBe("https://data.census.gov/table/ACSDT5Y2024.C15002B?g=010XX00US");
});
test("published figure for a place without one", () => {
  expect(valuesFor(ds, ds.placeById.get("001")!, ref(grade3))).toEqual([]);
});

const FETCHED = "2030-01-02T03:04:05.000Z";
const withRecord = (id: string, record: object | undefined) => {
  const trackedById = new Map(ds.trackedById);
  if (record) trackedById.set(id, { ...ds.trackedById.get(id)!, ...record });
  else trackedById.delete(id);
  return { ...ds, trackedById };
};

test.each([
  ["acs-core", "own"], ["hmda", "denial"], ["dpi-wisedash", grade3],
])("the copy date comes from the %s source record", (id, measure) => {
  const changed = withRecord(id, { lastIngested: FETCHED, ingestKind: "connector" });
  const v = valuesFor(changed, state, ref(measure), ["black"])[0]!;
  expect(v.source).toMatchObject({ id, lastIngested: FETCHED, ingestKind: "connector" });
});
test("a figure whose source has no tracked record is a data error", () => {
  expect(() => valuesFor(withRecord("dpi-wisedash", undefined), mke, ref(grade3))).toThrow("dpi-wisedash");
  expect(() => valuesFor(withRecord("hmda", { lastIngested: null }), state, ref("denial"))).toThrow("hmda");
});

test("the prior table year is the end of the data's prior period", () => {
  const changed = { ...ds, bwdp: { ...ds.bwdp, meta: { ...ds.bwdp.meta, prior: "2012-2016" } } };
  const { source } = valuesFor(changed, state, ref("own"), ["prior"])[0]!;
  expect(source.period).toBe("2012-2016");
  expect(source.url).toContain("ACSDT5Y2016.B25003B");
});
test.each([
  ["p:babies-born-at-a-low-weight", "wi-dhs-birth-tables"],
  ["p:infant-deaths-per-1-000-live-births", "wi-dhs-wish"],
])("%s: state and county cite different sources", (measure, stateSource) => {
  expect(valuesFor(ds, state, ref(measure), ["black"])[0]!.source.id).toBe(stateSource);
  expect(valuesFor(ds, mke, ref(measure), ["black"])[0]!.source.id).toBe("county-health-rankings");
});

test("other groups do not cite the Black-residents table", () => {
  const { pageUrl } = ds.trackedById.get("acs-core")!;
  const others = valuesFor(ds, state, ref("own"), ["all", "hispanic", "asian", "white"]);
  expect(others).toHaveLength(4);
  for (const { source } of others) {
    expect(source).not.toHaveProperty("table");
    expect(source.url).toBe(pageUrl);
    expect(source.url).not.toContain("B25003B");
    expect(source).toMatchObject({ id: "acs-core", period: "2020-2024" });
  }
  const black = valuesFor(ds, state, ref("own"), ["black"])[0]!.source;
  expect(black.table).toBe("B25003B");
  expect(black.url).toContain("data.census.gov/table/ACSDT5Y2024.B25003B");
  expect(OTHER_GROUP_TABLE_CAVEAT).toContain("link to the Census survey page");
});
