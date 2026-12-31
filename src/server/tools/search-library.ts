/** search_library: reports, dashboards and datasets the site links to. */
import { z } from "zod";
import { libraryRecord, noWordsLeft, searchLibrary as findLibrary } from "../../core/sources.js";
import { SOURCE_DATA_NOTE } from "../envelope.js";
import { asked, DEFAULT_LIMIT, limitSchema, MATCHING, NO_WORDS, searchOutput } from "./search-sources.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({
  query: z.string().optional(),
  topic: z.string().optional(),
  kind: z.string().optional(),
  publisher: z.string().optional(),
  limit: limitSchema,
});

export const searchLibrary: ToolDef<typeof inputSchema> = {
  name: "search_library",
  title: "Search the research library",
  description: "Searches 278 reports, dashboards and datasets about Black Wisconsin that the site links to. "
    + `The site also takes figures from some of them. ${MATCHING} The publisher filter ignores no word. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  run(ds, input) {
    const { query, topic, kind, publisher, limit = DEFAULT_LIMIT } = input;
    const found = findLibrary(ds, { query, topic, kind, publisher }).map((l) => libraryRecord(ds, l));
    const searched = `Searched the name, description and publisher of the ${ds.sources.library.length} library `
      + `entries for ${asked({ "": query, topic, kind, publisher })}.`;
    const note = noWordsLeft(query) ? ` ${NO_WORDS}` : "";
    return searchOutput(ds, { ...input, limit }, found, limit, searched + note);
  },
};
