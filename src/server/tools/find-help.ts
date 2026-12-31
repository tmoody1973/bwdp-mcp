/** find_help: the programs the site links to, and the answer layout find_business_support shares. */
import { z } from "zod";
import { CONFIRM, findPrograms, programText } from "../../core/programs.js";
import type { Envelope, ToolOutput } from "../../core/types.js";
import { resolvePlace } from "../../data/catalog.js";
import type { Dataset } from "../../data/load.js";
import {
  baseEnvelope, CARE_CAVEAT, dataLine, echo, errorOutput, mdTable, SOURCE_DATA_NOTE,
} from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({
  need: z.string().optional(),
  area: z.string().optional(),
  place: z.string().optional(),
});

const STATEWIDE = "These programs are listed statewide. The site does not list programs by county.";
const CRISIS = "If you or someone you know is struggling, call or text 988, any time.";
const STARRED = "* means use with caution.";
/** Listings meant for another audience: shown only when the area names them. */
const HIDDEN_AREAS = new Set(["data", "biz"]);

type Programs = NonNullable<Envelope["programs"]>;
type Table = NonNullable<Envelope["tables"]>[number];
type Listing = {
  query: Record<string, unknown>; place?: string | undefined; programs: Programs;
  /** What was asked for, as each headline should say it. */
  subject?: string | undefined; searched: string;
  needsListed: string[]; tables?: Table[]; lead?: string | undefined; grouped?: boolean;
};

export const distinctNeeds = (programs: Programs): string[] => [...new Set(programs.map((p) => p.need))];

function tableText(table: Table, copied: string): string {
  const sources = (table.sources ?? [])
    .map(({ t, u }) => `Source: ${t}, ${u} (copied from the site on ${copied})`);
  return [`### ${table.title}`, mdTable(table.heads, table.rows), table.note ?? "", ...sources].join("\n");
}

function programBlocks({ programs, grouped }: Listing): string[] {
  if (!grouped) return programs.map(programText);
  return distinctNeeds(programs).flatMap((need) =>
    [`### ${need}`, ...programs.filter((p) => p.need === need).map(programText)]);
}

export function listingAnswer(ds: Dataset, listing: Listing): ToolOutput {
  const { query, place, programs, subject, tables = [] } = listing;
  if (place !== undefined) {
    const found = resolvePlace(ds, place);
    if (!found.ok) return errorOutput(ds, query, `No place matches ${echo(place)}.`, found.candidates);
  }
  const copied = ds.build.copiedAt.slice(0, 10);
  const headline = programs.length === 0
    ? `No listed program matches ${listing.searched}.`
    : `${programs.length} program(s)${subject === undefined ? "" : ` for ${subject}`}.`;
  const starred = tables.some((t) => t.rows.flat().some((cell) => typeof cell === "string" && cell.endsWith(" *")));
  const caveats = [...(place === undefined ? [] : [STATEWIDE]), ...(starred ? [STARRED, CARE_CAVEAT] : [])];
  const found = programs.length > 0
    ? [`These listings are from the Black Wisconsin Data Project site's programs list, copied from the site on ${copied}.`,
      ...programBlocks(listing)]
    : [`Needs listed: ${listing.needsListed.join(", ")}.\nCall list_catalog to see what else the data holds.`];
  const blocks = [
    headline, listing.lead ?? "", ...found, ...tables.map((t) => tableText(t, copied)),
    CONFIRM, caveats.join("\n"), dataLine(ds),
  ];
  return {
    text: blocks.filter(Boolean).join("\n\n"),
    envelope: {
      ...baseEnvelope(ds, "find-help", query), headline, caveats, programs,
      ...(tables.length > 0 ? { tables } : {}),
    },
  };
}

const given = (text: string | undefined): string | undefined => text?.trim() || undefined;

export const findHelp: ToolDef<typeof inputSchema> = {
  name: "find_help",
  title: "Find help",
  description: "Lists programs the Black Wisconsin Data Project links to for a need such as health insurance, "
    + "finding work or buying a home. Filter by need (any part of its name) or area; place never narrows the list. "
    + `For Black-owned businesses use find_business_support. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  run(ds, input) {
    const need = given(input.need);
    const area = given(input.area)?.toLowerCase();
    const open = findPrograms(ds, {}).filter((p) => !HIDDEN_AREAS.has(p.area));
    const programs = findPrograms(ds, { ...(need ? { need } : {}), ...(area ? { area } : {}) })
      .filter((p) => p.area === area || !HIDDEN_AREAS.has(p.area));
    const searched = need ?? area;
    return listingAnswer(ds, {
      query: input, place: input.place, programs,
      subject: need === undefined ? undefined : echo(need),
      searched: searched === undefined ? "this request" : echo(searched),
      needsListed: distinctNeeds(open),
      lead: [need, area].some((word) => word?.toLowerCase() === "safety") ? CRISIS : undefined,
      grouped: searched === undefined,
    });
  },
};
