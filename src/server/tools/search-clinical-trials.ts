/** search_clinical_trials: health studies at Wisconsin sites, from the site's copy of ClinicalTrials.gov. */
import { z } from "zod";
import { num } from "../../core/format.js";
import { searchTrials, similarCities, trialCity, type Study } from "../../core/trials.js";
import type { Envelope, ToolOutput } from "../../core/types.js";
import type { Dataset } from "../../data/load.js";
import { baseEnvelope, dataLine, echo, errorOutput, mdTable, SOURCE_DATA_NOTE } from "../envelope.js";
import { DEFAULT_LIMIT, limitSchema } from "./search-sources.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({
  condition: z.string().optional(),
  city: z.string().optional(),
  limit: limitSchema,
});

/** As the site's own list does; the structured data keeps every site. */
const SITES_SHOWN = 3;
/** Stems, so "overdoses", "self harm" and "self-harming" count too. */
const CRISIS_WORDS = /suicid|crisis|overdos|self[\s-]?harm/i;
const CRISIS = "If you or someone you know is struggling, call or text 988, any time.";
const MAX_ANSWER = 40_000;

/** The day the site copied a source, from that source's own record. */
function copiedDay(ds: Dataset, sourceId: string): string {
  const copied = ds.trackedById.get(sourceId)?.lastIngested;
  if (!copied) throw new Error(`No copy date for tracked source "${sourceId}"`);
  return copied.slice(0, 10);
}

const copyLine = (day: string): string => `This list is the site's copy of ClinicalTrials.gov, made on ${day}. `
  + "A study may have closed or changed since, so confirm on ClinicalTrials.gov.";

/** The lines that go directly under the headline of every answer, errors included. */
const notices = (ds: Dataset, condition: string): string[] =>
  [copyLine(copiedDay(ds, "clinicaltrials-gov")), ...(CRISIS_WORDS.test(condition) ? [CRISIS] : [])];

/** An error with its own text: the shared one points to list_catalog, which lists no cities. */
function refuse(
  ds: Dataset, query: Record<string, unknown>, message: string, under: string[],
  help: string, candidates: string[] = [],
): ToolOutput {
  const out = errorOutput(ds, query, message, candidates);
  return { ...out, text: [message, ...under, help].join("\n"), envelope: { ...out.envelope, caveats: under } };
}

function unknownCity(ds: Dataset, query: Record<string, unknown>, city: string, under: string[]): ToolOutput {
  const { cities } = ds.bwdp.trials;
  const message = `${echo(city)} is not one of the ${cities.length} cities with a study site in the site's list.`;
  const candidates = similarCities(ds, city);
  const help = candidates.length > 0
    ? `Did you mean: ${candidates.join(", ")}?`
    : `No stored city starts like ${echo(city)}. Cities listed: ${cities.join(", ")}.`;
  return refuse(ds, query, message, under, help, candidates);
}

function studyBlock({ nctId, title, conditions, sites, url }: Study): string {
  const shown = sites.slice(0, SITES_SHOWN).map((s) => `${s.name}, ${s.city}`);
  const more = sites.length - shown.length;
  return [
    `${nctId}: ${title}`,
    conditions.length > 0 ? `Conditions: ${conditions.join("; ")}` : "",
    `Sites: ${shown.join("; ")}${more > 0 ? `; and ${num(more)} more` : ""}`,
    url,
  ].filter(Boolean).join("\n");
}

type Table = NonNullable<Envelope["tables"]>[number];

/** The site's figures exactly as stored; the period is the one its source record gives. */
function tableText(ds: Dataset, table: Table): string {
  const copied = copiedDay(ds, "clinicaltrials-gov-results");
  const period = ds.trackedById.get("clinicaltrials-gov-results")!.newestData;
  return [
    `### ${table.title}`,
    mdTable(table.heads, table.rows),
    table.note ?? "",
    ...(table.sources ?? []).map(({ t, u }) => `Source: ${t}, ${u} (copied from the site on ${copied})`),
    `The site records the newest data from this source as "${period}".`,
  ].join("\n");
}

function cutLine(shown: number, total: number): string {
  if (shown >= total) return "";
  return `Showing the first ${shown} of ${num(total)}, in the site's order. `
    + "Add a condition or city, or raise limit (up to 50), to see others.";
}

/** The closing speaks of the listed studies, so it stays with them and the table of finished ones comes after. */
function answerText(ds: Dataset, top: string, studies: Study[], total: number, tables: Table[]): string {
  const none = "No study in the site's copy matched. A condition must appear in these exact words in a study's "
    + "title or condition names. Search ClinicalTrials.gov: https://clinicaltrials.gov/";
  const closing = total === 0 ? "" : `Open to everyone who qualifies. Copied from ClinicalTrials.gov by the site on ${
    copiedDay(ds, "clinicaltrials-gov")}. Studies open and close often, so confirm on the study page.`;
  return [
    top,
    total === 0 ? none : cutLine(studies.length, total),
    ...studies.map(studyBlock),
    [closing, "Source: ClinicalTrials.gov. https://clinicaltrials.gov/", dataLine(ds)].filter(Boolean).join("\n"),
    ...tables.map((table) => tableText(ds, table)),
  ].filter(Boolean).join("\n\n");
}

export const searchClinicalTrials: ToolDef<typeof inputSchema> = {
  name: "search_clinical_trials",
  title: "Search clinical trials in Wisconsin",
  description: "Lists health studies open to volunteers at Wisconsin sites, from the site's copy of "
    + "ClinicalTrials.gov, by condition and city. Whether a study still takes volunteers, and who qualifies, "
    + "is for the study to say. Also gives the site's table of who joined studies held only in Wisconsin. "
    + SOURCE_DATA_NOTE,
  inputSchema,
  run(ds, input) {
    const condition = input.condition?.trim() ?? "";
    const asked = input.city?.trim() ?? "";
    const city = asked ? trialCity(ds, asked) : undefined;
    const under = notices(ds, condition);
    if (asked && city === undefined) return unknownCity(ds, input, asked, under);
    const found = searchTrials(ds, { condition, ...(city ? { city } : {}) });
    const studies = found.slice(0, input.limit ?? DEFAULT_LIMIT);
    const filters = `${condition ? ` condition ${echo(condition)}` : ""}${city ? ` in ${city}` : ""}`;
    const headline = `${num(found.length)} of ${num(ds.bwdp.trials.studies.length)} studies match${filters}.`;
    const tables = ds.bwdp.lists.sections.trials;
    const text = answerText(ds, [headline, ...under].join("\n"), studies, found.length, tables);
    if (text.length >= MAX_ANSWER) {
      return refuse(ds, input, "That list is too long for one answer.", under,
        "Ask again with a smaller limit, or add a condition or city.");
    }
    return {
      text,
      envelope: { ...baseEnvelope(ds, "find-help", input), headline, studies, tables, caveats: under },
    };
  },
};
