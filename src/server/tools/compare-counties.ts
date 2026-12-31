/** compare_counties: the 72 counties ranked on one measure for Black residents, with why any is left out. */
import { z } from "zod";
import { BEST_COUNTY_MIN_BLACK, bestCounty, rankCounties, type Ranking } from "../../core/compare.js";
import { noFigure, num } from "../../core/format.js";
import { noteCaveats, valuesFor } from "../../core/measures.js";
import type { Cell, EnvelopeValue } from "../../core/types.js";
import { resolveMeasure, type MeasureRef } from "../../data/catalog.js";
import type { Dataset } from "../../data/load.js";
import {
  baseEnvelope, CARE_CAVEAT, dataLine, echo, errorOutput, formatMargin, mdTable, SOURCE_DATA_NOTE, sourceLines,
} from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({
  measure: z.string(),
  sort: z.enum(["asc", "desc"]).optional(),
  minBlack: z.number().int().min(0).optional(),
  onlyReliable: z.boolean().optional(),
  limit: z.number().int().min(1).max(72).optional(),
  flagUnreliable: z.boolean().optional(),
});

const FLAG_LEGEND = "* Use with caution.";

const blackValue = (ds: Dataset, placeId: string, m: MeasureRef): EnvelopeValue | undefined => {
  const place = ds.placeById.get(placeId);
  return place && valuesFor(ds, place, m, ["black"])[0];
};

function statePart(m: MeasureRef, state: EnvelopeValue | undefined): string {
  if (!state) return noFigure(m.title, "Wisconsin").replace(/\.$/, "");
  if (state.value === null) return `${m.title} for Black residents statewide: ${state.display}`;
  const caution = state.reliability === "care" ? " (use with caution)" : "";
  return `${m.title} for Black residents is ${state.display} statewide${caution}`;
}

function headlineFor(ds: Dataset, m: MeasureRef, state: EnvelopeValue | undefined): string {
  const best = bestCounty(ds, m);
  const county = best
    ? `; the ${m.better === "low" ? "lowest" : "highest"} reliable county figure is `
      + `${best.place.name} at ${best.value.display}`
    : "";
  return `${statePart(m, state)}${county}.`;
}

/**
 * The [n] that sourceLines(values) prints for each value's source. A source starts where adding a value
 * adds a line; a value belongs to the source it shares a single line with.
 */
function sourceNumbers(values: EnvelopeValue[]): (value: EnvelopeValue) => number {
  const firsts = values.filter((_, i) =>
    sourceLines(values.slice(0, i + 1)).length > sourceLines(values.slice(0, i)).length);
  return (value) => firsts.findIndex((first) => sourceLines([first, value]).length === 1) + 1;
}

/** Census county links differ only in the county code, so one pattern line covers them. */
function sourcePagePattern(county: EnvelopeValue | undefined): string {
  if (!county?.source.table || !county.source.url.endsWith(county.placeId)) return "";
  const pattern = county.source.url.slice(0, -county.placeId.length);
  return `Source page for each county: ${pattern}<county code> (list_catalog gives each county's code).`;
}

type Table = { rows: Ranking[]; values: EnvelopeValue[]; flag: boolean; linkRows: boolean };

function rankingTable({ rows, values, flag, linkRows }: Table, m: MeasureRef): string {
  const numberOf = sourceNumbers(values);
  const cited = new Map(values.map((value) => [value.placeId, value]));
  const sourceCell = (placeId: string): Cell => {
    const value = cited.get(placeId);
    if (!value) return "-";
    return linkRows ? { t: `source ${numberOf(value)}`, u: value.source.url } : `[${numberOf(value)}]`;
  };
  return mdTable(
    ["Rank", "County", "Figure", "Margin", "Base", "Flag", "Note", "Source"],
    rows.map((r) => [
      r.rank === null ? "-" : String(r.rank), r.placeName, r.display, formatMargin(r.margin, m.unit),
      r.base === null ? "-" : num(r.base), flag && r.reliability === "care" ? "*" : "",
      r.excludedReason ?? "", sourceCell(r.placeId),
    ]),
  );
}

