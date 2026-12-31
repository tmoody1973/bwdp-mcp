import { describe, expect, test } from "vitest";
import { compareGap, gapTargets, type TargetKey } from "../../src/core/gap.js";
import { resolveMeasure } from "../../src/data/catalog.js";
import type { Place } from "../../src/data/load.js";
import { ds } from "../helpers/ds.js";

const state = ds.placeById.get("state")!;
const ref = (s: string) => { const r = resolveMeasure(ds, s); if (!r.ok) throw new Error(s); return r.value; };
const t = (m: string, k: TargetKey) => gapTargets(ds, state, ref(m), [k])[0]!;

const CARE_WHY = "No people estimate is given: one of the figures is marked use with caution.";
const MARGIN_WHY = "No people estimate is given: the source gives no usable margin of error for one of the figures.";
const UNTESTED_MARGIN = "The difference could not be tested: the source gives no usable margin of error "
  + "for one of the figures.";
const UNTESTED_WITHIN = "The difference is within the margin of error.";
const WITHIN_WHY = "No people estimate is given: the difference is within the margin of error.";
const BROADBAND_WHY = "No people estimate is given: the site labels this measure's base as households, "
  + "but the published base count does not match the number of Black households.";

/** The state record with the own-rate current figure changed, for cases the real data does not hold. */
const stateWith = (patch: Partial<Place["m"][string]["b"]>): Place =>
  ({ ...state, m: { ...state.m, own: { ...state.m.own!, b: { ...state.m.own!.b!, ...patch } } } });
const white = (place: Place, m = ref("own")) => compareGap(ds, place, m, ["white"]).rows[0]!;

test("homeownership gap to white households is 60,900", () => {
  expect(t("own", "white")).toMatchObject(
    { estimate: 60900, estimateDisplay: "60,900", alreadyThere: false, display: "72.7%" });
});

test("bachelor's gap to white residents is 38,621", () => {
  expect(t("bachelors", "white")).toMatchObject({ estimate: 38621, display: "34.9%" });
});

test("state target is skipped for the state", () => {
  expect(gapTargets(ds, state, ref("own")).map((x) => x.label)).not.toContain("Black residents statewide");
});

test("targets keep the fixed order whatever order was asked", () => {
  const county = ds.placeById.get("079")!;
  expect(gapTargets(ds, county, ref("own"), ["white", "state", "white"]).map((x) => x.label))
    .toEqual(["Black residents statewide", "White residents in Milwaukee County"]);
});

const incomeState = (v: number): Place => ({
  ...state, m: { income: { ...state.m.income!, b: { ...state.m.income!.b!, v } } },
});

test("a current figure better by more than the margin of error is already there", () => {
  const [best] = gapTargets(ds, ds.placeById.get("065")!, ref("income"), ["best_county"]);
  expect(best).toEqual({
    label: "Best county: Waukesha County", display: "$66,078",
    estimate: null, estimateDisplay: "Already there", alreadyThere: true,
  });
});

describe("a better figure that is not a tested difference is not already there", () => {
  test("a zero margin: Jackson County, 100.0% from 3 households", () => {
    const row = compareGap(ds, ds.placeById.get("053")!, ref("own"), ["best_county"]).rows[0]!;
    expect(row).toMatchObject({
      ahead: true, untested: UNTESTED_MARGIN,
      entry: { estimate: null, estimateDisplay: "Ahead by 52.2 points", alreadyThere: false },
    });
  });

  test("within the margin, as a rate and in dollars", () => {
    expect(white(stateWith({ v: 0.73 }))).toMatchObject({
      ahead: true, untested: UNTESTED_WITHIN,
      entry: { estimate: null, estimateDisplay: "Ahead by 0.3 points", alreadyThere: false },
    });
    const dollars = white(incomeState(state.m.income!.w!.v + 100), ref("income"));
    expect(dollars).toMatchObject(
      { untested: UNTESTED_WITHIN, entry: { estimateDisplay: "Ahead by $100", alreadyThere: false } });
  });

  test("denial has no margins, so it is never already there and keeps its own sentence", () => {
    const own = state.m.denial!;
    const place = { ...state, m: { denial: { ...own, b: { ...own.b!, v: 0.1 } } } };
    expect(white(place, ref("denial"))).toMatchObject({
      why: "No people estimate is given: the base counts loan applications, not people.",
      untested: UNTESTED_MARGIN,
      entry: { estimate: null, estimateDisplay: "Ahead by 5.0 points", alreadyThere: false },
    });
  });
});

