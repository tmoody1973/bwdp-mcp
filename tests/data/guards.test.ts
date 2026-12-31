import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { normalizeBwdp } from "../../scripts/lib/normalize.js";
import { Bwdp } from "../../src/data/schema.js";
import type { SiteData } from "../../src/data/site-schema.js";

const read = (relative: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../${relative}`, import.meta.url), "utf8"));
const fixture = read("tests/fixtures/site-D.json") as SiteData;
const bwdp = Bwdp.parse(read("data/bwdp.json"));
const row = fixture.published[0]!;

test("a published row with an unknown place fails", () => {
  const bad = { ...fixture, published: [{ ...row, place: "999" }] };
  expect(() => normalizeBwdp(bad, () => "x")).toThrow(`unknown place "999"`);
});

test("two published rows with the same id and place fail", () => {
  const bad = { ...fixture, published: [row, { ...row }] };
  expect(() => normalizeBwdp(bad, () => "x")).toThrow(/two published rows.*place "state"/);
});

const [place, ...otherPlaces] = bwdp.places;
const own = place!.m.own!;

test.each(["b", "pb", "all", "h", "a", "w"] as const)("a rate above 1 in group %s fails", (group) => {
  const m = { ...place!.m, own: { ...own, [group]: { v: 27.27, m: null, q: "ok" } } };
  const bad = { ...bwdp, places: [{ ...place!, m }, ...otherPlaces] };
  expect(Bwdp.safeParse(bad).error?.issues.map((i) => i.message)).toEqual([
    `rate 27.27 is outside 0..1 (place "${place!.id}", measure "own", group "${group}")`,
  ]);
});

test("a negative national rate fails; a dollar figure above 1 passes", () => {
  const nation = { ...bwdp.nation, own: { v: -0.1, m: null, q: "ok" as const } };
  expect(Bwdp.safeParse({ ...bwdp, nation }).error?.issues[0]?.message).toContain('measure "own", group "us"');
  expect(place!.m.income!.b.v).toBeGreaterThan(1);
  expect(Bwdp.safeParse(bwdp).success).toBe(true);
});
