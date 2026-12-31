/** Which sources we may link to but not quote figures from, and how to spot a record that cites one. */
import type { SiteData } from "../../src/data/site-schema.js";
import { TRACKED } from "./tracked-sources.js";

export const CITE_ONLY_TABLES = ["faith", "lgbtq"] as const;
export const CITE_ONLY_LISTS = ["faith"] as const;

/**
 * Terms allow citing with a link only.
 * us-religion-census-2020: ASARB, the copyright holder, says a download "includes permission to use the
 * data for studies or reports or analyses, but does not grant permission to redistribute or repost the
 * data." (https://www.usreligioncensus.org/faq, read 2026-12-31)
 */
export const CITE_ONLY_SOURCE_IDS: readonly string[] = [
  "pew-religious-landscape",
  "williams-institute",
  "us-religion-census-2020",
];

export interface SourceLinks {
  name: string;
  urls: ReadonlyArray<string | null>;
}

const hostOf = (url: string | null): string | undefined => URL.parse(url ?? "")?.hostname.replace(/^www\./, "");

/**
 * Returns a lookup: the cite-only source id a citation (name and link) points to, if any.
 * A match is the publisher in the cited name, or the source's link host (or a subdomain of it).
 */
export function citeOnlyMatcher(records: ReadonlyArray<SourceLinks>) {
  const citeOnly = TRACKED.filter((t) => CITE_ONLY_SOURCE_IDS.includes(t.id)).map((t) => ({
    id: t.id,
    publisher: t.name.split(", ")[0]!.toLowerCase(),
    hosts: records.filter((r) => r.name === t.name).flatMap((r) => r.urls.map(hostOf).filter((h) => h !== undefined)),
  }));
  return (name: string, url: string): string | undefined => {
    const cited = name.toLowerCase();
    const host = hostOf(url);
    return citeOnly.find(
      (s) => cited.includes(s.publisher) || s.hosts.some((h) => host === h || host?.endsWith(`.${h}`)),
    )?.id;
  };
}

type TableKey = keyof SiteData["tables"];
type ListKey = keyof SiteData["lists"]["sections"];

/**
 * A copy of `d` with cite-only figures removed: every row and block in the cite-only sections,
 * and any table row or list block elsewhere that cites a cite-only source. Titles and links stay.
 */
export function reduceCiteOnly(d: SiteData): SiteData {
  const cited = citeOnlyMatcher(d.sources.map((s) => ({ name: s.source, urls: [s.link, s["data link"]] })));
  const tables = Object.fromEntries(
    Object.entries(d.tables).map(([key, rows]) => {
      const all = (CITE_ONLY_TABLES as readonly string[]).includes(key);
      // Allow-list the citation fields, so a new figure field is dropped too.
      return [key, rows.map((row) => (all || cited(row.s, row.u) ? { t: row.t, y: row.y, s: row.s, u: row.u } : row))];
    }),
  ) as Record<TableKey, SiteData["tables"][TableKey]> as SiteData["tables"];
  const sections = Object.fromEntries(
    Object.entries(d.lists.sections).map(([key, blocks]) => {
      const all = (CITE_ONLY_LISTS as readonly string[]).includes(key);
      return [
        key,
        blocks.map((b) => (all || b.sources.some((s) => cited(s.t, s.u)) ? { ...b, rows: [] } : b)),
      ];
    }),
  ) as Record<ListKey, SiteData["lists"]["sections"][ListKey]> as SiteData["lists"]["sections"];
  return { ...d, tables, lists: { ...d.lists, sections } };
}
