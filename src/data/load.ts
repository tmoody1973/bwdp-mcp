/** Read, validate, merge the national figures into the state record, index and freeze. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { EnvelopeValue } from "../core/types.js";
import { Bwdp, BuildFile } from "./schema.js";
import { ChecksFile, type Finding } from "./checks-schema.js";
import { ACS_CORE_ID } from "./schema.js";
import { SourcesFile, type SourceRecord, type LibraryEntry } from "./source-schema.js";

export type Measure = Bwdp["measures"][number];
export type Topic = Bwdp["topics"][number];
export type PublishedRow = Bwdp["published"][number];
type RawPlace = Bwdp["places"][number];
type Groups = RawPlace["m"][keyof RawPlace["m"]];
/** `us` is added to the state record after validation. */
export type Place = Omit<RawPlace, "m"> & { m: Record<string, Groups & { us?: Groups["b"] | null }> };
export type PublishedMeasure = {
  id: string; t: string; area: string; unit: "%" | "" | "$" | "$M"; better: "high" | "low" | "";
  sourceIds: string[];
};
export type Check = NonNullable<EnvelopeValue["check"]>;
export const checkKey = (placeId: string, measureId: string, group: "b" | "pb"): string =>
  `${placeId} ${measureId} ${group}`;
export type Dataset = Readonly<{
  bwdp: Omit<Bwdp, "places"> & { places: Place[] }; sources: SourcesFile; build: BuildFile;
  placeById: ReadonlyMap<string, Place>; measureById: ReadonlyMap<string, Measure>;
  publishedById: ReadonlyMap<string, readonly PublishedRow[]>; // "p:slug" -> rows for every place
  publishedMeasures: readonly PublishedMeasure[];
  topicById: ReadonlyMap<string, Topic>;
  trackedById: ReadonlyMap<string, SourceRecord>; libraryById: ReadonlyMap<string, LibraryEntry>;
  checks: ReadonlyMap<string, Check>; // by checkKey; only findings about the figures now held
}>;

function readValidated<T>(path: string, schema: z.ZodType<T>): T {
  try {
    return schema.parse(JSON.parse(readFileSync(path, "utf8")));
  } catch (error) {
    const reason = error instanceof z.ZodError ? z.prettifyError(error) : String(error);
    throw new Error(`Could not load ${path}: ${reason}`, { cause: error });
  }
}

/** A half-finished copy or a hand edit can still be valid JSON, so the bytes themselves are checked. */
function assertChecksum(path: string, expected: string): void {
  if (createHash("sha256").update(readFileSync(path)).digest("hex") !== expected)
    throw new Error("data/bwdp.json does not match the checksum in data/build.json; regenerate with pnpm extract");
}

function withNation(place: RawPlace, nation: Bwdp["nation"]): Place {
  if (place.id !== "state") return place;
  const m = Object.entries(place.m).map(([id, groups]) =>
    [id, { ...groups, us: nation[id as keyof Bwdp["nation"]] ?? null }] as const);
  return { ...place, m: Object.fromEntries(m) };
}

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

const byId = <T extends { id: string }>(items: readonly T[]): ReadonlyMap<string, T> =>
  new Map(items.map((item) => [item.id, item]));

// Map.groupBy needs Node 21 and an ES2024 lib.
function groupById(rows: readonly PublishedRow[]): ReadonlyMap<string, readonly PublishedRow[]> {
  const groups = new Map<string, PublishedRow[]>();
  for (const row of rows) {
    const group = groups.get(row.id);
    if (group) group.push(row);
    else groups.set(row.id, [row]);
  }
  groups.forEach(Object.freeze);
  return groups;
}

function toPublishedMeasure(rows: readonly PublishedRow[]): PublishedMeasure {
  const { id, t, area, unit, better } = rows[0]!; // a group always has a row
  return { id, t, area, unit, better, sourceIds: [...new Set(rows.map((row) => row.sourceId))] };
}

/**
 * A finding speaks only for the exact figure it was made about. The nightly site check can move a figure, so one
 * whose stored value, margin or period is no longer current is dropped, as is anything about a withheld figure.
 */
function loadChecks(path: string, bwdp: Dataset["bwdp"]): Dataset["checks"] {
  if (!existsSync(path)) return new Map();
  const { checkedAt, findings } = readValidated(path, ChecksFile);
  const places = byId(bwdp.places);
  const core = new Set<string>(bwdp.measures.filter((m) => m.sourceId === ACS_CORE_ID).map((m) => m.id));
  const periods = { b: bwdp.meta.period, pb: bwdp.meta.prior };
  const isCurrent = ({ placeId, measureId, group, period, site }: Finding): boolean => {
    const figure = places.get(placeId)?.m[measureId]?.[group];
    return !!site && !!figure && core.has(measureId) && figure.q !== "low"
      && figure.v === site.v && figure.m === site.m && period === periods[group];
  };
  const toCheck = ({ outcome, census }: Finding): Check => deepFreeze({
    outcome, checkedAt,
    ...((outcome === "value-differs" || outcome === "margin-differs") && census
      ? { census: { value: census.v, margin: census.m } } : {}),
  });
  return new Map(findings.filter(isCurrent).map((f) => [checkKey(f.placeId, f.measureId, f.group), toCheck(f)] as const));
}

export function loadDataset(dir = "data"): Dataset {
  const raw = readValidated(join(dir, "bwdp.json"), Bwdp);
  const sources = deepFreeze(readValidated(join(dir, "sources.json"), SourcesFile));
  const build = deepFreeze(readValidated(join(dir, "build.json"), BuildFile));
  assertChecksum(join(dir, "bwdp.json"), build.checksum);
  const bwdp = deepFreeze({ ...raw, places: raw.places.map((place) => withNation(place, raw.nation)) });
  const rowsById = groupById(bwdp.published);
  return Object.freeze({
    bwdp, sources, build,
    placeById: byId(bwdp.places),
    measureById: byId<Measure>(bwdp.measures),
    publishedById: rowsById,
    publishedMeasures: deepFreeze([...rowsById.values()].map(toPublishedMeasure)),
    topicById: byId(bwdp.topics),
    trackedById: byId(sources.tracked),
    libraryById: byId(sources.library),
    checks: loadChecks(join(dir, "checks.json"), bwdp),
  });
}
