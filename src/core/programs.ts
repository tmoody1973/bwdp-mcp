/** The site's program listings: find them, and write one out. Nothing is added to what a record says. */
import type { Dataset } from "../data/load.js";
import { cleanSourceText } from "../server/envelope.js";
import type { Envelope } from "./types.js";

export const CONFIRM = "Always confirm details with the program.";

type Program = NonNullable<Envelope["programs"]>[number];
type Resource = Dataset["bwdp"]["resources"][number];

/** An empty field stays empty, so it is never printed as a bare marker. */
const clean = (text: string): string => (text.trim() === "" ? "" : cleanSourceText(text));

/** Links and the phone numbers inside descriptions are kept exactly as stored. */
const toProgram = (r: Resource): Program => ({
  area: r.area, need: r.need, name: r.name,
  link: /^https?:\/\//i.test(r.link) ? r.link : "",
  whatItDoes: clean(r["what it does"]), whoCanUse: clean(r["who can use it"]), cost: clean(r.cost),
  checked: r.checked,
});

/** How the site decides a listing may be out of date, and how it writes the date. */
const STALE_DAYS = 183;
const checkedAt = (checked: string): Date => new Date(`${checked}T12:00`);
export const isStale = (checked: string, now: Date = new Date()): boolean =>
  (now.getTime() - checkedAt(checked).getTime()) / 864e5 > STALE_DAYS;

function checkedLine(checked: string, now: Date): string {
  const date = checkedAt(checked);
  if (Number.isNaN(date.getTime())) return "";
  const day = date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return `Last checked by the site on ${day}${isStale(checked, now) ? ". This may be out of date." : ""}`;
}

const tokens = (text: string): string[] => text.toLowerCase().replace(/['\u2019]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Literal matching of the person's words against the record's own text. A word matches where a word starts,
 * or as two or three neighbouring words run together ("childcare" for "child care").
 */
function matches(fields: string[], request: string): boolean {
  const split = fields.map(tokens);
  const starts = split.flat();
  const joined = new Set(split.flatMap((words) =>
    words.flatMap((_, i) => [words.slice(i, i + 2).join(""), words.slice(i, i + 3).join("")])));
  const has = (word: string): boolean => starts.some((s) => s.startsWith(word)) || joined.has(word) || joined.has(`${word}s`);
  const words = tokens(request);
  return words.length > 0 && (words.every(has) || has(words.join("")));
}

/** `area` must equal the row's; `need` is matched by `matches`. Site order; filters only narrow. */
export function findPrograms(ds: Dataset, f: { area?: string; need?: string }): NonNullable<Envelope["programs"]> {
  const area = f.area?.toLowerCase();
  const { need } = f;
  const fields = (r: Resource): string[] =>
    [r.need, r.area, ds.topicById.get(r.area)?.t ?? "", r.name, r["what it does"], r["who can use it"]];
  return ds.bwdp.resources
    .filter((r) => area === undefined || r.area.toLowerCase() === area)
    .filter((r) => need === undefined || matches(fields(r), need))
    .sort((a, b) => a.row - b.row)
    .map(toProgram);
}

export function programText(p: Program, now: Date = new Date()): string {
  return [
    p.whatItDoes ? `**${p.name}** - ${p.whatItDoes}` : `**${p.name}**`,
    p.whoCanUse && `Who can use it: ${p.whoCanUse}`,
    p.cost && `Cost: ${p.cost}`,
    p.link && `Link: ${p.link}`,
    checkedLine(p.checked, now),
  ].filter(Boolean).join("\n");
}
