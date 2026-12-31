/**
 * `pnpm audit:sources`: checks the committed source registry and every figure's
 * source pointer. Offline: it never opens a link.
 *
 * Not checked: the spec's `reportsBlackSeparately` field (the site does not publish it).
 */
import { readFileSync } from "node:fs";
import type { Bwdp } from "../src/data/schema.js";
import type { LibraryEntry, SourceRecord, SourcesFile } from "../src/data/source-schema.js";
import {
  CITE_ONLY_LISTS,
  CITE_ONLY_SOURCE_IDS,
  CITE_ONLY_TABLES,
  citeOnlyMatcher,
} from "./lib/cite-only.js";
import { LIVE_ENDPOINTS, type LiveEndpoint } from "../src/live/registry.js";
import { isMain } from "./lib/is-main.js";

const EXPECTED_TRACKED = 47;
const EXPECTED_LIBRARY = 278;
const EXPECTED_MODES = { live: 9, bulk: 21, manual: 17 } as const;
const CITATION_FIELDS: readonly string[] = ["t", "y", "s", "u"];

const blank = (value: unknown): boolean => typeof value !== "string" || value.trim() === "";

function isWebLink(value: string | undefined): boolean {
  const url = URL.parse(value ?? "");
  return url?.protocol === "https:" || url?.protocol === "http:";
}

function countProblems({ tracked, library }: SourcesFile): string[] {
  const problems: string[] = [];
  if (tracked.length !== EXPECTED_TRACKED)
    problems.push(`expected ${EXPECTED_TRACKED} tracked sources, found ${tracked.length}`);
  if (library.length !== EXPECTED_LIBRARY)
    problems.push(`expected ${EXPECTED_LIBRARY} library entries, found ${library.length}`);
  for (const [mode, expected] of Object.entries(EXPECTED_MODES)) {
    const found = tracked.filter((t) => t.accessMode === mode).length;
    if (found !== expected)
      problems.push(`expected ${expected} "${mode}" tracked sources, found ${found}`);
  }
  return problems;
}

function duplicateIdProblems({ tracked, library }: SourcesFile): string[] {
  const ids = [...tracked, ...library].map((s) => s.id);
  const repeated = new Set(ids.filter((id, i) => ids.indexOf(id) !== i));
  return [...repeated].map((id) => `id "${id}" is used by more than one source`);
}

function trackedProblems(source: SourceRecord): string[] {
  const who = `tracked source "${source.id}"`;
  const citeOnly = CITE_ONLY_SOURCE_IDS.includes(source.id);
  const marked = source.license === "cite-only";
  const rules: ReadonlyArray<readonly [boolean, string]> = [
    [blank(source.name), "has no name"],
    [!isWebLink(source.pageUrl), "has no web link (http or https)"],
    [blank(source.connector), "has no connector (how it gets loaded)"],
    [blank(source.newestData), "does not say how new its data is"],
    [blank(source.cadence), "does not say how often it updates"],
    [citeOnly && !marked, "must be marked cite-only"],
    [!citeOnly && marked, "is marked cite-only but is not on the cite-only list"],
  ];
  return rules.filter(([broken]) => broken).map(([, what]) => `${who} ${what}`);
}

function libraryProblems(entry: LibraryEntry): string[] {
  const who = `library entry "${entry.id}"`;
  return [
    ...(blank(entry.n) ? [`${who} has no name`] : []),
    ...(isWebLink(entry.u) ? [] : [`${who} has no web link (http or https)`]),
  ];
}

function pointerProblems(who: string, sourceId: string, tracked: ReadonlySet<string>): string[] {
  if (CITE_ONLY_SOURCE_IDS.includes(sourceId))
    return [`${who} uses cite-only source "${sourceId}"; we may link to it but not show its figures`];
  return tracked.has(sourceId) ? [] : [`${who} points at "${sourceId}", which is not a tracked source`];
}

function figureProblems(s: SourcesFile, bwdp: Bwdp): string[] {
  const tracked = new Set(s.tracked.map((t) => t.id));
  return [
    ...bwdp.published.flatMap((p, i) =>
      pointerProblems(`published row ${i + 1} ("${p.t}", ${p.place})`, p.sourceId, tracked),
    ),
    ...bwdp.measures.flatMap((m) => pointerProblems(`measure "${m.id}"`, m.sourceId, tracked)),
  ];
}

type Matcher = ReturnType<typeof citeOnlyMatcher>;

