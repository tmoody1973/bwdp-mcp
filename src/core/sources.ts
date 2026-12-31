/** The tracked sources and the research library: find records and write one out. Nothing is added to them. */
import { allMeasures, type MeasureRef } from "../data/catalog.js";
import type { Dataset } from "../data/load.js";
import type { LibraryEntry, SourceRecord } from "../data/source-schema.js";
import { cleanSourceText } from "../server/envelope.js";

export const NOT_FETCHED = "This server has not fetched this source itself yet. Dates are the site's.";
export const LIBRARY_NOTE = "A library entry is a link to someone else's work. This server does not summarize its findings.";
export const CITE_ONLY = "This source may be cited but not copied. Read the figures at the link.";
export const NOT_COPIED = "not copied";

const words = (text: string): string[] => text.toLowerCase().replace(/['\u2019]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];

/** Every word of the query starts a word of one of the fields. A query with no letters or digits matches nothing. */
function matches(fields: string[], query: string | undefined): boolean {
  if (query === undefined || query.trim() === "") return true;
  const have = fields.flatMap(words);
  const want = words(query);
  return want.length > 0 && want.every((w) => have.some((h) => h.startsWith(w)));
}

const lower = (text: string): string => text.trim().toLowerCase();

/** A topic answers to its id and to its title, so "money" and "Income and Lending" are the same filter. */
function topicKeys(ds: Dataset, topics: string[]): string[] {
  return topics.flatMap((topic) => {
    const known = ds.bwdp.topics.find((t) => lower(t.id) === lower(topic) || lower(t.t) === lower(topic));
    return known ? [lower(known.id), lower(known.t)] : [lower(topic)];
  });
}

export function searchTracked(
  ds: Dataset, f: { query?: string; topics?: string[]; accessMode?: string[] },
): SourceRecord[] {
  const topics = f.topics?.length ? new Set(topicKeys(ds, f.topics)) : undefined;
  return ds.sources.tracked.filter((s) =>
    matches([s.name, s.whatItGives], f.query)
    && (!topics || s.topics.some((t) => topics.has(lower(t))))
    && (!f.accessMode?.length || f.accessMode.includes(s.accessMode)));
}

export function searchLibrary(
  ds: Dataset, f: { query?: string; topic?: string; kind?: string; publisher?: string },
): LibraryEntry[] {
  const topics = f.topic === undefined ? undefined : new Set(topicKeys(ds, [f.topic]));
  const { kind, publisher } = f;
  return ds.sources.library.filter((l) =>
    matches([l.n, l.w, l.p], f.query)
    && (!topics || topics.has(lower(l.t)))
    && (kind === undefined || lower(l.k) === lower(kind))
    && matches([l.p], publisher));
}

export function measuresFedBy(ds: Dataset, sourceId: string): MeasureRef[] {
  return allMeasures(ds).filter((m) => m.sourceIds.includes(sourceId));
}

const host = (url: string): string => new URL(url).hostname.replace(/^www\./, "");

/** A library entry is cite-only when a cite-only source has its publisher or its web address. */
function isCiteOnly(ds: Dataset, l: LibraryEntry): boolean {
  const cited = ds.sources.tracked.filter((s) => s.license === "cite-only");
  return cited.some((s) => lower(s.publisher) === lower(l.p) || host(s.pageUrl) === host(l.u));
}

const web = (url: string | null): string | null => (url !== null && /^https?:\/\//i.test(url) ? url : null);
const copiedOn = (citeOnly: boolean, timestamp: string | null): string =>
  citeOnly || timestamp === null ? NOT_COPIED : timestamp.slice(0, 10);

export function trackedRecord(s: SourceRecord) {
  return {
    id: s.id, name: s.name, publisher: s.publisher, topics: [...s.topics],
    whatItGives: cleanSourceText(s.whatItGives), pageUrl: web(s.pageUrl), dataUrl: web(s.dataUrl),
    accessMode: s.accessMode, newestData: s.newestData, license: s.license, tracked: true,
    copiedOn: copiedOn(s.license === "cite-only", s.lastIngested),
  };
}

export function libraryRecord(ds: Dataset, l: LibraryEntry) {
  const citeOnly = isCiteOnly(ds, l);
  return {
    id: l.id, name: l.n, publisher: l.p, topics: [l.t], whatItGives: cleanSourceText(l.w),
    pageUrl: web(l.u), dataUrl: web(l.a), accessMode: l.accessMode, kind: l.k, newestData: null,
    license: citeOnly ? "cite-only" : null, tracked: false, siteAccessed: l.c,
    copiedOn: copiedOn(citeOnly, ds.build.copiedAt),
  };
}

export type SourceView = ReturnType<typeof trackedRecord> | ReturnType<typeof libraryRecord>;

export function sourceBlock(r: SourceView): string {
  return [
    `**${r.name}** (id: ${r.id})`,
    `Publisher: ${r.publisher}`,
    `What it gives: ${r.whatItGives}`,
    "kind" in r
      ? `Research library entry. Topic: ${r.topics.join(", ")}. Kind: ${r.kind}. Access: ${r.accessMode}.`
      : `Tracked source. Topics: ${r.topics.join(", ")}. Access: ${r.accessMode}. License: ${r.license}.`,
    "siteAccessed" in r
      ? `Accessed by the site: ${r.siteAccessed}. Copied on: ${r.copiedOn}`
      : `Newest data: ${r.newestData}. Copied on: ${r.copiedOn}`,
    r.pageUrl && `Link: ${r.pageUrl}`,
    r.dataUrl && r.dataUrl !== r.pageUrl && `Data link: ${r.dataUrl}`,
    r.license === "cite-only" && CITE_ONLY,
  ].filter(Boolean).join("\n");
}
