/** find_help: the programs the site links to. */
import { z } from "zod";
import { nearestEntries } from "../../core/program-words.js";
import { findPrograms, searchWords } from "../../core/programs.js";
import { echo, SOURCE_DATA_NOTE } from "../envelope.js";
import { distinctNeeds, listingAnswer } from "../listing.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({
  need: z.string().optional(),
  area: z.string().optional(),
  place: z.string().optional(),
});

/** The site's own sentence. It goes on every answer: nobody has to use the right word to see it. */
const CRISIS = "If you or someone you know is struggling, call or text 988, any time.";
const BUSINESS = "For business loans, contracts and advice, use find_business_support.";
/** Listings meant for another audience: shown only when the area names them. */
const HIDDEN_AREAS = new Set(["data", "biz"]);

/** Says which words were looked for, after filler is dropped. */
function searchedLine(need: string): string {
  const words = searchWords(need).join(" ");
  if (!words) return "No words were left to search after dropping short and filler words.";
  // echo bounds the person's words; its quotes are trimmed.
  return `Searched each program's need, topic, name, description and "who can use it" line for: ${echo(words).slice(1, -1)}.`;
}

type Programs = ReturnType<typeof findPrograms>;

/** What the word list adds to the literal matches, from the listings this request may see. */
function nearestListings(need: string, open: Programs, literal: Programs): { nearest: Programs; notes: string[] } {
  const entries = nearestEntries(need);
  const wanted = new Set(entries.flatMap((entry) => entry.needs));
  const key = (p: Programs[number]): string => `${p.need}|${p.name}`; // names repeat across needs
  const already = new Set(literal.map(key));
  const nearest = open.filter((p) => wanted.has(p.need) && !already.has(key(p)));
  const shown = new Set(nearest.map((p) => p.need));
  // A note is said only when a listing it speaks about is added.
  const notes = entries.filter((entry) => entry.needs.some((n) => shown.has(n))).flatMap((entry) => entry.note ?? []);
  return { nearest, notes: [...new Set(notes)] };
}

/** Says the person's word found nothing before showing what is nearest. */
function nearestHeadline(need: string, nearest: Programs): string {
  const words = searchWords(need);
  const said = echo(words.join(" ") || need);
  const needs = distinctNeeds(nearest).length;
  return `No listing uses the word${words.length > 1 ? "s" : ""} ${said}. `
    + `${nearest.length} listed under the nearest need${needs > 1 ? "s" : ""}.`;
}

const given = (text: string | undefined): string | undefined => text?.trim() || undefined;

export const findHelp: ToolDef<typeof inputSchema> = {
  name: "find_help",
  title: "Find help",
  description: "Lists programs the Black Wisconsin Data Project links to for a need such as health insurance, "
    + "finding work or buying a home. Filter by area, or by need (words in a listing's own text); "
    + "place never narrows the list. "
    + `For Black-owned businesses use find_business_support. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  always: [CRISIS],
  run(ds, input) {
    const need = given(input.need);
    const area = given(input.area)?.toLowerCase();
    const open = (p: Programs[number]): boolean => !HIDDEN_AREAS.has(p.area);
    const visible = (p: Programs[number]): boolean => p.area === area || open(p);
    const inArea = findPrograms(ds, area ? { area } : {}).filter(visible);
    const programs = findPrograms(ds, { ...(need ? { need } : {}), ...(area ? { area } : {}) }).filter(visible);
    const { nearest, notes } = need === undefined ? { nearest: [], notes: [] } : nearestListings(need, inArea, programs);
    const searched = need ?? area;
    return listingAnswer(ds, {
      query: input, place: input.place, programs, nearest, nearestNotes: notes,
      ...(need !== undefined && nearest.length > 0 ? { nearestOnly: nearestHeadline(need, nearest) } : {}),
      subject: need === undefined ? undefined : echo(need),
      searched: searched === undefined ? "this request" : echo(searched),
      needsListed: distinctNeeds(findPrograms(ds, {}).filter(open)),
      always: CRISIS,
      matched: need === undefined ? undefined : searchedLine(need),
      onMiss: BUSINESS,
      grouped: searched === undefined,
    });
  },
};
