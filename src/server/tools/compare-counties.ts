/** compare_counties: the 72 counties ranked on one measure for Black residents, with why any is left out. */
import { z } from "zod";
import { BEST_COUNTY_MIN_BLACK, bestCounties, rankCounties, type Ranking } from "../../core/compare.js";
import { NOT_AVAILABLE, noFigure, num } from "../../core/format.js";
import { noteCaveats, valuesFor } from "../../core/measures.js";
import type { Cell, EnvelopeValue } from "../../core/types.js";
import { resolveMeasure, type MeasureRef } from "../../data/catalog.js";
import type { Dataset } from "../../data/load.js";
import {
  baseEnvelope, CARE_CAVEAT, dataLine, echo, errorOutput, formatMargin, mdTable, SOURCE_DATA_NOTE, sourceLines,
  sourceRefs,
} from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({
  measure: z.string(),
  sort: z.enum(["asc", "desc"]).optional(),
  minBlack: z.number().int().min(0).optional(),
  onlyReliable: z.boolean().optional(),
  limit: z.number().int().min(1).max(72).optional(),
});

const FLAG_LEGEND = "* Use with caution.";
const SMALL_NOTE = `fewer than ${num(BEST_COUNTY_MIN_BLACK)} Black residents`;
const SMALL_INCLUDED = `Counties with ${SMALL_NOTE} are included because a lower minimum was asked for. `
  + "Their figures rest on few people and should not be quoted as best or worst.";
const DIRECTION = {
  low: "Lower is better for this measure.",
  high: "Higher is better for this measure.",
  "": "The data does not say whether a higher or lower figure is better for this measure.",
} as const;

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

/** Names every county tied for best; tied values are equal, so the first one's display serves all. */
function countyPart(m: MeasureRef, best: EnvelopeValue[]): string {
  const [first] = best;
  if (!first) return "";
  const names = best.map((value) => value.placeName);
  const listed = names.length === 1
    ? `${names[0]} at`
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}, ${names.length === 2 ? "both" : "all"} at`;
  return `; the ${m.better === "low" ? "lowest" : "highest"} reliable county figure is ${listed} ${first.display}`;
}

/** Census county links differ only in the county code, so one pattern line covers them. */
function sourcePagePattern(county: EnvelopeValue | undefined): string {
  if (!county?.source.table || !county.source.url.endsWith(county.placeId)) return "";
  const pattern = county.source.url.slice(0, -county.placeId.length);
  return `Source page for each county: ${pattern}<county code> (list_catalog gives each county's code).`;
}

/** A link cell per value, when published links differ; otherwise the plain "[n]" of its source line. */
function sourceCells(values: EnvelopeValue[], linked: boolean): Map<string, Cell> {
  const refs = sourceRefs(values);
  return new Map(values.map((value, i) => {
    const ref = refs[i]!;
    return [value.placeId, linked ? { t: `source ${ref.slice(1, -1)}`, u: value.source.url } : ref];
  }));
}

type Table = { rows: Ranking[]; cells: Map<string, Cell>; small: ReadonlySet<string> };

function rankingTable({ rows, cells, small }: Table, m: MeasureRef): string {
  return mdTable(
    ["Rank", "County", "Figure", "Margin", "Base", "Flag", "Note", "Source"],
    rows.map((r) => [
      r.rank === null ? "-" : String(r.rank), r.placeName, r.display, formatMargin(r.margin, m.unit),
      r.base === null ? "-" : num(r.base), r.reliability === "care" ? "*" : "",
      r.excludedReason ?? (small.has(r.placeId) ? SMALL_NOTE : ""), cells.get(r.placeId) ?? "-",
    ]),
  );
}

/** How a row's reason reads when counted. A missing row's reason names its county, so it is grouped here. */
function reasonGroup(reason: string, minBlack: number): string {
  if (reason === NOT_AVAILABLE) return "not published for this place";
  if (reason === `fewer than ${num(minBlack)} Black residents`) return `with fewer than ${num(minBlack)} Black residents`;
  return reason === "marked use with caution" ? reason : "with no figure published";
}

/** Ranked first, then each reason counties were left out, with how many. */
function tally(all: Ranking[], minBlack: number): [string, number][] {
  const counts = new Map<string, number>([["Ranked", 0]]);
  for (const { excludedReason } of all) {
    const key = excludedReason === undefined ? "Ranked" : reasonGroup(excludedReason, minBlack);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts];
}

type Count = { total: number; shown: number; counts: [string, number][]; order: "lowest" | "highest" };

function countLine({ total, shown, counts, order }: Count): string {
  const [[, ranked] = ["Ranked", 0], ...excluded] = counts;
  const out = excluded.map(([reason, n]) => `${n} ${reason}`).join(", ");
  return [
    `Showing ${shown} of ${total} counties. Ranked: ${ranked}.`,
    ...(out ? [`Not ranked: ${out}.`] : []),
    `Ranked ${order} figure first; equal figures share a rank and are listed in county name order.`,
    ...(shown < total ? ["Set limit to 72 to list every county."] : []),
  ].join(" ");
}