/** Cite-only tables and rows may hold titles and links only; every other row needs its figure. */
function tableProblems(bwdp: Bwdp, cited: Matcher): string[] {
  return Object.entries(bwdp.tables).flatMap(([key, rows]) =>
    rows.flatMap((row, i) => {
      const who = `table "${key}" row ${i + 1} ("${row.t}")`;
      const citeOnly = (CITE_ONLY_TABLES as readonly string[]).includes(key) || cited(row.s, row.u);
      if (!citeOnly) return row.v === undefined ? [`${who} has no figure`] : [];
      return Object.keys(row)
        .filter((field) => !CITATION_FIELDS.includes(field))
        .map((field) => `${who} keeps a figure from a cite-only source (field "${field}")`);
    }),
  );
}

function listProblems(bwdp: Bwdp, cited: Matcher): string[] {
  return Object.entries(bwdp.lists.sections).flatMap(([key, blocks]) => {
    const all = (CITE_ONLY_LISTS as readonly string[]).includes(key);
    return blocks
      .filter((b) => b.rows.length > 0 && (all || b.sources.some((s) => cited(s.t, s.u))))
      .map((b) => `list "${key}" block "${b.title}" keeps rows from a cite-only source; it must have none`);
  });
}

/** These records always carry a figure, so a cite-only one must not exist at all. */
function recordProblems(bwdp: Bwdp, cited: Matcher): string[] {
  const records = [
    ...bwdp.published.map((r, i) => ({ who: `published row ${i + 1}`, name: r.src, url: r.u })),
    ...bwdp.diaspora.map((r, i) => ({ who: `diaspora row ${i + 1}`, name: r.s, url: r.u })),
    ...bwdp.colleges.map((r, i) => ({ who: `college row ${i + 1}`, name: r.src, url: r.u })),
  ];
  return records.flatMap(({ who, name, url }) => {
    const id = cited(name, url);
    return id ? [`${who} cites "${id}"; we may link to it but not show its figures`] : [];
  });
}

/** An audit of nothing must not pass. */
function emptyProblems(bwdp: Bwdp): string[] {
  return (["published", "measures", "places"] as const)
    .filter((key) => !bwdp[key]?.length)
    .map((key) => `bwdp.json has no ${key}; there is nothing to audit`);
}

/** Every problem found, in plain words. Empty when clean. */
/** Every address the project may call must fill a source the site tracks. */
export function liveEndpointProblems(tracked: ReadonlySet<string>, endpoints: readonly LiveEndpoint[] = LIVE_ENDPOINTS): string[] {
  return endpoints.flatMap((e) => {
    const unknown = e.sourceIds.filter((id) => !tracked.has(id));
    return unknown.length === 0 ? [] : [`live endpoint "${e.id}" names a source that is not tracked: ${unknown.join(", ")}`];
  });
}

export function auditSources(s: SourcesFile, bwdp: Bwdp): string[] {
  const empty = emptyProblems(bwdp);
  // The figure checks walk these lists, so stop here when one is missing.
  if (empty.length > 0) return empty;
  const cited = citeOnlyMatcher(s.tracked.map((t) => ({ name: t.name, urls: [t.pageUrl, t.dataUrl] })));
  return [
    ...countProblems(s),
    ...duplicateIdProblems(s),
    ...s.tracked.flatMap(trackedProblems),
    ...s.library.flatMap(libraryProblems),
    ...figureProblems(s, bwdp),
    ...tableProblems(bwdp, cited),
    ...listProblems(bwdp, cited),
    ...recordProblems(bwdp, cited),
    ...liveEndpointProblems(new Set(s.tracked.map((t) => t.id))),
  ];
}

export function auditReport(s: SourcesFile, bwdp: Bwdp): { lines: string[]; code: 0 | 1 } {
  const problems = auditSources(s, bwdp);
  if (problems.length > 0) return { lines: problems, code: 1 };
  const ok = `audit:sources OK: ${s.tracked.length} tracked, ${s.library.length} library, ${bwdp.published.length} published rows linked`;
  return { lines: [ok], code: 0 };
}

const readData = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), "utf8"));

if (isMain(import.meta.url)) {
  // Read unparsed on purpose: the audit names the broken record, a schema error would not.
  const report = auditReport(readData("sources.json") as SourcesFile, readData("bwdp.json") as Bwdp);
  const out = report.code === 0 ? process.stdout : process.stderr;
  out.write(`${report.lines.join("\n")}\n`);
  process.exitCode = report.code;
}