function countLine(all: Ranking[], shown: number, m: MeasureRef, sort: "asc" | "desc" | undefined): string {
  const ranked = all.filter((r) => r.rank !== null).length;
  const order = (sort ?? (m.better === "low" ? "asc" : "desc")) === "asc" ? "lowest" : "highest";
  const more = shown < all.length ? " Set limit to 72 to list every county." : "";
  return `Showing ${shown} of ${all.length} counties (${ranked} ranked, ${all.length - ranked} not ranked). `
    + `Ranked ${order} figure first; equal figures are in county name order.${more}`;
}

/** Source notes such as a published margin belong to one county's row, so each names its counties. */
function countyNotes(ds: Dataset, values: EnvelopeValue[]): string[] {
  const places = new Map<string, string[]>();
  for (const value of values) {
    for (const note of noteCaveats(ds, [value])) places.set(note, [...(places.get(note) ?? []), value.placeName]);
  }
  return [...places].map(([note, names]) => (names.length === values.length ? note : `${names.join(", ")}: ${note}`));
}

type Caveats = { values: EnvelopeValue[]; rows: Ranking[]; flag: boolean; minBlack: number; hasBest: boolean };

function caveatsFor(ds: Dataset, { values, rows, flag, minBlack, hasBest }: Caveats): string[] {
  const flagged = flag && rows.some((r) => r.reliability === "care");
  const saysCaution = flagged || rows.some((r) => r.excludedReason === "marked use with caution");
  const floor = minBlack >= BEST_COUNTY_MIN_BLACK
    ? [`Counties with fewer than ${num(minBlack)} Black residents are not ranked.`]
    : hasBest
      ? [`The headline county figure still considers only counties with at least ${num(BEST_COUNTY_MIN_BLACK)} Black residents.`]
      : [];
  return [
    ...countyNotes(ds, values),
    ...floor,
    ...(flagged ? [FLAG_LEGEND] : []),
    ...(saysCaution ? [CARE_CAVEAT] : []),
  ];
}

export const compareCounties: ToolDef<typeof inputSchema> = {
  name: "compare_counties",
  title: "Compare counties",
  description: "Ranks Wisconsin counties on one measure for Black residents, leaving out counties with fewer than "
    + "1,000 Black residents unless told otherwise. Each county left out is listed with the reason. Pass a measure "
    + `id or name; limit (up to 72) sets how many counties are listed. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  run(ds, input) {
    const { measure, sort, minBlack = BEST_COUNTY_MIN_BLACK, onlyReliable = false, limit = 15 } = input;
    const flag = input.flagUnreliable ?? true;
    const query = { measure, sort, minBlack, onlyReliable, limit, flagUnreliable: flag };
    const found = resolveMeasure(ds, measure);
    if (!found.ok) return errorOutput(ds, query, `No measure matches ${echo(measure)}.`, found.candidates);
    const m = found.value;

    const all = rankCounties(ds, m, { sort, minBlack, onlyReliable });
    const rows = all.slice(0, limit);
    const state = blackValue(ds, "state", m);
    const counties = rows.flatMap((r) => blackValue(ds, r.placeId, m) ?? []);
    // The state goes first, so its source is [1] in the table and in the source lines alike.
    const values = [...(state ? [state] : []), ...counties];
    const published = m.kind === "published" && new Set(counties.map((v) => v.source.url)).size > 1;
    const headline = headlineFor(ds, m, state);
    const caveats = caveatsFor(ds, { values: counties, rows, flag, minBlack, hasBest: bestCounty(ds, m) !== null });
    const blocks = [
      headline,
      countLine(all, rows.length, m, sort),
      rankingTable({ rows, values, flag, linkRows: published }, m),
      [sourcePagePattern(counties[0]), ...sourceLines(values)].filter((line) => line !== "").join("\n"),
      caveats.join("\n"),
      dataLine(ds),
    ];
    return {
      text: blocks.filter((block) => block !== "").join("\n\n"),
      envelope: { ...baseEnvelope(ds, "county-compare", query), headline, values, rankings: rows, caveats },
    };
  },
};
