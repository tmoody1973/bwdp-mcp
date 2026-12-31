/** Builds the source registry and says which tracked source a published figure comes from. */
import type { SiteData } from "../../src/data/site-schema.js";
import type { LibraryEntry, SourceRecord, SourcesFile } from "../../src/data/source-schema.js";
import { slug } from "./normalize.js";
import { TRACKED, type TrackedSource } from "./tracked-sources.js";

type SiteSource = SiteData["sources"][number];

const RACE_NOT_REPORTED = "Race is not reported";
const LIVE_KINDS = new Set(["API, no key", "Public JSON API v2"]);
const BULK_KINDS = new Set(["API, free key", "Bulk download", "Published export"]);

/** Src text that names a tracked source in other words (TECH_SPEC 6.6 ids). */
const ALIASES: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/^Federal home loan data \(HMDA\)$/, ["hmda", "hmda-loans"]],
  [/^Wisconsin Department of Health Services, (HIV|STI) report$/, ["wi-dhs-hiv-sti"]],
];

/** A census table code such as B18101B: a letter, digits, optional trailing letters. */
const SRC_TABLE = /\btable ([A-Z]\d+[A-Z]*)\b/;

const topicsOf = (s: SiteSource): string[] => s.sections.split(",").map((t) => t.trim());

/** Pairs each site row with its registry entry; throws if the two no longer line up. */
function pairRows(d: SiteData): { site: SiteSource; entry: Readonly<TrackedSource> }[] {
  if (d.sources.length !== TRACKED.length) {
    throw new Error(`Expected ${TRACKED.length} site sources, found ${d.sources.length}`);
  }
  return TRACKED.map((entry, i) => {
    const site = d.sources[i]!;
    if (entry.n !== site.row - 1) {
      throw new Error(`Source "${entry.id}" expects site row ${entry.n + 1}, found row ${site.row}`);
    }
    if (entry.name !== site.source) {
      throw new Error(`Source "${entry.id}" at site row ${site.row}: expected "${entry.name}", found "${site.source}"`);
    }
    if (entry.sections !== site.sections) {
      throw new Error(
        `Source "${entry.id}" at site row ${site.row}: expected sections "${entry.sections}", found "${site.sections}"`,
      );
    }
    return { site, entry };
  });
}

function toRecord(site: SiteSource, entry: Readonly<TrackedSource>, copiedAt: string): SourceRecord {
  const { id, accessMode, connector, cadence, license } = entry;
  const whatItGives = site["what it gives"];
  return {
    id,
    name: site.source,
    // The site has no publisher column: it is the part of the name before the first comma.
    publisher: site.source.split(", ")[0]!,
    topics: topicsOf(site),
    whatItGives,
    pageUrl: site.link,
    dataUrl: site["data link"] || null,
    accessMode,
    connector,
    cadence,
    updater: site.updater || null,
    newestData: site["newest data"],
    siteLastUpdated: site["last updated"],
    lastIngested: copiedAt,
    ingestKind: "site-copy",
    ...(whatItGives.includes(RACE_NOT_REPORTED) ? { raceNote: RACE_NOT_REPORTED } : {}),
    license,
    caveats: [],
    tracked: true,
  };
}

function libraryMode(kind: string): LibraryEntry["accessMode"] {
  if (LIVE_KINDS.has(kind)) return "live";
  return BULK_KINDS.has(kind) ? "bulk" : "registry";
}

/** A repeated name gets "-2", "-3"... in site order. */
function toLibrary(entries: SiteData["library"]): LibraryEntry[] {
  const slugs = entries.map((e) => slug(e.n));
  return entries.map((e, i) => {
    const nth = slugs.slice(0, i + 1).filter((s) => s === slugs[i]).length;
    const id = `lib:${slugs[i]}${nth > 1 ? `-${nth}` : ""}`;
    return { ...e, id, accessMode: libraryMode(e.k) };
  });
}

export function buildSources(d: SiteData, copiedAt: string): SourcesFile {
  return {
    tracked: pairRows(d).map(({ site, entry }) => toRecord(site, entry, copiedAt)),
    library: toLibrary(d.library),
  };
}

interface Row {
  src: string;
  u: string;
  area: string;
}

export function makeResolver(d: SiteData) {
  const rows = pairRows(d).map(({ site, entry }) => ({
    id: entry.id,
    name: site.source,
    urls: [site.link, site["data link"]],
    topics: topicsOf(site),
    tables: entry.tables,
  }));
  type Candidate = (typeof rows)[number];

  // In order: the first rule with any match wins.
  const rules: ((row: Row) => Candidate[])[] = [
    // Several sources can share a link: the one the row names wins.
    ({ src, u }) => {
      const linked = rows.filter((s) => s.urls.includes(u));
      const named = linked.filter((s) => s.name === src);
      return named.length > 0 ? named : linked;
    },
    ({ src }) => rows.filter((s) => s.name === src),
    // The source that lists the census table named in src.
    ({ src }) => {
      const code = SRC_TABLE.exec(src)?.[1];
      return code ? rows.filter((s) => s.tables.includes(code)) : [];
    },
    ({ src }) => {
      const ids = ALIASES.find(([pattern]) => pattern.test(src))?.[1] ?? [];
      return rows.filter((s) => ids.includes(s.id));
    },
    // An empty src is a prefix of every name, so it must match nothing.
    ({ src }) => rows.filter((s) => src !== "" && (s.name.startsWith(src) || src.startsWith(s.name))),
  ];

  /** The tracked id and the rule (1 to 5) that found it. */
  function explain(row: Row): { id: string; rule: number } {
    for (const [i, rule] of rules.entries()) {
      const found = rule(row);
      // `rows` is in site order, so the fallback is the lowest `n`.
      const best = found.find((s) => s.topics.includes(row.area)) ?? found[0];
      if (best) return { id: best.id, rule: i + 1 };
    }
    throw new Error(`No tracked source for "${row.src}" (${row.u})`);
  }

  return Object.assign((row: Row): string => explain(row).id, { explain });
}
