import { describe, expect, test } from "vitest";
import { measuresFedBy, NOT_FETCHED, searchLibrary as findLibrary, searchTracked } from "../../src/core/sources.js";
import { getDataStatus } from "../../src/server/tools/get-data-status.js";
import { getSource } from "../../src/server/tools/get-source.js";
import { searchLibrary } from "../../src/server/tools/search-library.js";
import { searchSources } from "../../src/server/tools/search-sources.js";
import { ds } from "../helpers/ds.js";
import { dataLine } from "../../src/server/envelope.js";

const ids = (o: ReturnType<typeof searchSources.run>) => (o.envelope.sources ?? []).map((s) => s.id);
const CITE_ONLY = ["pew-religious-landscape", "williams-institute", "us-religion-census-2020"];
const day = ds.build.copiedAt.slice(0, 10);

test("search by word and mode", () => {
  expect(ids(searchSources.run(ds, { query: "home loan", trackedOnly: true }))).toEqual(["hmda", "hmda-loans"]);
  expect(searchSources.run(ds, { accessMode: ["live"], trackedOnly: true, limit: 50 }).envelope.sources).toHaveLength(9);
});

test("library follows tracked results", () => {
  const o = searchSources.run(ds, { query: "asthma", limit: 50 });
  expect(o.envelope.sources!.map((s) => s.tracked)).toEqual([true, true, false, false]);
});

const libraryIds = (query: string) => findLibrary(ds, { query }).map((l) => l.id);
const trackedIds = (query: string) => searchTracked(ds, { query }).map((s) => s.id);

test.each(["rent", "car", "man"])("%s is not a shortcut into longer or unrelated words", (query) => {
  expect([...trackedIds(query), ...libraryIds(query)]).toEqual([]);
});

test("a short word matches itself and its plural; four letters start a longer word", () => {
  expect(libraryIds("art")).toEqual(["lib:black-arts-mke"]);
  expect(trackedIds("asth")).toEqual(trackedIds("asthma"));
});

test.each(["a", "the", "?!", "U.S."])("%s leaves no words, so nothing matches", (query) => {
  for (const o of [searchSources.run(ds, { query }), searchLibrary.run(ds, { query })]) {
    expect(o.envelope.sources).toEqual([]);
    expect(o.text).toContain("No words were left to search");
  }
});

test("filler and short words are ignored beside real ones", () => {
  expect(libraryIds("help with a suicide")).toEqual(libraryIds("suicide"));
});

test("the publisher filter keeps short words", () => {
  const by = (publisher: string) => findLibrary(ds, { publisher }).map((l) => l.id);
  const stored = (...res: RegExp[]) => ds.sources.library.filter((l) => res.every((re) => re.test(l.p))).map((l) => l.id);
  expect(stored(/\bUW\b/).length).toBeGreaterThan(0);
  expect(by("UW")).toEqual(stored(/\bUW\b/));
  expect(by("uw")).toEqual(by("UW"));
  expect(stored(/\bUW\b/, /\bMadison/i).length).toBeGreaterThan(0);
  expect(by("UW Madison")).toEqual(stored(/\bUW\b/, /\bMadison/i));
  expect(by("U")).toEqual(stored(/\bU\b/i));
  expect(by("?!")).toEqual([]);
  const o = searchLibrary.run(ds, { publisher: "UW" });
  expect(o.text).not.toContain("No words were left to search");
  expect(searchLibrary.run(ds, { query: "a" }).text).toContain("No words were left to search");
});

test("childcare and child care find the same entries", () => {
  expect(libraryIds("childcare")).toContain("lib:licensed-child-care-directory");
  expect(libraryIds("childcare")).toEqual(libraryIds("child care"));
  expect(trackedIds("childcare")).toEqual(trackedIds("child care"));
});

test("a topic id and its title select the same records", () => {
  const byId = ids(searchSources.run(ds, { topics: ["health"], limit: 50 }));
  expect(byId.length).toBeGreaterThan(0);
  expect(ids(searchSources.run(ds, { topics: ["Health"], limit: 50 }))).toEqual(byId);
});

test("a cut list states the total", () => {
  const o = searchSources.run(ds, {});
  const { tracked, library } = ds.sources;
  expect(o.envelope.headline).toBe(`${tracked.length + library.length} entries: ${tracked.length} tracked sources `
    + `and ${library.length} library entries. Showing the first 20.`);
  expect(o.envelope.sources).toHaveLength(20);
  expect(searchSources.run(ds, { trackedOnly: true }).envelope.headline)
    .toBe("47 source(s) match. Showing the first 20.");
});

test("the library description claims only what the data supports", () => {
  expect(searchLibrary.description.startsWith("Searches 278 reports, dashboards and datasets about Black Wisconsin "
    + "that the site links to. The site also takes figures from some of them.")).toBe(true);
  expect(searchLibrary.description).not.toContain("does not turn into figures");
});

