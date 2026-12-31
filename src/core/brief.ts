/** What one of the site's topic pages shows: figures, tables, next-step programs and its cautions. */
import { allMeasures, type MeasureRef } from "../data/catalog.js";
import type { Dataset, Place, Topic } from "../data/load.js";
import { ACS_CORE_ID } from "../data/schema.js";
import { CARE_CAVEAT, cleanSourceText } from "../server/envelope.js";
import { diasporaTables } from "./diaspora.js";
import { num } from "./format.js";
import { noteCaveats, OTHER_GROUP_TABLE_CAVEAT, valuesFor } from "./measures.js";
import { findPrograms } from "./programs.js";
import { citeOnly, topicTables, type SiteTable } from "./site-tables.js";
import type { Envelope, EnvelopeValue, Group } from "./types.js";

const GROUPS: Group[] = ["black", "prior", "all", "white"];
const NEXT_STEPS = 3;

const STARRED = "* means use with caution.";
const DIASPORA = "Please don't add these together. Identity, birthplace and ancestry are different questions, "
  + "and one person can count in several.";
const COUNTY_TABLES = "Supporting tables are published statewide. Call get_topic_brief without a place to see them.";
const TOPIC_CAVEATS: Record<string, string> = {
  // The one topic the site prints this on.
  safety: "If you or someone you know is struggling, call or text 988, any time.",
  incarceration: "The state publishes these figures for the whole state, not by county.",
  trials: "Call search_clinical_trials to find studies open to volunteers.",
};
/** The site's footnotes for measures whose figures carry no note of their own. */
const MEASURE_NOTES: Record<string, string> = {
  denial: "Covers all types of home loan. Does not account for income, credit or debt, so it does not show "
    + "why loans were denied.",
  nobroadband: "Includes homes with no computer. The earlier figure is much higher partly because home "
    + "internet grew quickly.",
  income: "Not compared over time because older figures are in older dollars.",
};

/** The site's order: a `table` topic's list first; otherwise the topic's lead figure first. */
function topicMeasures(ds: Dataset, topic: Topic): MeasureRef[] {
  const all = allMeasures(ds);
  const areas = [topic.id, ...(topic.parts ?? [])];
  const onPlaces = topic.table
    ? topic.table.flatMap((id) => all.filter((m) => m.kind === "place" && m.id === id))
    : all.filter((m) => m.kind === "place" && m.area === topic.id);
  const published = all.filter((m) => m.kind === "published" && areas.includes(m.area));
  const leads = (m: MeasureRef): number => Number(m.id === topic.lead || m.title === topic.lead);
  const found = [...onPlaces, ...published].filter((m) => !topic.skip?.includes(m.id));
  return topic.table ? found : found.sort((a, b) => leads(b) - leads(a));
}

const tablesFor = (ds: Dataset, topic: Topic): SiteTable[] =>
  topic.id === "diaspora" ? diasporaTables(ds) : topicTables(ds, topic.id);

/** Table notes are the site's wording, so each is marked as source text. */
const marked = (table: SiteTable): SiteTable => {
  const { note, ...rest } = table;
  return note ? { ...rest, note: cleanSourceText(note) } : rest;
};

function figureCaveats(ds: Dataset, values: EnvelopeValue[]): string[] {
  const notes = [...new Set(values.map((v) => v.measureId))]
    .flatMap((id) => (MEASURE_NOTES[id] ? [cleanSourceText(MEASURE_NOTES[id])] : []));
  // A Census figure with no table is one for a group the data names no table for.
  const untabled = values.some((v) => v.source.id === ACS_CORE_ID && !v.source.table && ds.measureById.has(v.measureId));
  return [
    ...notes,
    ...noteCaveats(ds, values),
    ...(values.some((v) => v.reliability === "care") ? [CARE_CAVEAT] : []),
    ...(untabled ? [OTHER_GROUP_TABLE_CAVEAT] : []),
  ];
}

function tableCaveats(ds: Dataset, tables: SiteTable[]): string[] {
  const starred = tables.some((t) => t.rows.some((row) => row.some((c) => typeof c === "string" && c.endsWith(" *"))));
  const restricted = tables.flatMap((t) => t.sources ?? []).flatMap((s) => citeOnly(ds, s)?.name ?? []);
  return [
    ...(starred ? [STARRED] : []),
    ...[...new Set(restricted)].map((name) =>
      `Figures from ${name} may be cited but not copied here. Follow the link.`),
  ];
}

/** The count of residents under no specific group, with its own source. */
function diasporaCaveats(ds: Dataset): string[] {
  const unlisted = ds.bwdp.diaspora.find((d) => d.k === "unspecified");
  if (!unlisted) return [DIASPORA];
  return [
    DIASPORA,
    `Every group count here is a minimum. About ${num(unlisted.n)} Black residents were not listed under a specific group.`,
    `Source for that count: ${unlisted.s}, ${unlisted.y}. ${unlisted.u} `
      + `(copied from the site on ${ds.build.copiedAt.slice(0, 10)})`,
  ];
}

/** The first of the site's next steps; business pages with none of their own point to the business listings. */
function nextSteps(ds: Dataset, topic: Topic): NonNullable<Envelope["programs"]> {
  const own = findPrograms(ds, { area: topic.id });
  const business = topic.id === "business" || topic.id === "economy";
  return (own.length === 0 && business ? findPrograms(ds, { area: "biz" }) : own).slice(0, NEXT_STEPS);
}

export function topicBrief(
  ds: Dataset, topic: Topic, place: Place,
): Pick<Envelope, "values" | "tables" | "programs" | "caveats"> {
  const values = topicMeasures(ds, topic).flatMap((m) => valuesFor(ds, place, m, GROUPS));
  const published = tablesFor(ds, topic);
  const tables = place.id === "state" ? published.map(marked) : [];
  // The faith note promises figures that are cite-only and so not shown.
  const note = topic.note && topic.id !== "faith" ? [cleanSourceText(topic.note)] : [];
  const fixed = TOPIC_CAVEATS[topic.id];
  return {
    values, tables, programs: nextSteps(ds, topic),
    caveats: [
      ...note,
      ...(topic.id === "diaspora" && tables.length > 0 ? diasporaCaveats(ds) : []),
      ...figureCaveats(ds, values),
      ...tableCaveats(ds, tables),
      ...(place.id !== "state" && published.length > 0 ? [COUNTY_TABLES] : []),
      ...(fixed ? [fixed] : []),
    ],
  };
}
