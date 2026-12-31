import { describe, expect, test } from "vitest";
import { bestCounties, bestCounty, isBetter, rankCounties } from "../../src/core/compare.js";
import { resolveMeasure } from "../../src/data/catalog.js";
import { ds } from "../helpers/ds.js";

const ref = (s: string) => { const r = resolveMeasure(ds, s); if (!r.ok) throw new Error(s); return r.value; };
const rank = (m: string, opts: Partial<Parameters<typeof rankCounties>[2]> = {}) =>
  rankCounties(ds, ref(m), { minBlack: 1000, onlyReliable: false, ...opts });

test("isBetter follows the measure's direction and never picks when there is none", () => {
  expect([isBetter(2, 1, "high"), isBetter(1, 2, "low"), isBetter(2, 1, ""), isBetter(1, 1, "high")])
    .toEqual([true, true, false, false]);
});

test("child poverty: Dane is lowest, then Brown (use with caution)", () => {
  expect(rank("childpov").slice(0, 2).map((x) => [x.rank, x.placeName, x.display, x.reliability]))
    .toEqual([[1, "Dane County", "21.9%", "ok"], [2, "Brown County", "24.5%", "care"]]);
});

test("only-reliable drops Brown: Dane, then Waukesha", () => {
  const r = rank("childpov", { onlyReliable: true });
  expect(r.slice(0, 2).map((x) => [x.placeName, x.display]))
    .toEqual([["Dane County", "21.9%"], ["Waukesha County", "36.9%"]]);
  expect(r.find((x) => x.placeName === "Brown County"))
    .toMatchObject({ rank: null, excludedReason: "marked use with caution" });
});

test("all 72 counties are accounted for, 17 of them with at least 1,000 Black residents", () => {
  const r = rank("own");
  expect(r).toHaveLength(72);
  expect(new Set(r.map((x) => x.placeId)).size).toBe(72);
  const why = (s: string) => r.filter((x) => x.excludedReason?.startsWith(s)).length;
  expect([r.filter((x) => x.rank !== null).length, why("Not published"), why("fewer than 1,000")]).toEqual([11, 48, 13]);
  expect(ds.bwdp.places.filter((p) => p.id !== "state" && p.black >= 1000)).toHaveLength(17);
});

test("a withheld value never ranks and is never a zero", () => {
  for (const row of rank("own", { minBlack: 0 }).filter((x) => x.reliability === "low")) {
    expect(row).toMatchObject({
      rank: null, value: null, margin: null, base: null,
      display: "Not published for this place", excludedReason: "Not published for this place",
    });
  }
});

test("excluded rows follow the ranked ones, by county name", () => {
  const r = rank("own");
  const firstOut = r.findIndex((x) => x.rank === null);
  expect(r.slice(firstOut).every((x) => x.rank === null)).toBe(true);
  const names = r.slice(firstOut).map((x) => x.placeName);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
});

test("sort overrides the measure's direction", () => {
  const values = (sort: "asc" | "desc") => rank("own", { sort }).flatMap((x) => (x.rank === null ? [] : [x.value!]));
  expect(values("asc")).toEqual([...values("desc")].reverse());
  expect(values("asc")[0]).toBeLessThan(values("desc")[0]!);
});

test("equal stored values share a rank and are listed by county name", () => {
  for (const m of ds.publishedMeasures) {
    const ranked = rank(m.id, { minBlack: 0 }).filter((x) => x.rank !== null);
    for (const x of ranked) expect(x.rank).toBe(ranked.filter((y) => y.value !== x.value && (m.better === "low" ? y.value! < x.value! : y.value! > x.value!)).length + 1);
  }
  const ties = ds.publishedMeasures.flatMap((m) => {
    const ranked = rank(m.id, { minBlack: 0 }).filter((x) => x.rank !== null);
    return ranked.slice(1).flatMap((x, i) => (x.value === ranked[i]!.value ? [[ranked[i]!.placeName, x.placeName]] : []));
  });
  expect(ties.length).toBeGreaterThan(0);
  for (const [a, b] of ties) expect(a!.localeCompare(b!, "en")).toBeLessThan(0);
});

test("a county with no row is listed with the reason", () => {
  const title = ref("p:third-graders-who-read-at-grade-level").title;
  const adams = rank("p:third-graders-who-read-at-grade-level").find((x) => x.placeName === "Adams County");
  expect(adams).toMatchObject({
    rank: null, value: null, display: "-", reliability: "none",
    excludedReason: `No figure is published for ${title} in Adams County.`,
  });
});

describe("bestCounty", () => {
  test("uses ok-only estimates, as the site does", () => {
    expect(bestCounty(ds, ref("childpov"))!.place.name).toBe("Dane County");
    // Ozaukee and La Crosse are higher but marked care.
    expect(bestCounty(ds, ref("bachelors"))!.place.name).toBe("Dane County");
    expect(bestCounty(ds, ref("income"))!.place.name).toBe("Waukesha County");
  });

  test("is null when the measure has no direction or no county figure", () => {
    const flat = ds.publishedMeasures.find((m) => m.better === "")!;
    const noCounties = ds.publishedMeasures.find((m) =>
      m.better !== "" && ds.publishedById.get(m.id)!.every((row) => row.place === "state"))!;
    for (const m of [flat, noCounties]) {
      expect(bestCounty(ds, ref(m.id))).toBeNull();
      expect(bestCounties(ds, ref(m.id))).toEqual([]);
    }
  });

  test("returns every county tied for best, and bestCounty is the first by name", () => {
    const flu = ref("p:medicare-members-who-got-a-flu-shot");
    expect(bestCounties(ds, flu).map((b) => b.place.name)).toEqual(["Dane County", "Ozaukee County"]);
    expect(bestCounty(ds, flu)!.place.name).toBe("Dane County");
  });
});
