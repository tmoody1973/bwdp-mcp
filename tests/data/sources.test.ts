import { expect, test } from "vitest";
import { makeResolver, buildSources } from "../../scripts/lib/sources.js";
import { TRACKED } from "../../scripts/lib/tracked-sources.js";
import { SiteD } from "../../src/data/site-schema.js";
import { SourcesFile } from "../../src/data/source-schema.js";
import raw from "../fixtures/site-D.json" with { type: "json" };

const fixture = SiteD.parse(raw);
const COPIED = "2026-12-31T00:00:00.000Z";

test("47 tracked ids, unique, kebab-case, in site order", () => {
  expect(TRACKED.map((t) => t.n)).toEqual(Array.from({ length: 47 }, (_, i) => i + 1));
  expect(new Set(TRACKED.map((t) => t.id)).size).toBe(47);
  expect(TRACKED.every((t) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.id))).toBe(true);
});

test("mode counts match the spec", () => {
  const c = (m: string) => TRACKED.filter((t) => t.accessMode === m).length;
  expect([c("live"), c("bulk"), c("manual")]).toEqual([9, 21, 17]);
});

test("cite-only licenses", () => {
  expect(TRACKED.filter((t) => t.license === "cite-only").map((t) => t.id)).toEqual(["pew-religious-landscape", "williams-institute", "us-religion-census-2020"]);
});

test("tracked records carry the site's own words", () => {
  const s = buildSources(fixture, COPIED);
  const hmda = s.tracked.find((r) => r.id === "hmda")!;
  expect(hmda).toMatchObject({
    name: "Consumer Financial Protection Bureau, home loan data (HMDA)",
    publisher: "Consumer Financial Protection Bureau",
    whatItGives: "Home loan applications approved and denied", newestData: "2025",
    accessMode: "live", connector: "hmda-aggregations", tracked: true, ingestKind: "site-copy",
    lastIngested: COPIED, updater: "loans", siteLastUpdated: "2026-12-31", topics: ["money"],
  });
  expect(hmda.dataUrl).toContain("ffiec.cfpb.gov/v2/data-browser-api");
});

test("a blank updater is null and a race note is copied from the site", () => {
  const { tracked } = buildSources(fixture, COPIED);
  expect(tracked.find((r) => r.id === "census-2020-dhc-a")!.updater).toBeNull();
  expect(tracked.filter((r) => r.raceNote !== undefined).map((r) => r.id)).toEqual([
    "state-dept-refugee-arrivals",
    "homeland-security-green-cards",
  ]);
});

test("output passes its own schema and leaves the input alone", () => {
  const before = structuredClone(fixture);
  expect(() => SourcesFile.parse(buildSources(fixture, COPIED))).not.toThrow();
  expect(fixture).toEqual(before);
});

test("fails when the site does not have the 47 rows in order", () => {
  expect(() => buildSources({ ...fixture, sources: fixture.sources.slice(1) }, COPIED)).toThrow("47");
  const [first, second, ...rest] = fixture.sources;
  expect(() => buildSources({ ...fixture, sources: [second!, first!, ...rest] }, COPIED)).toThrow("row");
});

test("278 library entries with unique ids", () => {
  const s = buildSources(fixture, COPIED);
  expect(s.library).toHaveLength(278);
  expect(new Set(s.library.map((l) => l.id)).size).toBe(278);
  expect(s.library.filter((l) => l.n === "ClinicalTrials.gov").map((l) => l.id)).toEqual([
    "lib:clinicaltrials-gov",
    "lib:clinicaltrials-gov-2",
  ]);
});

test("library access modes follow the kind", () => {
  const s = buildSources(fixture, "x");
  const count = (m: string) => s.library.filter((l) => l.accessMode === m).length;
  expect([count("live"), count("bulk"), count("registry")]).toEqual([21, 63, 194]);
});

test("every published row resolves to a tracked source", () => {
  const resolve = makeResolver(fixture);
  const ids = new Set(TRACKED.map((t) => t.id));
  expect(fixture.published).toHaveLength(501);
  for (const r of fixture.published) expect(ids.has(resolve(r))).toBe(true);
});

test("an unknown or blank source name fails loudly", () => {
  const resolve = makeResolver(fixture);
  expect(() => resolve({ src: "Nobody Institute", u: "https://nobody.example", area: "health" })).toThrow("Nobody Institute");
  expect(() => resolve({ src: "", u: "https://nobody.example", area: "health" })).toThrow("No tracked source");
});

test("picks the row whose topics include the area", () => {
  expect(makeResolver(fixture)({ src: "Census Bureau, table B17010B", u: "https://x.example", area: "families" })).toBe("acs-families");
});