test("a place that is its own best county is not compared with itself", () => {
  const gap = compareGap(ds, ds.placeById.get("025")!, ref("childpov"), ["best_county"]);
  expect(gap.rows).toEqual([]);
  expect(gap.skipped).toEqual(["Best county: this is the place itself."]);
});

test("nobroadband never gives a people count", () => {
  // Only where the target is ahead: a lead for the place is judged by the margin test alone.
  const rows = compareGap(ds, state, ref("nobroadband")).rows
    .filter((row) => row.target.value! < state.m.nobroadband!.b!.v);
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.why).toBe(BROADBAND_WHY);
    expect(row.entry.estimate).toBeNull();
    expect(row.entry.estimateDisplay).toMatch(/^Gap: \d+\.\d points$/);
  }
});

test("a difference within the margin of error counts nobody", () => {
  const row = compareGap(ds, ds.placeById.get("059")!, ref("own"), ["state"]).rows[0]!;
  expect(row).toMatchObject({ why: WITHIN_WHY, entry: { estimate: null, estimateDisplay: "Gap: 1.7 points" } });
});

test("income and denial give the gap and no people count", () => {
  expect(t("income", "white")).toMatchObject({ estimate: null, estimateDisplay: "Gap in median income: $37,768" });
  expect(t("denial", "white")).toMatchObject({ estimate: null, estimateDisplay: "Gap: 21.8 points" });
});

describe("no people count", () => {
  test("without a base count", () => {
    expect(white(stateWith({ n: undefined }))).toMatchObject({
      why: "No people estimate is given: no base count is published.", entry: { estimate: null },
    });
  });

  test("when a figure is marked care, even with a zero margin", () => {
    expect(white(stateWith({ q: "care", m: 0 }))).toMatchObject({ why: CARE_WHY, entry: { estimate: null } });
  });

  test("when either margin is null or zero", () => {
    for (const m of [null, 0]) {
      expect(white(stateWith({ m }))).toMatchObject({ why: MARGIN_WHY, entry: { estimate: null } });
      const own = state.m.own!;
      const target = { ...state, m: { own: { ...own, w: { ...own.w!, m } } } };
      expect(white(target)).toMatchObject({ why: MARGIN_WHY, entry: { estimate: null } });
    }
  });

  test("when the measure has no direction, and nothing is called already there", () => {
    const row = white(state, { ...ref("own"), better: "" });
    expect(row.entry).toMatchObject({ estimate: null, alreadyThere: false, estimateDisplay: "Gap: 45.4 points" });
    expect(row.why).toContain("does not say which direction is better");
  });
});

test("no row or a withheld current value gives no rows", () => {
  expect(compareGap(ds, { ...state, m: {} }, ref("own"))).toEqual({ rows: [], skipped: [] });
  expect(compareGap(ds, stateWith({ q: "low" }), ref("own")).rows).toEqual([]);
});

test("a missing or withheld target is skipped with a line", () => {
  const denial = compareGap(ds, state, ref("denial"), ["us"]);
  expect(denial.rows).toEqual([]);
  expect(denial.skipped).toEqual(["Black residents nationwide: no figure is published, so it is left out."]);
  const own = state.m.own!;
  const place = { ...state, m: { own: { ...own, w: { ...own.w!, q: "low" as const } } } };
  expect(compareGap(ds, place, ref("own"), ["white"]).skipped)
    .toEqual(["White residents in Wisconsin: Not published for this place, so it is left out."]);
});