/** Source notes such as a published margin belong to one county's row, so each names its counties. */
function countyNotes(ds: Dataset, values: EnvelopeValue[]): string[] {
  const places = new Map<string, string[]>();
  for (const value of values) {
    for (const note of noteCaveats(ds, [value])) places.set(note, [...(places.get(note) ?? []), value.placeName]);
  }
  return [...places].map(([note, names]) => (names.length === values.length ? note : `${names.join(", ")}: ${note}`));
}

function caveatsFor(ds: Dataset, values: EnvelopeValue[], rows: Ranking[], minBlack: number): string[] {
  const flagged = rows.some((r) => r.reliability === "care");
  return [
    ...countyNotes(ds, values),
    minBlack < BEST_COUNTY_MIN_BLACK
      ? SMALL_INCLUDED
      : `Counties with fewer than ${num(minBlack)} Black residents are not ranked.`,
    ...(flagged ? [FLAG_LEGEND, CARE_CAVEAT] : []),
  ];
}

/**
 * Every county the headline names is cited, shown in the table or not. The state goes first, so its source is [1].
 */
function citedValues(ds: Dataset, m: MeasureRef, rows: Ranking[], best: EnvelopeValue[]) {
  const state = blackValue(ds, "state", m);
  const shown = rows.flatMap((r) => blackValue(ds, r.placeId, m) ?? []);
  const unshown = best.filter((value) => !rows.some((r) => r.placeId === value.placeId));
  const counties = [...shown, ...unshown];
  const values = [...(state ? [state] : []), ...counties];
  const linked = m.kind === "published" && new Set(values.map((v) => v.source.url)).size > 1;
  return { state, counties, unshown, values, linked };
}

/** The pattern line or the unshown headline counties' own links, then the numbered source lines. */
function sourceBlock({ counties, unshown, values, linked }: ReturnType<typeof citedValues>): string {
  const cells = sourceCells(values, linked);
  const named = linked ? unshown.map((value) => {
    const cell = cells.get(value.placeId);
    return typeof cell === "object" ? `${value.placeName} (named above): [${cell.t}](${cell.u})` : "";
  }) : [];
  return [sourcePagePattern(counties[0]), ...named, ...sourceLines(values)].filter((line) => line !== "").join("\n");
}

export const compareCounties: ToolDef<typeof inputSchema> = {
  name: "compare_counties",
  title: "Compare counties",
  description: "Ranks Wisconsin counties on one measure for Black residents, leaving out counties with fewer than "
    + "1,000 Black residents unless told otherwise. The answer counts the counties left out, by reason. Pass a measure "
    + `id or name; limit (up to 72) sets how many counties are listed. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  view: "county-compare",
  run(ds, { measure, sort, minBlack = BEST_COUNTY_MIN_BLACK, onlyReliable = false, limit = 15 }) {
    const query = { measure, sort, minBlack, onlyReliable, limit };
    const found = resolveMeasure(ds, measure);
    if (!found.ok) return errorOutput(ds, query, `No measure matches ${echo(measure)}.`, found.candidates);
    const m = found.value;

    const all = rankCounties(ds, m, { sort, minBlack, onlyReliable });
    const rows = all.slice(0, limit);
    const best = bestCounties(ds, m).map((b) => b.value);
    const cited = citedValues(ds, m, rows, best);
    const small = new Set(all.filter((r) => r.rank !== null
      && (ds.placeById.get(r.placeId)?.black ?? 0) < BEST_COUNTY_MIN_BLACK).map((r) => r.placeId));
    const headline = `${statePart(m, cited.state)}${countyPart(m, best)}.`;
    const order = (sort ?? (m.better === "low" ? "asc" : "desc")) === "asc" ? "lowest" : "highest";
    const counts = tally(all, minBlack);
    const count = countLine({ total: all.length, shown: rows.length, counts, order });
    const notes = [DIRECTION[m.better], ...caveatsFor(ds, cited.counties, rows, minBlack)];
    const blocks = [
      headline,
      count,
      rankingTable({ rows, cells: sourceCells(cited.values, cited.linked), small }, m),
      sourceBlock(cited),
      notes.join("\n"),
      dataLine(ds),
    ];
    const tables = [{
      title: "Counties ranked and not ranked", heads: ["Status", "Counties"],
      rows: counts.map(([status, n]) => [status, String(n)]),
    }];
    return {
      text: blocks.filter((block) => block !== "").join("\n\n"),
      // The count line is already near the top of the text, so only the envelope repeats it as a caveat.
      envelope: {
        ...baseEnvelope(ds, "county-compare", query),
        headline, values: cited.values, rankings: rows, tables, caveats: [count, ...notes],
      },
    };
  },
};
