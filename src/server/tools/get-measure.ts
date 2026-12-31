/** get_measure: the published figures for some measures in some places. */
import { z } from "zod";
import { noFigure } from "../../core/format.js";
import { ALL_GROUPS, noteCaveats, valuesFor } from "../../core/measures.js";
import type { EnvelopeValue, Group } from "../../core/types.js";
import { resolveMeasure, resolvePlaces, type MeasureRef } from "../../data/catalog.js";
import type { Dataset, Place } from "../../data/load.js";
import {
  baseEnvelope, dataLine, errorOutput, figureTable, GROUP_LABELS, SOURCE_DATA_NOTE, sourceLines,
} from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({
  measures: z.array(z.string()).min(1).max(5),
  places: z.array(z.string()).min(1).max(5),
  groups: z.array(z.enum(["black", "prior", "all", "hispanic", "asian", "white", "us"])).optional(),
});

const CARE_CAVEAT = 'Figures marked "use with caution" have wide margins of error.';

type Pair = { measure: MeasureRef; place: Place; values: EnvelopeValue[] };

/** When only the group filter left a pair empty, say which groups, so the line stays true. */
function missingLine(ds: Dataset, { measure, place }: Pair, groups: Group[]): string {
  const filteredOut = valuesFor(ds, place, measure).length > 0;
  const who = groups.map((group) => GROUP_LABELS[group]).join(" or ");
  return noFigure(filteredOut ? `${measure.title} for ${who}` : measure.title, place.name);
}

function headlineFor(values: EnvelopeValue[]): string | undefined {
  const v = values.find((value) => value.group === "black") ?? values[0];
  return v && `${v.measureTitle} for ${GROUP_LABELS[v.group]} in ${v.placeName}: ${v.display} (${v.source.period}).`;
}

function answer(ds: Dataset, query: Record<string, unknown>, pairs: Pair[], groups: Group[]) {
  const values = pairs.flatMap((pair) => pair.values);
  const missing = pairs.filter((pair) => pair.values.length === 0).map((pair) => missingLine(ds, pair, groups));
  // With no values at all, every pair is missing, so missing[0] exists.
  const headline = headlineFor(values) ?? missing[0]!;
  const caveats = [
    ...noteCaveats(ds, values),
    ...(values.some((v) => v.reliability === "care") ? [CARE_CAVEAT] : []),
  ];
  const blocks = [
    headline,
    values.length > 0 ? figureTable(values) : "",
    missing.filter((line) => line !== headline).join("\n"),
    sourceLines(values).join("\n"),
    caveats.join("\n"),
    dataLine(ds),
  ];
  return {
    text: blocks.filter((block) => block !== "").join("\n\n"),
    envelope: { ...baseEnvelope(ds, "brief", query), headline, values, caveats },
  };
}

export const getMeasure: ToolDef<typeof inputSchema> = {
  name: "get_measure",
  title: "Get a measure",
  description: "Returns the published figure for up to five measures in up to five places, for Black residents and "
    + "comparison groups, with margin of error, reliability and source. Pass measure and place ids or names; "
    + `places also accepts "all_counties". Pass groups to return only those groups. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  run(ds, { measures, places, groups }) {
    const query = { measures, places, groups };
    const found = new Map<string, MeasureRef>();
    for (const input of measures) {
      const measure = resolveMeasure(ds, input);
      if (!measure.ok) return errorOutput(ds, query, `No measure matches "${input}".`, measure.candidates);
      found.set(measure.value.id, measure.value);
    }
    const resolved = resolvePlaces(ds, places);
    if (!resolved.ok) return errorOutput(ds, query, `No place matches "${resolved.input}".`, resolved.candidates);

    const wanted = groups?.length ? ALL_GROUPS.filter((group) => groups.includes(group)) : ALL_GROUPS;
    const pairs = [...found.values()].flatMap((measure) => resolved.value.map((place) =>
      ({ measure, place, values: valuesFor(ds, place, measure, wanted) })));
    return answer(ds, query, pairs, wanted);
  },
};
