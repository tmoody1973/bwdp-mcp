/** Reshapes the raw site data into the figures file. Values pass through as stored. */
import { ACS_CORE_ID, HMDA_ID, type Bwdp } from "../../src/data/schema.js";
import type { SiteData } from "../../src/data/site-schema.js";

type ResolveSourceId = (row: { src: string; u: string; area: string }) => string;

export function slug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** A measure with no census table is the home-loan one. */
function describeMeasure(m: SiteData["measures"][number]): Bwdp["measures"][number] {
  const kind = m.table === undefined ? "hmda" : "acs";
  return {
    ...m,
    kind,
    unit: m.id === "income" ? "usd" : "rate",
    sourceId: kind === "hmda" ? HMDA_ID : ACS_CORE_ID,
  };
}

/** Two different titles with one slug would silently merge two measures. */
function assertNoSlugClash(titles: string[]): void {
  const seen = new Map<string, string>();
  for (const title of titles) {
    const key = slug(title);
    const other = seen.get(key);
    if (other !== undefined && other !== title) {
      throw new Error(`Titles "${other}" and "${title}" share the id "p:${key}"`);
    }
    seen.set(key, title);
  }
}

/** A row must name "state" or a known place, once per measure and place. */
function assertPublishedPlaces(d: SiteData): void {
  const places = new Set(["state", ...d.places.map((p) => p.id)]);
  const seen = new Set<string>();
  for (const row of d.published) {
    if (!places.has(row.place)) throw new Error(`Published row "${row.t}" names unknown place "${row.place}"`);
    const key = `${slug(row.t)} ${row.place}`;
    if (seen.has(key)) throw new Error(`There are two published rows for "${row.t}" in place "${row.place}"`);
    seen.add(key);
  }
}

export function normalizeBwdp(d: SiteData, resolveSourceId: ResolveSourceId): Omit<Bwdp, "pageNotes" | "newest"> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- these two are dropped on purpose
  const { sources: _sources, library: _library, ...kept } = d;
  assertNoSlugClash(d.published.map((r) => r.t));
  assertPublishedPlaces(d);
  return {
    ...kept,
    measures: d.measures.map(describeMeasure),
    published: d.published.map((r) => ({
      ...r,
      id: `p:${slug(r.t)}`,
      sourceId: resolveSourceId({ src: r.src, u: r.u, area: r.area }),
    })),
  };
}
