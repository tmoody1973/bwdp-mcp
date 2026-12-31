/** get_data_status: what period each tracked source reaches and when this server's copy was made. */
import { z } from "zod";
import { NOT_COPIED, NOT_FETCHED, trackedRecord } from "../../core/sources.js";
import { baseEnvelope, dataLine, mdTable, SOURCE_DATA_NOTE } from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({ staleOnly: z.boolean().optional() });

export const getDataStatus: ToolDef<typeof inputSchema> = {
  name: "get_data_status",
  title: "Data freshness",
  description: "Shows, for each of the 47 tracked sources, the newest data period the site holds and when this "
    + `server copied it. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  run(ds, { staleOnly = false }) {
    const sources = ds.sources.tracked;
    // Nothing is fetched by this server yet, so nothing can be judged stale.
    const shown = staleOnly ? [] : sources;
    const headline = staleOnly
      ? "No source can be marked stale yet: this server has not fetched any source itself."
      : `${sources.length} tracked sources. This server has not fetched any of them itself yet.`;
    const table = {
      title: "Tracked sources",
      heads: ["Source", "Newest data", "Site last updated", "Copied on", "Fetched by this server"],
      // The id tells apart sources the site lists under one name.
      rows: shown.map((s) => [`${s.name} (${s.id})`, s.newestData, s.siteLastUpdated, trackedRecord(s).copiedOn, "no"]),
    };
    const uncopied = shown.filter((s) => trackedRecord(s).copiedOn === NOT_COPIED).map((s) => s.name);
    const caveats = [NOT_FETCHED, ...(uncopied.length === 0 ? [] : [
      `Cite-only, linked to but not copied: ${uncopied.join("; ")}.`,
    ])];
    return {
      text: [headline, mdTable(table.heads, table.rows), ...caveats, dataLine(ds)].join("\n\n"),
      envelope: { ...baseEnvelope(ds, "sources", { staleOnly }), headline, tables: [table], caveats },
    };
  },
};
