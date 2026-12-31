/** The answer layout find_help and find_business_support share: program blocks, tables, caveats. */
import { CONFIRM, isStale, programText } from "../core/programs.js";
import type { Envelope, ToolOutput } from "../core/types.js";
import { resolvePlace } from "../data/catalog.js";
import type { Dataset, Place } from "../data/load.js";
import { baseEnvelope, CARE_CAVEAT, dataLine, echo, errorOutput, mdTable } from "./envelope.js";

const SCOPE = "The site does not sort programs by county. Some serve only certain areas; read each description.";
const STARRED = "* means use with caution.";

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

function foundBlocks(listing: Listing, copied: string, now: Date): string[] {
  if (listing.programs.length === 0) {
    return [[
      `Needs listed: ${listing.needsListed.join(", ")}.`,
      listing.onMiss,
      "Call list_catalog to see what else the data holds.",
    ].filter(Boolean).join("\n")];
  }
  return [
    `These listings are from the Black Wisconsin Data Project site's programs list, copied from the site on ${copied}.`,
    ...programBlocks(listing, now),
  ];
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
  const { query, programs, subject, always, now = new Date() } = listing;
  const found = listing.place === undefined ? undefined : resolvePlace(ds, listing.place);
  if (found && !found.ok) return unknownPlace(ds, listing, listing.place!, found.candidates);
  const place = found?.value;
  const copied = ds.build.copiedAt.slice(0, 10);
  const headline = programs.length === 0
    ? `No listed program matches ${listing.searched}.`
    : `${programs.length} program(s)${subject === undefined ? "" : ` for ${subject}`}.`;
  const tables = statewide(listing.tables ?? [], place);
  const starred = tables.some((t) => t.rows.flat().some((cell) => typeof cell === "string" && cell.endsWith(" *")));
  const caveats = [
    ...(programs.length > 0 ? [SCOPE] : []),
    ...(place ? [`This list is not filtered to ${place.name}.`] : []),
    ...(starred ? [STARRED, CARE_CAVEAT] : []),
  ];
  const blocks = [
    headline, always, listing.matched, ...foundBlocks(listing, copied, now),
    ...tables.map((t) => tableText(t, copied)), CONFIRM, caveats.join("\n"), dataLine(ds),
  ];
  const envelope = baseEnvelope(ds, "find-help", query);
  // Prefixed so a program is never read as a source id.
  const stale = [...new Set(programs.filter((p) => isStale(p.checked, now)).map((p) => `program:${p.name}`))];
  return {
    text: blocks.filter(Boolean).join("\n\n"),
    envelope: {
      ...envelope, headline, programs, caveats: always ? [always, ...caveats] : caveats,
      dataStatus: { ...envelope.dataStatus, stale },
      ...(tables.length > 0 ? { tables } : {}),
    },
  };
}
