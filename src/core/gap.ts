/**
 * "What would it take": one place's Black-resident figure beside other groups' current figures.
 * The only arithmetic is target minus current and, where allowed, base times that difference.
 */
import type { MeasureRef } from "../data/catalog.js";
import type { Dataset, Place } from "../data/load.js";
import { testChange } from "./change.js";
import { bestCounty, isBetter } from "./compare.js";
import { NOT_AVAILABLE, num, usd } from "./format.js";
import { valuesFor } from "./measures.js";
import type { Envelope, EnvelopeValue, Group } from "./types.js";

export const TARGET_KEYS = ["best_county", "state", "us", "everyone", "white"] as const;
export type TargetKey = (typeof TARGET_KEYS)[number];
export const GAP_NOTE = "This shows counts at a point in time. It is not a forecast.";

type Target = NonNullable<Envelope["targets"]>[number];
/**
 * `why` says why a target that is not already there carries no people estimate. On an `ahead` row (the place is on
 * the better side, but not by a tested margin) `difference` is its size and `untested` says why it is not certain.
 */
export type GapRow = {
  target: EnvelopeValue; entry: Target; why?: string; ahead?: true; difference?: string; untested?: string;
};
export type Gap = { current?: EnvelopeValue; rows: GapRow[]; skipped: string[] };

const NO_PEOPLE = "No people estimate is given: ";
const WHY = {
  usd: `${NO_PEOPLE}this measure is a dollar amount, not a count of people.`,
  denial: `${NO_PEOPLE}the base counts loan applications, not people.`,
  base: `${NO_PEOPLE}no base count is published.`,
  care: `${NO_PEOPLE}one of the figures is marked use with caution.`,
  broadband: `${NO_PEOPLE}the site labels this measure's base as households, but the published base count `
    + "does not match the number of Black households.",
  within: `${NO_PEOPLE}the difference is within the margin of error.`,
  margin: `${NO_PEOPLE}the source gives no usable margin of error for one of the figures.`,
  direction: `${NO_PEOPLE}the data does not say which direction is better, so only the difference is shown.`,
};

/** `line`, when set, is the whole sentence printed for a skipped target. */
type Found = { label: string; value?: EnvelopeValue; missing?: string; line?: string };

const NO_FIGURE = "no figure is published";

function findTarget(ds: Dataset, place: Place, m: MeasureRef, key: TargetKey): Found {
  const figure = (at: Place, group: Group) => valuesFor(ds, at, m, [group])[0];
  const statewide = ds.placeById.get("state")!;
  switch (key) {
    case "best_county": {
      const best = bestCounty(ds, m);
      if (best?.place.id === place.id) return { label: "Best county", line: "Best county: this is the place itself." };
      if (best) return { label: `Best county: ${best.place.name}`, value: best.value };
      const missing = m.better === "" ? "the data does not say which direction is better"
        : "no county has a reliable figure and at least 1,000 Black residents";
      return { label: "Best county", missing };
    }
    case "state":
      return place.id === "state"
        ? { label: "Black residents statewide", missing: "this is the place itself" }
        : { label: "Black residents statewide", value: figure(statewide, "black") };
    case "us":
      return { label: "Black residents nationwide", value: figure(statewide, "us") };
    case "everyone":
      return { label: `Everyone in ${place.name}`, value: figure(place, "all") };
    case "white":
      return { label: `White residents in ${place.name}`, value: figure(place, "white") };
  }
}

const UNTESTED = {
  within: "The difference is within the margin of error.",
  margin: "The difference could not be tested: the source gives no usable margin of error for one of the figures.",
};

type Estimate = Pick<Target, "estimate" | "estimateDisplay" | "alreadyThere">
  & Pick<GapRow, "why" | "ahead" | "difference" | "untested">;

/**
 * First match wins. Both values are real numbers: the callers have dropped withheld ones.
 * "Already there" and a people count both need a difference that passes the change-over-time test.
 */
function estimateFor(m: MeasureRef, current: EnvelopeValue, target: EnvelopeValue): Estimate {
  const now = current.value!;
  const then = target.value!;
  // null when a margin is missing or zero.
  const { significant } = testChange({ v: then, m: target.margin }, { v: now, m: current.margin });
  // With no direction on the measure, neither figure can be behind the other.
  const behind = isBetter(then, now, m.better);
  if (m.better !== "" && !behind && significant) {
    return { estimate: null, estimateDisplay: "Already there", alreadyThere: true };
  }
  const difference = Math.abs(then - now);
  const size = current.unit === "usd" ? usd(difference) : `${(difference * 100).toFixed(1)} points`;
  const gap = current.unit === "usd" ? `Gap in median income: ${size}` : `Gap: ${size}`;
  const none = (why: string): Estimate => ({ estimate: null, estimateDisplay: gap, alreadyThere: false, why });
  const untested = significant === null ? WHY.margin : WHY.within;
  if (m.better === "") return none(current.unit === "usd" ? WHY.usd : WHY.direction);
  if (isBetter(now, then, m.better)) {
    // Significant and ahead has already returned "Already there".
    return {
      estimate: null, estimateDisplay: `Ahead by ${size}`, alreadyThere: false, ahead: true, difference: size,
      untested: significant === null ? UNTESTED.margin : UNTESTED.within,
      ...(m.id === "denial" ? { why: WHY.denial } : {}),
    };
  }
  if (m.id === "denial") {
    return { ...none(WHY.denial), ...(significant === null ? { untested: UNTESTED.margin } : {}) };
  }
  if (!behind) return none(untested);
  if (current.unit === "usd") return none(WHY.usd);
  if (m.id === "nobroadband") return none(WHY.broadband);
  if (current.base === null) return none(WHY.base);
  if (current.reliability === "care" || target.reliability === "care") return none(WHY.care);
  if (!significant) return none(untested);
  const estimate = Math.round(current.base * difference);
  return { estimate, estimateDisplay: num(estimate), alreadyThere: false };
}

/** Rows come in the fixed target order; no targets means all. With no usable current figure there are none. */
export function compareGap(
  ds: Dataset, place: Place, m: MeasureRef, targets?: readonly TargetKey[],
): Gap {
  const current = valuesFor(ds, place, m, ["black"])[0];
  const gap: Gap = { ...(current ? { current } : {}), rows: [], skipped: [] };
  if (!current || current.value === null) return gap;
  // The state is its own "statewide" figure: say so only when it was asked for by name.
  const wanted = targets?.length ? TARGET_KEYS.filter((key) => targets.includes(key))
    : TARGET_KEYS.filter((key) => key !== "state" || place.id !== "state");
  const found = wanted.map((key) => findTarget(ds, place, m, key));
  const rows = found.flatMap(({ label, value }): GapRow[] => {
    if (!value || value.value === null) return [];
    const { estimate, estimateDisplay, alreadyThere, ...notes } = estimateFor(m, current, value);
    const entry = { label, display: value.display, estimate, estimateDisplay, alreadyThere };
    return [{ target: value, entry, ...notes }];
  });
  const skipped = found.flatMap(({ label, value, missing, line }) => {
    if (value && value.value !== null) return [];
    if (line) return [line];
    const reason = missing ?? (value ? NOT_AVAILABLE : NO_FIGURE);
    return [`${label}: ${reason}, so it is left out.`];
  });
  return { current, rows, skipped };
}

export function gapTargets(
  ds: Dataset, place: Place, m: MeasureRef, targets?: TargetKey[],
): NonNullable<Envelope["targets"]> {
  return compareGap(ds, place, m, targets).rows.map((row) => row.entry);
}
