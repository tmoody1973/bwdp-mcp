import { describe, expect, test } from "vitest";
import { compareGap, gapTargets, type TargetKey } from "../../src/core/gap.js";
import { resolveMeasure } from "../../src/data/catalog.js";
import type { Place } from "../../src/data/load.js";
import { ds } from "../helpers/ds.js";

const state = ds.placeById.get("state")!;
const ref = (s: string) => { const r = resolveMeasure(ds, s); if (!r.ok) throw new Error(s); return r.value; };
const t = (m: string, k: TargetKey) => gapTargets(ds, state, ref(m), [k])[0]!;

const CARE_WHY = "No people estimate is given: one of the figures is marked use with caution.";
const MARGIN_WHY = "No people estimate is given: the source gives no usable margin of error for this figure.";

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

test("a target that is worse is already there", () => {
  const all = gapTargets(ds, ds.placeById.get("025")!, ref("childpov"));
  expect(all.find((x) => x.label.startsWith("Best county")))
    .toMatchObject({ estimate: null, alreadyThere: true, estimateDisplay: "Already there" });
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

  test("when the current margin is null or zero", () => {
    for (const m of [null, 0]) {
      expect(white(stateWith({ m }))).toMatchObject({ why: MARGIN_WHY, entry: { estimate: null } });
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
