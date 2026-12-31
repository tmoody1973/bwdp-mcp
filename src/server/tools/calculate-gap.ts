/** calculate_gap: how far the Black-resident figure is from other groups' current figures. Never a forecast. */
import { z } from "zod";
import { compareGap, GAP_NOTE, TARGET_KEYS, type Gap, type GapRow } from "../../core/gap.js";
import { noFigure, points } from "../../core/format.js";
import { noteCaveats, untabledCaveats } from "../../core/measures.js";
import type { EnvelopeValue, ToolOutput } from "../../core/types.js";
import { resolveMeasure, resolvePlace, type MeasureRef } from "../../data/catalog.js";
import type { Dataset, Place } from "../../data/load.js";
import {
  baseEnvelope, CARE_CAVEAT, dataLine, echo, errorOutput, figureTable, formatMargin, mdTable,
  SOURCE_DATA_NOTE, sourceLines,
} from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({
  measure: z.string(),
  place: z.string().optional(),
  targets: z.array(z.enum(TARGET_KEYS)).optional(),
});

const BEST_COUNTY_CAVEAT = "Counties with fewer than 1,000 Black residents are not used as the best county.";
const UNSUPPORTED = "calculate_gap works for the 10 Census and home-loan measures. Use get_measure for this one.";

const caution = (value: EnvelopeValue): string => (value.reliability === "care" ? " (use with caution)" : "");

/** A rate's margin is in percentage points; other units print as they do in the figures table. */
const marginText = ({ margin, unit }: EnvelopeValue): string =>
  margin !== null && unit === "rate" ? points(margin).replace(/^\+/, "") : formatMargin(margin, unit);

/** With no row there is nothing to compare: say which of the three reasons it is. */
function emptyHeadline(m: MeasureRef, place: Place, current: EnvelopeValue | undefined): string {
  if (!current) return noFigure(m.title, place.name);
  const subject = `${m.title} for Black residents in ${place.name}`;
  return current.value === null
    ? `${subject}: Not published for this place, so no gap can be calculated.`
    : `No comparison figure is available for ${subject}.`;
}

/** A place on the better side has no target to reach: say which way the difference runs and how sure it is. */
function aheadHeadline(m: MeasureRef, place: Place, current: EnvelopeValue, row: GapRow): string {
  const { entry, target, difference, untested } = row;
  const direction = m.better === "low" ? "lower" : "higher";
  return `${m.title} for Black residents in ${place.name} is ${current.display}${caution(current)}, `
    + `${difference} ${direction} than the comparison figure "${entry.label}" (${entry.display}, `
    + `margin of error ${marginText(target)}${target.reliability === "care" ? ", use with caution" : ""}). `
    + `${direction === "lower" ? "Lower" : "Higher"} is better for this measure, so ${place.name} is on the better side. `
    + untested;
}

/** One word for the other figure, in the headline and the table head alike. */
const comparisonWord = (rows: GapRow[]): string => (rows.some((row) => row.ahead) ? "comparison figure" : "target");

function headlineFor(ds: Dataset, m: MeasureRef, place: Place, { current, rows }: Gap): string {
  if (!current || rows.length === 0) return emptyHeadline(m, place, current);
  // A row that is behind leads: "on the better side" is said only when no row is behind.
  const first = rows.find((row) => !row.entry.alreadyThere && !row.ahead) ?? rows.find((row) => !row.entry.alreadyThere);
  if (!first) {
    const flagged = [current, ...rows.map((row) => row.target)].some((v) => v.reliability === "care");
    return `Black residents in ${place.name} are already at or past every comparison figure shown for ${m.title}.`
      + (flagged ? " Use with caution: a figure here carries that flag." : "");
  }
  const { entry, target } = first;
  if (first.ahead) return aheadHeadline(m, place, current, first);
  const goal = ds.measureById.get(m.id)?.goal;
  const word = comparisonWord(rows);
  if (entry.estimate !== null && goal) {
    return `${place.name}: ${entry.estimateDisplay} ${goal} would bring the Black rate (${current.display}) `
      + `to the ${word} "${entry.label}" (${entry.display}, margin of error ${marginText(target)}).`;
  }
  return `${m.title} for Black residents in ${place.name} is ${current.display}${caution(current)}; `
    + `the ${word} "${entry.label}" is ${entry.display} (margin of error ${marginText(target)}`
    + `${target.reliability === "care" ? ", use with caution" : ""}). ${entry.estimateDisplay}.`;
}

