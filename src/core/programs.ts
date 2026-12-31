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

/** `area` must equal the row's; `need` is any part of the row's. Site order; filters only narrow. */
export function findPrograms(ds: Dataset, f: { area?: string; need?: string }): NonNullable<Envelope["programs"]> {
  const area = f.area?.toLowerCase();
  const need = f.need?.toLowerCase();
  return ds.bwdp.resources
    .filter((r) => area === undefined || r.area.toLowerCase() === area)
    .filter((r) => need === undefined || r.need.toLowerCase().includes(need))
    .sort((a, b) => a.row - b.row)
    .map(toProgram);
}

export function programText(p: Program): string {
  return [
    p.whatItDoes ? `**${p.name}** - ${p.whatItDoes}` : `**${p.name}**`,
    p.whoCanUse && `Who can use it: ${p.whoCanUse}`,
    p.cost && `Cost: ${p.cost}`,
    p.link && `Link: ${p.link} (link checked ${p.checked})`,
  ].filter(Boolean).join("\n");
}
