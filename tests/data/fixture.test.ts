import { expect, test } from "vitest";
import { SiteD } from "../../src/data/site-schema.js";
import raw from "../fixtures/site-D.json" with { type: "json" };

const d = SiteD.parse(raw);

test("counts match the site build", () => {
  expect([
    d.topics.length,
    d.measures.length,
    d.places.length,
    d.published.length,
    d.diaspora.length,
    d.sources.length,
    d.resources.length,
    d.colleges.length,
    d.library.length,
    d.trials.cities.length,
    d.trials.studies.length,
  ]).toEqual([21, 10, 73, 501, 305, 47, 37, 16, 278, 72, 890]);
});
test("no cite-only value is committed", () => {
  for (const k of ["faith", "lgbtq"] as const)
    for (const row of d.tables[k]) expect(row).not.toHaveProperty("v");
  expect((d.lists.sections.faith ?? []).every((s) => s.rows.length === 0)).toBe(true);
});
test("known figures survive the copy", () => {
  const state = d.places.find((p) => p.id === "state")!;
  expect(state.m.own!.b.v).toBe(0.2727);
  expect(d.places.find((p) => p.id === "025")!.m.childpov!.b.v).toBe(0.219);
});
test("a place missing one measure is rejected", () => {
  const [first, ...rest] = raw.places;
  const m = Object.fromEntries(Object.entries(first!.m).filter(([id]) => id !== "own"));
  const result = SiteD.safeParse({ ...raw, places: [{ ...first, m }, ...rest] });
  expect(result.error?.issues.map((i) => i.path)).toEqual([["places", 0, "m", "own"]]);
});
