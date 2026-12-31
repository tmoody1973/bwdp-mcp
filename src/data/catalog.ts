/** Turn user wording into place, measure and topic ids. Ambiguous wording is never guessed. */
import type { Unit } from "../core/types.js";
import type { Dataset, Place, PublishedMeasure, Topic } from "./load.js";

export type Resolved<T> = { ok: true; value: T } | { ok: false; input: string; candidates: string[] };
export type MeasureRef = {
  kind: "place" | "published"; id: string; title: string; area: string;
  better: "high" | "low" | ""; unit: Unit; sourceIds: string[];
};

const PUBLISHED_UNITS: Record<PublishedMeasure["unit"], Unit> = {
  "%": "percent", $: "usd", $M: "usd_millions", "": "number",
};
const STATE_ALIASES = ["wisconsin", "wi", "statewide"];
const MAX_CANDIDATES = 5;
/** Shorter fragments are too easy to hit by accident ("q" is only in Marquette). */
const MIN_PARTIAL_LENGTH = 3;

const normalize = (input: string): string => input.trim().replace(/\s+/g, " ").toLowerCase();

type Lookup<T> = {
  items: readonly T[];
  name: (item: T) => string;
  /** A second exact form of the name, such as a county without "County". */
  shortName?: (item: T) => string;
};

/** Exact id, then exact name, then a unique substring of at least three characters. `id` and `text` arrive lowercased. */
function match<T extends { id: string }>(
  input: string, id: string, text: string, { items, name, shortName = name }: Lookup<T>,
): Resolved<T> {
  const lower = (item: T): string => name(item).toLowerCase();
  const byId = items.find((item) => item.id.toLowerCase() === id);
  if (byId) return { ok: true, value: byId };
  const exact = items.filter((item) => lower(item) === text || shortName(item).toLowerCase() === text);
  const longEnough = text.length >= MIN_PARTIAL_LENGTH;
  const partial = longEnough ? items.filter((item) => lower(item).includes(text)) : [];
  const found = exact.length > 0 ? exact : partial;
  if (found.length === 1) return { ok: true, value: found[0]! };
  const similar = longEnough
    ? items.filter((item) => lower(item).startsWith(text.slice(0, MIN_PARTIAL_LENGTH))) : [];
  const candidates = [...new Set([...found, ...similar].map(name))].slice(0, MAX_CANDIDATES);
  return { ok: false, input, candidates };
}

export function resolvePlace(ds: Dataset, input: string): Resolved<Place> {
  const typed = normalize(input);
  const text = STATE_ALIASES.includes(typed) ? "wisconsin" : typed.replace(/ (county|co\.?)$/, "");
  const id = STATE_ALIASES.includes(typed) ? "state" : typed.replace(/^55(?=\d{3}$)/, "");
  return match(input, id, text, {
    items: ds.bwdp.places,
    name: (place) => place.name,
    shortName: (place) => place.name.replace(/ County$/, ""),
  });
}

export function resolvePlaces(ds: Dataset, inputs: string[]): Resolved<Place[]> {
  const places: Place[] = [];
  for (const input of inputs) {
    if (normalize(input) === "all_counties") {
      places.push(...ds.bwdp.places.filter((place) => place.id !== "state"));
      continue;
    }
    const found = resolvePlace(ds, input);
    if (!found.ok) return found;
    places.push(found.value);
  }
  return { ok: true, value: [...new Set(places)] };
}

export function allMeasures(ds: Dataset): MeasureRef[] {
  const place = ds.bwdp.measures.map(({ id, t, area, better, unit, sourceId }): MeasureRef =>
    ({ kind: "place", id, title: t, area, better, unit, sourceIds: [sourceId] }));
  const published = ds.publishedMeasures.map(({ id, t, area, better, unit, sourceIds }): MeasureRef =>
    ({ kind: "published", id, title: t, area, better, unit: PUBLISHED_UNITS[unit], sourceIds: [...sourceIds] }));
  return [...place, ...published];
}

export function resolveMeasure(ds: Dataset, input: string): Resolved<MeasureRef> {
  const text = normalize(input);
  return match(input, text, text, { items: allMeasures(ds), name: (measure) => measure.title });
}

export function resolveTopic(ds: Dataset, input: string): Resolved<Topic> {
  const text = normalize(input);
  return match(input, text, text, { items: ds.bwdp.topics, name: (topic) => topic.t });
}
