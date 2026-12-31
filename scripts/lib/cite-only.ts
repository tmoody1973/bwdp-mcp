import type { SiteData } from "../../src/data/site-schema.js";

export const CITE_ONLY_TABLES = ["faith", "lgbtq"] as const;
export const CITE_ONLY_LISTS = ["faith"] as const;

/** A copy of `d` with cite-only figures removed; titles, sources and links stay. */
export function reduceCiteOnly(d: SiteData): SiteData {
  const tables = { ...d.tables };
  // Allow-list the citation fields, so a new figure field is dropped too.
  for (const key of CITE_ONLY_TABLES)
    tables[key] = d.tables[key].map(({ t, y, s, u }) => ({ t, y, s, u }));
  const sections = { ...d.lists.sections };
  for (const key of CITE_ONLY_LISTS)
    sections[key] = d.lists.sections[key].map((block) => ({ ...block, rows: [] }));
  return { ...d, tables, lists: { ...d.lists, sections } };
}
