/** get_topic_brief: one of the site's topic pages as a sourced summary. */
import { z } from "zod";
import { byCountyMeasures, citedSources, hasNumbers, topicBrief } from "../../core/brief.js";
import { noFigure } from "../../core/format.js";
import { CONFIRM, programText } from "../../core/programs.js";
import { citeOnly, type SiteTable } from "../../core/site-tables.js";
import type { Envelope, EnvelopeValue } from "../../core/types.js";
import { resolvePlace, resolveTopic } from "../../data/catalog.js";
import type { Dataset, Place, Topic } from "../../data/load.js";
import {
  baseEnvelope, dataLine, echo, errorOutput, figureTable, mdTable, SOURCE_DATA_NOTE, sourceLines,
} from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({ topic: z.string(), place: z.string().optional() });

// The same sentence find_help's listings carry.
const SCOPE = "The site does not sort programs by county. Some serve only certain areas; read each description.";

/** With no figure to lead with, say where the figures are. "No figure" is only for a topic that has none. */
function headlineWithout(ds: Dataset, topic: Topic, place: Place, tables: SiteTable[]): string {
  if (hasNumbers(tables)) {
    return `${topic.t} in ${place.name}: the site gives tables for this topic and no single headline figure.`;
  }
  const county = place.id !== "state";
  const state = county ? topicBrief(ds, topic, ds.placeById.get("state")!) : undefined;
  if (state && (state.values.length > 0 || hasNumbers(state.tables ?? []))) {
    return `${topic.t}: not published for ${place.name}. Call again without a place for the statewide figures.`;
  }
  const cited = citedSources(ds, topic);
  if (cited.length > 0) {
    return `${topic.t}: the site cites these sources and this server does not copy their figures (not copied): `
      + `${cited.map((r) => `${r.name}, ${r.pageUrl}`).join("; ")}.`;
  }
  const names = byCountyMeasures(ds, topic).join(", ");
  if (!names) return noFigure(topic.t, place.name);
  const only = `the site publishes this topic's measures by county only (${names}).`;
  return county
    ? `${topic.t}: not published for ${place.name}; ${only} Use compare_counties.`
    : `${topic.t} in ${place.name}: ${only} Pass a county, or use compare_counties.`;
}

function headlineFor(ds: Dataset, topic: Topic, place: Place, values: EnvelopeValue[], tables: SiteTable[]): string {
  const v = values.find((value) => value.group === "black");
  if (!v) return headlineWithout(ds, topic, place, tables);
  const caution = v.reliability === "care" ? ", use with caution" : "";
  return `${topic.t} in ${place.name}: ${v.measureTitle} for Black residents: ${v.display} `
    + `(${v.source.period}${caution}).`;
}

/** A cite-only source was never copied, so its line carries no copy date. */
function tableText(ds: Dataset, { title, heads, rows, note, sources = [] }: SiteTable): string {
  const copied = `copied from the site on ${ds.build.copiedAt.slice(0, 10)}`;
  const lines = sources.map((s) => `Source: ${s.t}, ${s.u} (${citeOnly(ds, s) ? "not copied" : copied})`);
  // Some list tables name a source in each row instead of under the table.
  const perRow = sources.length > 0 ? [] : [`Each row links its own source (${copied}).`];
  return [`### ${title}`, mdTable(heads, rows), note ?? "", ...lines, ...perRow].filter(Boolean).join("\n");
}

function programSection(ds: Dataset, programs: NonNullable<Envelope["programs"]>): string[] {
  if (programs.length === 0) return [];
  const from = "These listings are from the Black Wisconsin Data Project site's programs list, "
    + `copied from the site on ${ds.build.copiedAt.slice(0, 10)}.`;
  return ["### Next step", `${SCOPE}\n${from}`, ...programs.map((p) => programText(p)), CONFIRM];
}

function unknownTopic(ds: Dataset, query: Record<string, unknown>, input: string, candidates: string[]) {
  const all = ds.bwdp.topics.map((t) => `${t.id} (${t.t})`).join(", ");
  return errorOutput(ds, query, `No topic matches ${echo(input)}. Topics: ${all}.`, candidates);
}

export const getTopicBrief: ToolDef<typeof inputSchema> = {
  name: "get_topic_brief",
  title: "Topic brief",
  description: "Gives a sourced summary of one topic for the state or a county: the headline figures, change since "
    + "the prior period, supporting tables and where to get help. Pass a topic id or title, and a county to "
    + `narrow the figures; without a place the answer is statewide. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  run(ds, input) {
    const topic = resolveTopic(ds, input.topic);
    if (!topic.ok) return unknownTopic(ds, input, topic.input, topic.candidates);
    const place = resolvePlace(ds, input.place ?? "state");
    if (!place.ok) return errorOutput(ds, input, `No place matches ${echo(place.input)}.`, place.candidates);

    const brief = topicBrief(ds, topic.value, place.value);
    const { values, tables = [], programs = [], caveats } = brief;
    const headline = headlineFor(ds, topic.value, place.value, values, tables);
    const blocks = [
      headline,
      values.length > 0 ? figureTable(values) : "",
      ...tables.map((table) => tableText(ds, table)),
      ...programSection(ds, programs),
      sourceLines(values).join("\n"),
      caveats.join("\n"),
      dataLine(ds),
    ];
    return {
      text: blocks.filter(Boolean).join("\n\n"),
      envelope: { ...baseEnvelope(ds, "brief", input), headline, ...brief },
    };
  },
};
