/** list_catalog: the ids every other tool accepts. */
import { z } from "zod";
import { num } from "../../core/format.js";
import type { Envelope } from "../../core/types.js";
import { allMeasures, resolveTopic, type MeasureRef } from "../../data/catalog.js";
import type { Dataset, Topic } from "../../data/load.js";
import { baseEnvelope, dataLine, echo, errorOutput, mdTable, SOURCE_DATA_NOTE } from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

type Table = NonNullable<Envelope["tables"]>[number];

const inputSchema = z.strictObject({ topics: z.array(z.string()).optional() });
const BETTER = { high: "higher", low: "lower", "": "" } as const;

/** Some topics, such as economy, have no measures of their own: the site builds them from parts. */
const areasOf = (topic: Topic): string[] => [topic.id, ...(topic.parts ?? [])];

function topicTable(ds: Dataset, measures: MeasureRef[]): Table {
  const count = (topic: Topic) => measures.filter((m) => areasOf(topic).includes(m.area)).length;
  return {
    title: "Topics", heads: ["id", "title", "measures"],
    rows: ds.bwdp.topics.map((t) => [t.id, t.t, num(count(t))]),
    note: `Economy also counts the measures of its parts, so this column adds up to more than ${measures.length}.`,
  };
}

function measureTable(measures: MeasureRef[]): Table {
  return {
    title: "Measures", heads: ["id", "title", "topic", "unit", "higher or lower is better", "source ids"],
    rows: measures.map((m) => [m.id, m.title, m.area, m.unit, BETTER[m.better], m.sourceIds.join(", ")]),
  };
}

/** The data gives the per-place count no definition, so it is never printed under the other count's label. */
export function twoCountsNote(ds: Dataset): string {
  return `The site publishes two statewide counts of Black residents, ${num(ds.bwdp.more.any)} and `
    + `${num(ds.placeById.get("state")!.black)}, and its data does not state here how they differ.`;
}

function placeTable(ds: Dataset): Table {
  return {
    title: "Places", heads: ["id", "name", `Black residents (per-place count, ${ds.bwdp.meta.period})`],
    rows: ds.bwdp.places.map((p) => [p.id, p.name, num(p.black)]),
    note: twoCountsNote(ds),
  };
}

export const listCatalog: ToolDef<typeof inputSchema> = {
  name: "list_catalog",
  title: "List topics, measures and places",
  description: "Lists every topic, measure and place this server can answer about, with the ids the other tools accept. "
    + `Pass topics to list only the measures in those topics. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  run(ds, { topics = [] }) {
    const areas = new Set<string>();
    for (const input of topics) {
      const found = resolveTopic(ds, input);
      if (!found.ok) return errorOutput(ds, { topics }, `No topic matches ${echo(input)}.`, found.candidates);
      areasOf(found.value).forEach((area) => areas.add(area));
    }

    const all = allMeasures(ds);
    const shown = topics.length === 0 ? all : all.filter((m) => areas.has(m.area));
    const counts = {
      topics: ds.bwdp.topics.length, measures: all.length, places: ds.bwdp.places.length,
      trackedSources: ds.sources.tracked.length, library: ds.sources.library.length,
    };
    const headline = `${counts.topics} topics, ${counts.measures} measures, ${counts.places} places `
      + `(Wisconsin and its ${counts.places - 1} counties).`;
    const { any, anyYear, anyLink } = ds.bwdp.more;
    const residents = `Wisconsin has ${num(any)} Black residents, counting those who are also another race `
      + `(Census Bureau, ${anyYear}). ${anyLink}`;
    const tables = [topicTable(ds, all), measureTable(shown), placeTable(ds)];

    return {
      text: [headline, residents, ...tables.map((t) =>
        [t.title, mdTable(t.heads, t.rows), t.note].filter(Boolean).join("\n\n")), dataLine(ds)]
        .join("\n\n"),
      envelope: { ...baseEnvelope(ds, "none", { topics, counts }), headline, tables },
    };
  },
};
