/** Read-only documents a host can fetch: what the tools already answer, under a bwdp:// address. */
import { McpServer, ResourceNotFoundError, ResourceTemplate } from "@modelcontextprotocol/server";
import { noFigure, num } from "../core/format.js";
import { noteCaveats, valuesFor } from "../core/measures.js";
import type { ToolOutput } from "../core/types.js";
import { allMeasures } from "../data/catalog.js";
import type { Dataset, Place } from "../data/load.js";
import {
  baseEnvelope, CARE_CAVEAT, dataLine, figureTable, sourceLines, UNOFFICIAL,
} from "./envelope.js";
import { getDataStatus } from "./tools/get-data-status.js";
import { getMeasure } from "./tools/get-measure.js";
import { getSource } from "./tools/get-source.js";
import { TOOLS } from "./tools/index.js";
import { listCatalog, twoCountsNote } from "./tools/list-catalog.js";

const SERVER_NAME = "Black Wisconsin Data";
const SITE_URL = "https://data.fieldsinstitute.org/";
const MIME_TYPES = ["application/json", "text/markdown"] as const;

export const STATIC_RESOURCES = ["bwdp://catalog", "bwdp://sources/status", "bwdp://about"];
export const RESOURCE_TEMPLATES = [
  "bwdp://topics/{id}", "bwdp://places/{fips}", "bwdp://measures/{id}", "bwdp://sources/{id}",
];

/** The data stores no table or link for a place's population counts; the site's definition is not loaded. */
const COUNT_NOTE = "The site does not state a source table or link for the resident counts.";

function placeDocument(ds: Dataset, place: Place): ToolOutput {
  const found = allMeasures(ds).filter((m) => m.kind === "place")
    .map((measure) => ({ measure, values: valuesFor(ds, place, measure, ["black"]) }));
  const values = found.flatMap((f) => f.values);
  const headline = `${place.name}: ${num(place.pop)} residents, ${num(place.black)} Black residents `
    + `(${ds.bwdp.meta.period}).`;
  const missing = found.filter((f) => f.values.length === 0).map((f) => noFigure(f.measure.title, place.name));
  const countNotes = [COUNT_NOTE, ...(place.id === "state" ? [twoCountsNote(ds)] : [])];
  const caveats = [
    ...noteCaveats(ds, values),
    ...(values.some((v) => v.reliability === "care") ? [CARE_CAVEAT] : []),
  ];
  const blocks = [
    [headline, ...countNotes].join("\n"), values.length > 0 ? figureTable(values) : "", missing.join("\n"),
    sourceLines(values).join("\n"), caveats.join("\n"), dataLine(ds),
  ];
  return {
    text: blocks.filter(Boolean).join("\n\n"),
    envelope: { ...baseEnvelope(ds, "none", { place: place.id }), headline, values, caveats: [...countNotes, ...caveats] },
  };
}

function aboutDocument(ds: Dataset): ToolOutput {
  const counts = {
    topics: ds.bwdp.topics.length, measures: allMeasures(ds).length, places: ds.bwdp.places.length,
    trackedSources: ds.sources.tracked.length, library: ds.sources.library.length,
  };
  const lines = [
    `# ${SERVER_NAME}`, UNOFFICIAL, `Data build ${ds.build.buildId}.`,
    `${counts.topics} topics, ${counts.measures} measures, ${counts.places} places, `
      + `${counts.trackedSources} tracked sources, ${counts.library} library entries.`,
    `The site: ${SITE_URL}`, dataLine(ds),
  ];
  return {
    text: lines.join("\n\n"),
    envelope: { ...baseEnvelope(ds, "none", { counts }), headline: SERVER_NAME },
  };
}

/** Looked up by name, so the topic resource answers only when the tool is registered. */
function topicDocument(ds: Dataset, id: string): ToolOutput | null {
  const tool = TOOLS.find((t) => t.name === "get_topic_brief");
  if (!tool || !ds.topicById.has(id)) return null;
  const out = tool.run(ds, tool.inputSchema.parse({ topic: id }));
  if (out instanceof Promise) throw new Error("get_topic_brief must be synchronous to back a resource");
  return out;
}