/** Says in plain words what a people count is, so it is not read as a published figure. */
function methodNote(ds: Dataset, m: MeasureRef, current: EnvelopeValue, rows: GapRow[]): string[] {
  if (rows.every((row) => row.entry.estimate === null)) return [];
  const of = ds.measureById.get(m.id)?.of ?? "residents";
  return [`Each people count is the base count (${current.base!.toLocaleString("en-US")} ${of}) times the `
    + "difference between the two current rates, rounded to the nearest whole number. It is arithmetic on "
    + "published figures, not a published figure."];
}

/** Each reason once; in the text it names its targets when it does not cover them all. */
function reasons(rows: GapRow[]): Array<{ why: string; line: string }> {
  return [...new Set(rows.flatMap((row) => [row.why ?? [], row.untested ?? []].flat()))].map((why) => {
    const labels = rows.filter((row) => row.why === why || row.untested === why).map((row) => row.entry.label);
    return { why, line: labels.length === rows.length ? why : `${why} Applies to: ${labels.join("; ")}.` };
  });
}

type Notes = { caveats: string[]; lines: string[] };

/** `lines` is what the text prints and `caveats` what the envelope carries; they differ only in the reasons. */
function notesFor(ds: Dataset, m: MeasureRef, { current, rows, skipped }: Gap, values: EnvelopeValue[]): Notes {
  const why = reasons(rows);
  const before = rows.length > 0 ? [GAP_NOTE, ...methodNote(ds, m, current!, rows), BEST_COUNTY_CAVEAT] : [];
  const after = [
    ...skipped,
    ...(values.some((v) => v.reliability === "care") ? [CARE_CAVEAT] : []),
    ...untabledCaveats(ds, values),
    ...noteCaveats(ds, values),
  ];
  return {
    caveats: [...before, ...why.map((r) => r.why), ...after],
    lines: [...before, ...why.map((r) => r.line), ...after],
  };
}

function targetsTable(rows: GapRow[]): string[] {
  if (rows.length === 0) return [];
  const heads = rows.some((row) => row.ahead)
    ? ["Comparison figure", "Their figure", "Margin", "Difference"] : ["Target", "Their figure", "Margin", "Gap"];
  return [mdTable(
    heads,
    rows.map(({ entry, target }) => [entry.label, entry.display, marginText(target), entry.estimateDisplay]),
  ), ""];
}

/** The best county can share a source number with the state, whose link is the one printed: give its own. */
function bestCountyLink(rows: GapRow[]): string[] {
  const best = rows.find((row) => row.entry.label.startsWith("Best county: "));
  return best ? [`Best county source page: ${best.target.source.url}`] : [];
}

function answer(
  ds: Dataset, query: z.infer<typeof inputSchema>, m: MeasureRef, place: Place,
): ToolOutput {
  const gap = compareGap(ds, place, m, query.targets);
  const { current, rows } = gap;
  const values = current ? [current, ...rows.map((row) => row.target)] : [];
  const headline = headlineFor(ds, m, place, gap);
  const { caveats, lines } = notesFor(ds, m, gap, values);
  const figures = values.length === 0 ? []
    : [figureTable(values), "", ...sourceLines(values), ...bestCountyLink(rows)];
  const text = [headline, "", ...targetsTable(rows), ...figures, ...lines, dataLine(ds)].join("\n");
  const envelope = {
    ...baseEnvelope(ds, "gap-calculator", query), headline, values, caveats,
    targets: rows.map((row) => row.entry),
  };
  return { text, envelope };
}

export const calculateGap: ToolDef<typeof inputSchema> = {
  name: "calculate_gap",
  title: "What would it take",
  description: "Counts how many more Black residents or households would need to reach a target group's current "
    + "rate, as a point-in-time figure, never a forecast. Works for the 10 Census and home-loan measures; income, "
    + "loan denial, broadband, unreliable figures and differences within the margin of error get the difference only. Pass measure and place ids or names. "
    + SOURCE_DATA_NOTE,
  inputSchema,
  run(ds, query) {
    const measure = resolveMeasure(ds, query.measure);
    if (!measure.ok) {
      return errorOutput(ds, query, `No measure matches ${echo(query.measure)}.`, measure.candidates);
    }
    if (measure.value.kind !== "place") return errorOutput(ds, query, UNSUPPORTED);
    const wanted = query.place ?? "state";
    const place = resolvePlace(ds, wanted);
    if (!place.ok) return errorOutput(ds, query, `No place matches ${echo(wanted)}.`, place.candidates);
    return answer(ds, query, measure.value, place.value);
  },
};
