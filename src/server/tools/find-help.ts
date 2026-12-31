/** find_help: the programs the site links to. */
import { z } from "zod";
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

const given = (text: string | undefined): string | undefined => text?.trim() || undefined;

export const findHelp: ToolDef<typeof inputSchema> = {
  name: "find_help",
  title: "Find help",
  description: "Lists programs the Black Wisconsin Data Project links to for a need such as health insurance, "
    + "finding work or buying a home. Filter by area, or by need (words in a listing's own text); "
    + "place never narrows the list. "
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
      always: CRISIS,
      matched: need === undefined ? undefined : searchedLine(need),
      onMiss: BUSINESS,
      grouped: searched === undefined,
    });
  },
};