test.each([
  ["Census Bureau, table C24010B", "jobs", "acs-more"],
  ["Census Bureau, table B18101B", "health", "acs-more"],
  ["Census Bureau, table C24010B", "families", "acs-families"],
  ["Census Bureau, table B19301B", "money", "acs-more"],
  ["Census Bureau, table B20017B", "money", "acs-more"],
  ["Census Bureau, table B22005B", "poverty", "acs-more"],
])("table code %s in %s goes to the source that lists it", (src, area, id) => {
  expect(makeResolver(fixture)({ src, u: "https://x.example", area })).toBe(id);
});

test("fails when the site sheet is reordered", () => {
  const [first, second, third, ...rest] = fixture.sources;
  // Row numbers are sheet positions, so they stay put when the content moves.
  const sources = [{ ...third!, row: first!.row }, second!, { ...first!, row: third!.row }, ...rest];
  expect(() => buildSources({ ...fixture, sources }, COPIED)).toThrow(
    `row 2: expected "${first!.source}", found "${third!.source}"`,
  );
});

test("a census table no source lists fails loudly", () => {
  expect(() => makeResolver(fixture)({ src: "Census Bureau, table B99999", u: "https://x.example", area: "money" }))
    .toThrow("B99999");
});

test("every published census-table row resolves through the table rule", () => {
  const resolve = makeResolver(fixture);
  const rows = fixture.published.filter((r) => /^Census Bureau, table /.test(r.src));
  expect(rows).toHaveLength(172);
  expect(rows.filter((r) => resolve.explain(r).rule !== 3).map((r) => r.src)).toEqual([]);
});

test("a shared link goes to the source the row names", () => {
  const row = { src: "ClinicalTrials.gov, posted results", u: "https://clinicaltrials.gov/data-api/api", area: "trials" };
  expect(makeResolver(fixture)(row)).toBe("clinicaltrials-gov-results");
});

test("fails when two same-named rows with different sections swap", () => {
  // Sheet rows 2 and 13: both American Community Survey.
  const sources = fixture.sources.map((s, i, all) =>
    i === 0 ? { ...all[11]!, row: s.row } : i === 11 ? { ...all[0]!, row: s.row } : s,
  );
  expect(fixture.sources[0]!.source).toBe(fixture.sources[11]!.source);
  expect(() => buildSources({ ...fixture, sources }, COPIED)).toThrow("row 2");
});

// The aliases never fire on today's data for HMDA/HIV/STI (the link rule wins first).
test.each([
  ["Federal home loan data (HMDA)", "money", "hmda"],
  ["Wisconsin Department of Health Services, HIV report", "diseases", "wi-dhs-hiv-sti"],
  ["Wisconsin Department of Health Services, STI report", "diseases", "wi-dhs-hiv-sti"],
])("alias %s", (src, area, id) => {
  expect(makeResolver(fixture)({ src, u: "https://x.example", area })).toBe(id);
});

test("published rows per rule", () => {
  const resolve = makeResolver(fixture);
  const counts: Record<number, number> = {};
  for (const r of fixture.published) {
    const { rule } = resolve.explain(r);
    counts[rule] = (counts[rule] ?? 0) + 1;
  }
  expect(counts).toEqual({ 1: 277, 2: 8, 3: 172, 5: 44 });
});

test("published rows per tracked source", () => {
  const resolve = makeResolver(fixture);
  const counts: Record<string, number> = {};
  for (const r of fixture.published) {
    const id = resolve(r);
    counts[id] = (counts[id] ?? 0) + 1;
  }
  expect(counts).toEqual({
    "acs-more": 143, "county-health-rankings": 128, "dpi-wisedash": 84, "census-business-nesd": 45,
    "acs-families": 29, "cdc-heart-disease": 16, "hmda-loans": 11, "cdc-brfss": 7, "census-qwi": 5,
    "wi-dhs-hiv-sti": 5, naep: 4, "pums-childcare": 3, "wi-dhs-birth-tables": 3, "clinicaltrials-gov-results": 2,
    "hud-homeless-count-2025": 2, "wi-dhs-state-health-assessment": 2, "wi-doc": 2, "acf-child-care": 1,
    "cdc-sickle-cell": 1, "census-business-abs": 1, "eeoc-eeo1": 1, "nche-homeless-education": 1,
    "nci-state-cancer-profiles": 1, "wi-dhs-health-tracking": 1, "wi-dhs-wic": 1, "wi-dhs-wish": 1, wtcs: 1,
  });
});
