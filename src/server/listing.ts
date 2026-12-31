/** The answer layout find_help and find_business_support share: program blocks, tables, caveats. */
import { CONFIRM, isStale, programText } from "../core/programs.js";
import type { Envelope, ToolOutput } from "../core/types.js";
import { resolvePlace } from "../data/catalog.js";
import type { Dataset, Place } from "../data/load.js";
import { baseEnvelope, CARE_CAVEAT, dataLine, echo, errorOutput, mdTable } from "./envelope.js";

const SCOPE = "The site does not sort programs by county. Some serve only certain areas; read each description.";
const STARRED = "* means use with caution.";
const NEAREST = "Nearest listed need, from this project's own word list (not the site's)";
/** Names each one, so a reader of the structured data can tell them from the literal matches. */
const chosenCaveat = (nearest: Programs): string =>
  `Listings under "Nearest listed need" were chosen by this project's word list, not by the site: `
  + `${nearest.map((p) => `${p.name} (${p.need})`).join("; ")}.`;

type Programs = NonNullable<Envelope["programs"]>;
type Table = NonNullable<Envelope["tables"]>[number];
type Listing = {
  query: Record<string, unknown>; place?: string | undefined; programs: Programs;
  /** What was asked for, as each headline should say it. */
  subject?: string | undefined; searched: string; needsListed: string[];
  /** A line that goes directly under the headline of every answer, errors included. Also a caveat. */
  always?: string;
  /** How the programs were matched. */
  matched?: string | undefined;
  /** Listings the word list added: never counted as matches, and printed under their own line. */
  nearest?: Programs;
  /** What a reader must know about the added listings; printed under their line and kept as caveats. */
  nearestNotes?: string[];
  /** The headline when only the word list found something. */
  nearestOnly?: string;
  /** A line beside the needs list when nothing matched. */
  onMiss?: string;
  tables?: Table[]; grouped?: boolean; now?: Date;
};

export const distinctNeeds = (programs: Programs): string[] => [...new Set(programs.map((p) => p.need))];

/** The site's tables are Wisconsin-wide, so each one says so. */
function statewide(tables: Table[], place: Place | undefined): Table[] {
  const scope = place && place.id !== "state" ? "Statewide figures, not for this county." : "Statewide figures.";
  return tables.map((table) => ({ ...table, note: [scope, table.note].filter(Boolean).join(" ") }));
}

function tableText(table: Table, copied: string): string {
  const sources = (table.sources ?? [])
    .map(({ t, u }) => `Source: ${t}, ${u} (copied from the site on ${copied})`);
  return [`### ${table.title}`, mdTable(table.heads, table.rows), table.note ?? "", ...sources].join("\n");
}

function programBlocks({ programs, grouped }: Listing, now: Date): string[] {
  const block = (p: Programs[number]): string => programText(p, now);
  if (!grouped) return programs.map(block);
  return distinctNeeds(programs).flatMap((need) =>
    [`### ${need}`, ...programs.filter((p) => p.need === need).map(block)]);
}

function nearestBlocks({ nearest = [], nearestNotes = [] }: Listing, now: Date): string[] {
  if (nearest.length === 0) return [];
  const line = [`${NEAREST}: ${distinctNeeds(nearest).join(", ")}.`, ...nearestNotes].join("\n");
  return [line, ...nearest.map((p) => programText(p, now))];
}

function foundBlocks(listing: Listing, copied: string, now: Date): string[] {
  const { programs, nearest = [] } = listing;
  const from = `These listings are from the Black Wisconsin Data Project site's programs list, copied from the site on ${copied}.`;
  const needs = [
    `Needs listed: ${listing.needsListed.join(", ")}.`,
    listing.onMiss,
    "Call list_catalog to see what else the data holds.",
  ].filter(Boolean).join("\n");
  return [
    ...(programs.length + nearest.length > 0 ? [from] : []),
    ...programBlocks(listing, now),
    ...nearestBlocks(listing, now),
    ...(programs.length === 0 ? [needs] : []),
  ];
}

function headlineFor({ programs, nearest = [], nearestOnly, subject, searched }: Listing): string {
  if (programs.length === 0) {
    return nearest.length > 0 && nearestOnly ? nearestOnly : `No listed program matches ${searched}.`;
  }
  return `${programs.length} program(s)${subject === undefined ? "" : ` for ${subject}`}.`;
}

/** An error keeps the line that goes on every answer. */
function unknownPlace(ds: Dataset, { query, always }: Listing, input: string, candidates: string[]): ToolOutput {
  const out = errorOutput(ds, query, `No place matches ${echo(input)}.`, candidates);
  if (!always) return out;
  const { headline } = out.envelope;
  return {
    ...out,
    text: [headline, always, out.text.slice(headline.length + 1)].join("\n"),
    envelope: { ...out.envelope, caveats: [always] },
  };
}

export function listingAnswer(ds: Dataset, listing: Listing): ToolOutput {
  const { query, programs, nearest = [], always, now = new Date() } = listing;
  const listed = [...programs, ...nearest];
  const found = listing.place === undefined ? undefined : resolvePlace(ds, listing.place);
  if (found && !found.ok) return unknownPlace(ds, listing, listing.place!, found.candidates);
  const place = found?.value;
  const copied = ds.build.copiedAt.slice(0, 10);
  const headline = headlineFor(listing);
  const tables = statewide(listing.tables ?? [], place);
  const starred = tables.some((t) => t.rows.flat().some((cell) => typeof cell === "string" && cell.endsWith(" *")));
  const caveats = [
    ...(nearest.length > 0 ? [chosenCaveat(nearest), ...(listing.nearestNotes ?? [])] : []),
    ...(listed.length > 0 ? [SCOPE] : []),
    ...(place ? [`This list is not filtered to ${place.name}.`] : []),
    ...(starred ? [STARRED, CARE_CAVEAT] : []),
  ];
  const blocks = [
    headline, always, listing.matched, ...foundBlocks(listing, copied, now),
    ...tables.map((t) => tableText(t, copied)), CONFIRM, caveats.join("\n"), dataLine(ds),
  ];
  const envelope = baseEnvelope(ds, "find-help", query);
  // Prefixed so a program is never read as a source id.
  const stale = [...new Set(listed.filter((p) => isStale(p.checked, now)).map((p) => `program:${p.name}`))];
  return {
    text: blocks.filter(Boolean).join("\n\n"),
    envelope: {
      ...envelope, headline, programs: listed, caveats: always ? [always, ...caveats] : caveats,
      dataStatus: { ...envelope.dataStatus, stale },
      ...(tables.length > 0 ? { tables } : {}),
    },
  };
}