test("the not-fetched caveat says whose date is whose", () => {
  expect(NOT_FETCHED).toBe("This server has not fetched any of this from the original sources. Data periods and site "
    + "update dates are the site's; the copy date is when this project copied the site.");
});

test("an empty search says what was searched", () => {
  for (const o of [searchSources.run(ds, { query: "yacht" }), searchLibrary.run(ds, { query: "yacht" })]) {
    expect(o.envelope.headline).toBe("0 source(s) match.");
    expect(o.envelope.sources).toEqual([]);
    expect(o.text).toContain('for "yacht"');
    expect(o.isError).toBeUndefined();
  }
});

test("get_source lists what it feeds", () => {
  const o = getSource.run(ds, { sourceId: "dpi-wisedash" });
  expect(o.text).toContain("Wisconsin Department of Public Instruction, WISEdash");
  expect(o.text).toMatch(/Feeds \d+ measures?/);
  expect(o.text).toContain(`Copied on: ${day}`);
});

test("a source used only by some rows of a measure still lists it", () => {
  expect(getSource.run(ds, { sourceId: "wi-dhs-wish" }).text).toContain("Infant deaths per 1,000 live births");
  expect(measuresFedBy(ds, "wi-dhs-wish").map((m) => m.title)).toContain("Infant deaths per 1,000 live births");
});

describe("cite-only", () => {
  const library = ds.sources.library.filter((l) => /pewresearch|williamsinstitute|usreligioncensus/.test(l.u));

  test.each([...CITE_ONLY, ...library.map((l) => l.id)])("%s is labelled and shows no copy date", (sourceId) => {
    const o = getSource.run(ds, { sourceId });
    expect(o.text).toContain("may be cited but not copied");
    expect(o.text).toContain("Copied on: not copied");
    expect(o.text).not.toContain(`Copied on: ${day}`);
    expect(o.envelope.sources![0]).toMatchObject({ license: "cite-only", copiedOn: "not copied" });
  });

  test("the status table says not copied for exactly the three", () => {
    const rows = getDataStatus.run(ds, {}).envelope.tables![0]!.rows;
    expect(rows.filter((r) => r[3] === "not copied")).toHaveLength(3);
  });
});

test("unknown source id", () => {
  const o = getSource.run(ds, { sourceId: "hdma" });
  expect(o.isError).toBe(true);
  expect(o.text).toBe(`No source has the id "hdma".\nCall search_sources to find source ids.\n${dataLine(ds)}`);
  expect(o.envelope).toMatchObject({ view: "none", headline: 'No source has the id "hdma".' });
  expect(getSource.run(ds, { sourceId: "pew" }).text).toContain("Did you mean: pew-religious-landscape");
});

test("status covers all 47 and claims no fetch", () => {
  const o = getDataStatus.run(ds, {});
  expect(o.envelope.tables![0]!.rows).toHaveLength(47);
  expect(o.envelope.tables![0]!.rows.every((r) => r[4] === "no")).toBe(true);
  expect(o.envelope.caveats).toContain(NOT_FETCHED);
  expect(o.envelope.dataStatus.stale).toEqual([]);
  expect(new Set(o.envelope.tables![0]!.rows.map((r) => r[0])).size).toBe(47);
  expect(o.text).not.toMatch(/verified|up to date|next expected/i);
});

test("nothing can be stale before this server fetches", () => {
  const o = getDataStatus.run(ds, { staleOnly: true });
  expect(o.envelope.headline).toBe("No source can be marked stale yet: this server has not fetched any source itself.");
  expect(o.envelope.tables![0]!.rows).toEqual([]);
});

test("library search by kind, topic and publisher", () => {
  expect(searchLibrary.run(ds, { kind: "API, free key", limit: 50 }).envelope.sources).toHaveLength(8);
  expect(findLibrary(ds, { topic: "health" })).toHaveLength(64);
  expect(findLibrary(ds, { publisher: "dhs" }).length).toBeGreaterThan(0);
});

test("crisis resources are findable", () => {
  for (const query of ["suicide", "crisis"]) {
    expect(findLibrary(ds, { query }).map((l) => l.id))
      .toContain("lib:prevent-suicide-wisconsin-black-african-american-page");
  }
});

test("the longest answers stay under the text limit", () => {
  const longest = [...ds.sources.library]
    .sort((a, b) => (b.n + b.p + b.w + b.u + b.a).length - (a.n + a.p + a.w + a.u + a.a).length).slice(0, 50);
  const big = { ...ds, sources: { tracked: ds.sources.tracked, library: longest } };
  expect(searchLibrary.run(big, { limit: 50 }).text.length).toBeLessThan(40_000);
  expect(searchSources.run(ds, { limit: 50 }).text.length).toBeLessThan(40_000);
});
