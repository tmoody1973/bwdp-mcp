import { describe, expect, test } from "vitest";
import { allMeasures, resolveMeasure, resolvePlace, resolvePlaces, resolveTopic } from "../../src/data/catalog.js";
import { ds } from "../helpers/ds.js";

test.each(["079", "Milwaukee County", "milwaukee", "Milwaukee Co.", "55079"])("%s is Milwaukee County", (s) => {
  const r = resolvePlace(ds, s); expect(r.ok && r.value.id).toBe("079");
});
test.each(["state", "Wisconsin", "WI", "statewide"])("%s is the state", (s) => {
  const r = resolvePlace(ds, s); expect(r.ok && r.value.id).toBe("state");
});
test("unknown place offers candidates", () => {
  const r = resolvePlace(ds, "Milwakee");
  expect(r.ok).toBe(false); if (!r.ok) expect(r.candidates).toContain("Milwaukee County");
});
test("all_counties expands to 72", () => {
  const r = resolvePlaces(ds, ["all_counties"]); expect(r.ok && r.value.length).toBe(72);
});
test("measure by id and by title", () => {
  const a = resolveMeasure(ds, "own"); const b = resolveMeasure(ds, "homeownership rate");
  expect(a.ok && a.value).toMatchObject({ kind: "place", id: "own", unit: "rate", sourceIds: ["acs-core"] });
  expect(b.ok && b.value.id).toBe("own");
});
test("published measure by title", () => {
  const r = resolveMeasure(ds, "Third graders who read at grade level");
  expect(r.ok && r.value).toMatchObject({ kind: "published", id: "p:third-graders-who-read-at-grade-level", unit: "percent" });
});
test("ambiguous wording is not guessed", () => {
  const r = resolveMeasure(ds, "poverty");            // exact id wins
  expect(r.ok && r.value.id).toBe("poverty");
  expect(resolveMeasure(ds, "rate").ok).toBe(false);  // many titles contain "rate"
});
test("91 measures in all", () => { expect(allMeasures(ds)).toHaveLength(91); });
test("topic by id or title", () => {
  expect(resolveTopic(ds, "Housing").ok).toBe(true); expect(resolveTopic(ds, "nope").ok).toBe(false);
});

describe("edges", () => {
  test.each([["la crosse co", "063"], ["  St. Croix ", "109"], ["Fond du", "039"]])("%s resolves", (s, id) => {
    const r = resolvePlace(ds, s); expect(r.ok && r.value.id).toBe(id);
  });
  test.each(["", "   ", "county"])("'%s' is not guessed", (s) => {
    expect(resolvePlace(ds, s).ok).toBe(false);
  });
  test("failures keep the wording and cap candidates at 5", () => {
    const r = resolveMeasure(ds, "Rate");
    expect(r).toMatchObject({ ok: false, input: "Rate" });
    expect(!r.ok && r.candidates).toHaveLength(5);
  });
  test("resolvePlaces reports the bad input", () => {
    expect(resolvePlaces(ds, ["dane", "Gotham"])).toMatchObject({ ok: false, input: "Gotham" });
  });
  test("resolvePlaces lists each place once", () => {
    const r = resolvePlaces(ds, ["state", "Milwaukee", "all_counties"]);
    expect(r.ok && r.value.map((p) => p.id).slice(0, 2)).toEqual(["state", "079"]);
    expect(r.ok && r.value).toHaveLength(73);
  });
  test("published units map to core units", () => {
    expect(new Set(allMeasures(ds).map((m) => m.unit))).toEqual(
      new Set(["rate", "usd", "percent", "usd_millions", "number"]));
  });
});

describe("ids ignore letter case and surrounding space", () => {
  test.each(["State", "STATE", " state "])("'%s' is the state", (s) => {
    const r = resolvePlace(ds, s); expect(r.ok && r.value.id).toBe("state");
  });
  // "poverty" is also part of "Child poverty rate": the id must win, not be ambiguous.
  test.each(["Poverty", " POVERTY "])("'%s' is the poverty measure", (s) => {
    const r = resolveMeasure(ds, s); expect(r.ok && r.value.id).toBe("poverty");
  });
  test("published id", () => {
    const r = resolveMeasure(ds, " P:Share-Of-Technical-College-Graduates ");
    expect(r.ok && r.value.id).toBe("p:share-of-technical-college-graduates");
  });
  test.each(["HOUSING", " Babies "])("topic '%s'", (s) => {
    const r = resolveTopic(ds, s); expect(r.ok && r.value.id).toBe(s.trim().toLowerCase());
  });
});

describe("short input is never guessed", () => {
  test.each(["q", "x", "z", "ee", " q county "])("place '%s' is refused", (s) => {
    expect(resolvePlace(ds, s)).toEqual({ ok: false, input: s, candidates: [] });
  });
  test.each(["q", "gr"])("measure and topic '%s' are refused", (s) => {
    expect(resolveMeasure(ds, s).ok).toBe(false); expect(resolveTopic(ds, s).ok).toBe(false);
  });
  test("an ambiguous place fragment is refused with candidates", () => {
    const r = resolvePlace(ds, "wau");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.candidates).toEqual(expect.arrayContaining(["Waukesha County", "Waupaca County"]));
  });
  test("exact 'Green' beats 'Green Lake'", () => {
    const r = resolvePlace(ds, "Green"); expect(r.ok && r.value.name).toBe("Green County");
  });
});

// Candidates are de-duplicated by name, so a repeated name would hide an item.
test.each([
  ["measure titles", [...ds.bwdp.measures, ...ds.publishedMeasures].map((m) => m.t), 91],
  ["place names", ds.bwdp.places.map((p) => p.name), 73],
])("%s are unique", (_, names, count) => {
  expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(count);
});