type Kind = (ds: Dataset, id: string) => ToolOutput | null;

/** Only exact ids: a resource address is never resolved from a name or a fragment. */
const BY_ID: Record<string, Kind> = {
  topics: topicDocument,
  places: (ds, id) => {
    const place = ds.placeById.get(id);
    return place ? placeDocument(ds, place) : null;
  },
  measures: (ds, id) => (allMeasures(ds).some((m) => m.id === id)
    ? getMeasure.run(ds, getMeasure.inputSchema.parse({ measures: [id], places: ["state"] })) : null),
  sources: (ds, id) => (ds.trackedById.has(id) || ds.libraryById.has(id)
    ? getSource.run(ds, getSource.inputSchema.parse({ sourceId: id })) : null),
};

const STATIC: Record<string, (ds: Dataset) => ToolOutput> = {
  "bwdp://catalog": (ds) => listCatalog.run(ds, listCatalog.inputSchema.parse({})),
  "bwdp://sources/status": (ds) => getDataStatus.run(ds, getDataStatus.inputSchema.parse({})),
  "bwdp://about": aboutDocument,
};

/** What a host shows beside each address: wording only, no data facts. */
const LABELS: Record<string, { title: string; description: string }> = {
  "bwdp://catalog": { title: "Catalog", description: "The topics, measures and places the tools accept, with their ids." },
  "bwdp://sources/status": { title: "Source status", description: "How new each tracked source is and when it was copied." },
  "bwdp://about": { title: "About this server", description: "What this server is, who runs it and which data build it holds." },
  "bwdp://topics/{id}": { title: "Topic brief", description: "The statewide brief for one topic." },
  "bwdp://places/{fips}": { title: "Place", description: "Population counts and headline figures for one place." },
  "bwdp://measures/{id}": { title: "Measure", description: "One measure for the whole state." },
  "bwdp://sources/{id}": { title: "Source", description: "The record for one source." },
};

function decode(part: string): string | null {
  try {
    return decodeURIComponent(part);
  } catch {
    return null; // a malformed escape names nothing
  }
}

function documentFor(ds: Dataset, uri: string): ToolOutput | null {
  if (Object.hasOwn(STATIC, uri)) return STATIC[uri]!(ds);
  const [, kind = "", part = ""] = /^bwdp:\/\/([a-z]+)\/([^/?#]+)$/.exec(uri) ?? [];
  const id = decode(part);
  return id && Object.hasOwn(BY_ID, kind) ? BY_ID[kind]!(ds, id) : null;
}

type Content = { uri: string; mimeType: (typeof MIME_TYPES)[number]; text: string };

/** The Envelope as JSON, then the tool's own text. Null when the address names nothing. */
export function readResource(ds: Dataset, uri: string): Content[] | null {
  const out = documentFor(ds, uri);
  if (!out) return null;
  return [JSON.stringify(out.envelope), out.text].map((text, i) => ({ uri, mimeType: MIME_TYPES[i]!, text }));
}

/** The real error goes to the log only: its message can hold file paths. */
function respond(ds: Dataset, uri: string) {
  let contents;
  try {
    contents = readResource(ds, uri);
  } catch (error) {
    console.error(`Resource ${uri} failed:`, error);
    throw new Error("Something went wrong inside the server.");
  }
  if (!contents) throw new ResourceNotFoundError(uri);
  return { contents };
}

export function registerResources(server: McpServer, ds: Dataset): void {
  const read = (uri: URL) => respond(ds, uri.href);
  for (const uri of STATIC_RESOURCES) server.registerResource(uri.slice("bwdp://".length), uri, LABELS[uri]!, read);
  for (const uri of RESOURCE_TEMPLATES) {
    const name = uri.slice("bwdp://".length);
    server.registerResource(name, new ResourceTemplate(uri, { list: undefined }), LABELS[uri]!, read);
  }
}
