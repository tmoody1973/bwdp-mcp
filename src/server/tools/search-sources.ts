/** search_sources: the tracked sources first, then the research library. */
import { z } from "zod";
import {
  LIBRARY_NOTE, libraryRecord, NOT_FETCHED, noWordsLeft, searchLibrary, searchTracked, sourceBlock, trackedRecord,
  type SourceView,
} from "../../core/sources.js";
import type { ToolOutput } from "../../core/types.js";
import type { Dataset } from "../../data/load.js";
import { baseEnvelope, dataLine, echo, SOURCE_DATA_NOTE } from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

export const limitSchema = z.number().int().min(1).max(50).optional();
export const DEFAULT_LIMIT = 20;
export const NO_WORDS = "No words were left to search: words under 3 letters and filler words are ignored.";
export const MATCHING = "A word matches itself, its plural, or (from four letters) the start of a longer word; "
  + "words under 3 letters and filler words are ignored.";

const inputSchema = z.strictObject({
  query: z.string().optional(),
  topics: z.array(z.string()).optional(),
  accessMode: z.array(z.enum(["live", "bulk", "manual", "registry"])).optional(),
  trackedOnly: z.boolean().optional(),
  limit: limitSchema,
});

/** The answer both searches give: the total, what was searched, one block per record shown. */
export function searchOutput(
  ds: Dataset, query: Record<string, unknown>, found: SourceView[], limit: number, searched: string,
  total = `${found.length} source(s) match.`,
): ToolOutput {
  const shown = found.slice(0, limit);
  const headline = total
    + (found.length > shown.length ? ` Showing the first ${shown.length}.` : "");
  const caveats = [
    ...(shown.some((r) => r.tracked) ? [NOT_FETCHED] : []),
    ...(shown.some((r) => !r.tracked) ? [LIBRARY_NOTE] : []),
  ];
  return {
    text: [headline, searched, ...shown.map(sourceBlock), ...caveats, dataLine(ds)].join("\n\n"),
    envelope: { ...baseEnvelope(ds, "sources", query), headline, sources: shown, caveats },
  };
}

/** What was asked for, each part under its label (the words themselves have none), or that nothing was. */
export function asked(parts: Record<string, string | string[] | undefined>): string {
  const given = Object.entries(parts).flatMap(([label, value]) => {
    const text = Array.isArray(value) ? value.join(", ") : value;
    return text ? [`${label} ${echo(text)}`.trim()] : [];
  });
  return given.length > 0 ? given.join("; ") : "no words or filters";
}

export const searchSources: ToolDef<typeof inputSchema> = {
  name: "search_sources",
  title: "Search data sources",
  description: "Searches the 47 sources behind the site's figures, and optionally the 278-entry research library, "
    + "by words, topic or how the data is obtained, in a source's name and what it gives (library entries: name, "
    + `description and publisher). ${MATCHING} ${SOURCE_DATA_NOTE}`,
  inputSchema,
  run(ds, input) {
    const { query, topics, accessMode, trackedOnly = false, limit = DEFAULT_LIMIT } = input;
    const tracked = searchTracked(ds, { query, topics, accessMode }).map(trackedRecord);
    const inTopics = topics?.length
      ? new Set(topics.flatMap((topic) => searchLibrary(ds, { topic })).map((l) => l.id))
      : undefined;
    const library = trackedOnly ? [] : searchLibrary(ds, { query })
      .filter((l) => !inTopics || inTopics.has(l.id))
      .map((l) => libraryRecord(ds, l))
      .filter((r) => !accessMode?.length || accessMode.some((mode) => mode === r.accessMode));
    const where = `Searched the name and "what it gives" of the ${ds.sources.tracked.length} tracked sources`
      + (trackedOnly ? "" : `, and the name, description and publisher of the ${ds.sources.library.length} library entries`);
    const searched = `${where}, for ${asked({ "": query, topics, "access mode": accessMode })}.`;
    // With no words the tracked sources fill the first page, so the headline says how many of each there are.
    const split = !query?.trim() && tracked.length > 0 && library.length > 0
      ? `${tracked.length + library.length} entries: ${tracked.length} tracked sources and `
        + `${library.length} library entries.`
      : undefined;
    const note = noWordsLeft(query) ? ` ${NO_WORDS}` : "";
    return searchOutput(
      ds, { ...input, trackedOnly, limit }, [...tracked, ...library], limit, searched + note, split);
  },
};
