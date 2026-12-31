/** get_source: one record, tracked or library, and the measures it feeds. */
import { z } from "zod";
import {
  LIBRARY_NOTE, libraryRecord, measuresFedBy, NOT_FETCHED, sourceBlock, trackedRecord,
} from "../../core/sources.js";
import type { ToolOutput } from "../../core/types.js";
import type { SourceRecord } from "../../data/source-schema.js";
import type { Dataset } from "../../data/load.js";
import { baseEnvelope, cleanSourceText, dataLine, echo, SOURCE_DATA_NOTE } from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({ sourceId: z.string() });
const MAX_TITLES = 10;
const MAX_CANDIDATES = 5;

/** Words worth comparing: "lib" is on every library id, and very short words hit by accident. */
const idWords = (id: string): string[] =>
  id.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && w !== "lib");

function unknown(ds: Dataset, sourceId: string): ToolOutput {
  const want = new Set(idWords(sourceId));
  const near = [...ds.trackedById.keys(), ...ds.libraryById.keys()]
    .filter((id) => idWords(id).some((w) => want.has(w)))
    .slice(0, MAX_CANDIDATES);
  // Not errorOutput: it points to list_catalog, which lists no source ids.
  const headline = `No source has the id ${echo(sourceId)}.`;
  const suggestion = near.length > 0 ? [`Did you mean: ${near.join(", ")}?`] : [];
  return {
    text: [headline, ...suggestion, "Call search_sources to find source ids."].join("\n"),
    envelope: { ...baseEnvelope(ds, "none", { sourceId }), headline },
    isError: true,
  };
}

function answer(ds: Dataset, sourceId: string, record: Record<string, unknown> & { name: string },
  body: string[], caveats: string[]): ToolOutput {
  return {
    text: [record.name, ...body, ...caveats, dataLine(ds)].join("\n\n"),
    envelope: { ...baseEnvelope(ds, "sources", { sourceId }), headline: record.name, sources: [record], caveats },
  };
}

function tracked(ds: Dataset, s: SourceRecord): ToolOutput {
  const fed = measuresFedBy(ds, s.id).map((m) => m.title);
  const record = {
    ...trackedRecord(s), cadence: s.cadence, siteLastUpdated: s.siteLastUpdated,
    ...(s.raceNote ? { raceNote: cleanSourceText(s.raceNote) } : {}),
    measuresFedBy: fed,
  };
  const count = `Feeds ${fed.length} ${fed.length === 1 ? "measure" : "measures"} in this server's measure list`;
  const listed = fed.slice(0, MAX_TITLES).join("; ");
  const more = fed.length > MAX_TITLES ? ` (first ${MAX_TITLES} shown)` : "";
  const body = [
    sourceBlock(trackedRecord(s)),
    [
      `How often it is published: ${s.cadence}. Site last updated: ${s.siteLastUpdated}.`,
      s.raceNote && `Race note: ${cleanSourceText(s.raceNote)}`,
      ...s.caveats.map((c) => `Caveat: ${cleanSourceText(c)}`),
    ].filter(Boolean).join("\n"),
    fed.length === 0 ? `${count}.` : `${count}${more}: ${listed}.`,
  ];
  return answer(ds, s.id, record, body, [NOT_FETCHED]);
}

export const getSource: ToolDef<typeof inputSchema> = {
  name: "get_source",
  title: "Get one source",
  description: "Returns the full record for one source: what it gives, where it lives, how fresh it is, "
    + `and which measures it feeds. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  run(ds, { sourceId }) {
    const id = sourceId.trim();
    const source = ds.trackedById.get(id);
    if (source) return tracked(ds, source);
    const entry = ds.libraryById.get(id);
    if (!entry) return unknown(ds, sourceId);
    const record = libraryRecord(ds, entry);
    return answer(ds, id, record, [sourceBlock(record)], [LIBRARY_NOTE]);
  },
};
