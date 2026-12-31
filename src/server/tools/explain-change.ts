/** explain_change: did one measure in one place change since the prior period, beyond the margin of error? */
import { z } from "zod";
import { formatDelta, testChange } from "../../core/change.js";
import { noFigure } from "../../core/format.js";
import { noteCaveats, valuesFor } from "../../core/measures.js";
import type { Envelope, EnvelopeValue } from "../../core/types.js";
import { resolveMeasure, resolvePlace, type MeasureRef } from "../../data/catalog.js";
import type { Dataset, Place } from "../../data/load.js";
import {
  baseEnvelope, CARE_CAVEAT, dataLine, echo, errorOutput, figureTable, formatMargin, SOURCE_DATA_NOTE, sourceLines,
} from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({ measure: z.string(), place: z.string() });

type Change = NonNullable<Envelope["change"]>;

function verdictFor(significant: boolean | null): string {
  if (significant === null) return "not tested, because the source gives no margin of error";
  return significant ? "a real change" : "within the margin of error, so not a reliable change";
}

/** No change when either figure is absent or withheld. */
function changeBetween(prior: EnvelopeValue | undefined, now: EnvelopeValue | undefined): Change | undefined {
  if (!prior || !now || prior.value === null || now.value === null) return undefined;
  const result = testChange({ v: now.value, m: now.margin }, { v: prior.value, m: prior.margin });
  return { ...result, deltaDisplay: formatDelta(result.delta, now.unit), verdict: verdictFor(result.significant) };
}

const periodOf = ({ source, reliability }: EnvelopeValue): string =>
  `(${source.period}${reliability === "care" ? ", use with caution" : ""})`;

function headlineFor(measure: MeasureRef, place: Place, values: EnvelopeValue[], change?: Change): string {
  const prior = values.find((v) => v.group === "prior");
  const now = values.find((v) => v.group === "black");
  if (!now) return noFigure(measure.title, place.name);
  const subject = `${measure.title} for Black residents in ${place.name}`;
  if (values.some((v) => v.value === null)) {
    return `${subject}: The figure is not published for this place, so no change can be shown.`;
  }
  if (!prior || !change) {
    return `${subject} is ${now.display} ${periodOf(now)}. No earlier figure is published, so no change can be shown.`;
  }
  return `${subject} went from ${prior.display} ${periodOf(prior)} to ${now.display} ${periodOf(now)}: `
    + `${change.deltaDisplay}, ${change.verdict}.`;
}

function answer(ds: Dataset, query: Record<string, unknown>, measure: MeasureRef, place: Place) {
  const values = valuesFor(ds, place, measure, ["prior", "black"]);
  const change = changeBetween(values.find((v) => v.group === "prior"), values.find((v) => v.group === "black"));
  const headline = headlineFor(measure, place, values, change);
  const caveats = [
    ...noteCaveats(ds, values),
    ...(values.some((v) => v.reliability === "care") ? [CARE_CAVEAT] : []),
  ];
  const unit = values[0]?.unit;
  const blocks = [
    headline,
    values.length > 0 ? figureTable(values) : "",
    change && unit ? `Combined margin of error: ${formatMargin(change.combinedMargin, unit)}` : "",
    sourceLines(values).join("\n"),
    caveats.join("\n"),
    dataLine(ds),
  ];
  return {
    text: blocks.filter((block) => block !== "").join("\n\n"),
    envelope: { ...baseEnvelope(ds, "brief", query), headline, values, caveats, ...(change ? { change } : {}) },
  };
}

export const explainChange: ToolDef<typeof inputSchema> = {
  name: "explain_change",
  title: "Explain a change over time",
  description: "Compares the current and prior published figure for one measure in one place and says whether the "
    + "difference is larger than the margin of error. Covers Black residents. Pass measure and place ids or names. "
    + SOURCE_DATA_NOTE,
  inputSchema,
  run(ds, query) {
    const measure = resolveMeasure(ds, query.measure);
    if (!measure.ok) {
      return errorOutput(ds, query, `No measure matches ${echo(query.measure)}.`, measure.candidates);
    }
    const place = resolvePlace(ds, query.place);
    if (!place.ok) return errorOutput(ds, query, `No place matches ${echo(query.place)}.`, place.candidates);
    return answer(ds, query, measure.value, place.value);
  },
};
