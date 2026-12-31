/** Rank Wisconsin's counties on one measure for Black residents. It orders stored values and computes nothing. */
import type { MeasureRef } from "../data/catalog.js";
import type { Dataset, Place } from "../data/load.js";
import { NOT_AVAILABLE, noFigure, num } from "./format.js";
import { valuesFor } from "./measures.js";
import type { Envelope, EnvelopeValue } from "./types.js";

export type Ranking = NonNullable<Envelope["rankings"]>[number];
export type RankOptions = { sort?: "asc" | "desc"; minBlack: number; onlyReliable: boolean };

/** The site's floor for calling a county "best". */
export const BEST_COUNTY_MIN_BLACK = 1000;

type County = { place: Place; value: EnvelopeValue | undefined };

export function isBetter(a: number, b: number, better: "high" | "low" | ""): boolean {
  if (better === "high") return a > b;
  return better === "low" && a < b;
}

/** The 72 counties by name, each with its Black-resident figure when there is one. */
function countiesByName(ds: Dataset, m: MeasureRef): County[] {
  return ds.bwdp.places
    .filter((place) => place.id !== "state")
    .sort((a, b) => a.name.localeCompare(b.name, "en"))
    .map((place) => ({ place, value: valuesFor(ds, place, m, ["black"])[0] }));
}

function excludedReason({ place, value }: County, m: MeasureRef, opts: RankOptions): string | undefined {
  if (!value) return noFigure(m.title, place.name);
  if (value.reliability === "low") return NOT_AVAILABLE;
  if (place.black < opts.minBlack) return `fewer than ${num(opts.minBlack)} Black residents`;
  if (opts.onlyReliable && value.reliability === "care") return "marked use with caution";
  return undefined;
}

/** A withheld figure carries no number at all, so it cannot sort or print as a zero. */
function toRanking({ place, value }: County): Omit<Ranking, "rank"> {
  const shown = value && value.reliability !== "low" ? value : undefined;
  return {
    placeId: place.id, placeName: place.name,
    display: value?.display ?? "-", value: shown?.value ?? null,
    margin: shown?.margin ?? null, reliability: value?.reliability ?? "none", base: shown?.base ?? null,
  };
}

/** Ranked counties first (best first; equal values share a rank, by name), then the rest by name with the reason. */
export function rankCounties(ds: Dataset, m: MeasureRef, opts: RankOptions): Ranking[] {
  const counties = countiesByName(ds, m).map((county) => ({ county, reason: excludedReason(county, m, opts) }));
  // With no direction on the measure, the largest figure comes first.
  const sign = (opts.sort ?? (m.better === "low" ? "asc" : "desc")) === "asc" ? 1 : -1;
  const ranked = counties
    .filter(({ reason }) => reason === undefined)
    .map(({ county }) => toRanking(county))
    .sort((a, b) => sign * (a.value! - b.value!)) // stable, so equal values keep name order
    // The rank is the position of the first equal value, so ties read 1, 1, 3.
    .map((row, _, sorted) => ({ rank: sorted.findIndex((other) => other.value === row.value) + 1, ...row }));
  const excluded = counties.flatMap(({ county, reason }) =>
    (reason === undefined ? [] : [{ rank: null, ...toRanking(county), excludedReason: reason }]));
  return [...ranked, ...excluded];
}

type Best = { place: Place; value: EnvelopeValue };

/** Every county tied for best, by name, under the site's rule: 1,000 Black residents and reliability "ok". */
export function bestCounties(ds: Dataset, m: MeasureRef): Best[] {
  let best: Best[] = [];
  if (m.better === "") return best;
  for (const { place, value } of countiesByName(ds, m)) {
    if (!value || value.value === null || value.reliability !== "ok" || place.black < BEST_COUNTY_MIN_BLACK) continue;
    const top = best[0]?.value.value;
    if (top == null || isBetter(value.value, top, m.better)) best = [{ place, value }];
    else if (value.value === top) best = [...best, { place, value }];
  }
  return best;
}

export function bestCounty(ds: Dataset, m: MeasureRef): Best | null {
  return bestCounties(ds, m)[0] ?? null;
}
