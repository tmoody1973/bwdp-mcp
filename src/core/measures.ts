/** The one place that turns a (place, measure) pair into cited values. */
import type { MeasureRef } from "../data/catalog.js";
import type { Dataset, Measure, Place, PublishedRow } from "../data/load.js";
import { ACS_CORE_ID, HMDA_ID } from "../data/schema.js";
import { cleanSourceText } from "../server/envelope.js";
import { NOT_AVAILABLE, formatValue } from "./format.js";
import type { EnvelopeValue, Group } from "./types.js";

export const ALL_GROUPS: Group[] = ["black", "prior", "all", "hispanic", "asian", "white", "us"];

export const OTHER_GROUP_TABLE_CAVEAT = "The site cites the Census table for Black residents for every group. It does not state which table the figures for other groups come from, so those link to the Census survey page.";

/** The Census tables the data names hold Black residents only. */
const OTHER_GROUPS: ReadonlySet<Group> = new Set<Group>(["all", "hispanic", "asian", "white"]);

const PLACE_KEYS = { black: "b", prior: "pb", all: "all", hispanic: "h", asian: "a", white: "w", us: "us" } as const;

type Figure = Pick<EnvelopeValue, "value" | "margin" | "reliability" | "base" | "source">;

/** A `low` value is a placeholder in the data, so it is withheld rather than printed. */
function toValue(place: Place, m: MeasureRef, group: Group, figure: Figure): EnvelopeValue {
  const value = figure.reliability === "low" ? null : figure.value;
  return {
    placeId: place.id, placeName: place.name, measureId: m.id, measureTitle: m.title, group,
    ...figure, value, unit: m.unit,
    display: value === null ? NOT_AVAILABLE : formatValue(value, m.unit),
  };
}

/** The tracked record says when and how its figures were copied, so each source keeps its own date. */
function trackedSource(ds: Dataset, id: string) {
  const record = ds.trackedById.get(id);
  if (!record) throw new Error(`No tracked source "${id}" in data/sources.json`);
  const { name, lastIngested, ingestKind } = record;
  if (lastIngested === null) throw new Error(`Tracked source "${id}" has figures but no lastIngested date`);
  return { name, lastIngested, ingestKind };
}

/** The survey's own page, for figures whose table the data does not state. */
function surveyPage(ds: Dataset): string {
  const record = ds.trackedById.get(ACS_CORE_ID);
  if (!record) throw new Error(`No tracked source "${ACS_CORE_ID}" in data/sources.json`);
  return record.pageUrl;
}

/** A Census table is named for the last year of its period, so read it from the period itself. */
function priorEndYear(ds: Dataset): string {
  const { prior } = ds.bwdp.meta;
  const year = /\d{4}$/.exec(prior)?.[0];
  if (!year) throw new Error(`meta.prior "${prior}" does not end in a year`);
  return year;
}

function censusUrl(ds: Dataset, place: Place, table: string, group: Group): string {
  const year = group === "prior" ? priorEndYear(ds) : ds.bwdp.meta.year;
  const county = place.id === "state" ? "040XX00US55" : `050XX00US55${place.id}`;
  const geo = group === "us" ? "010XX00US" : county;
  return `https://data.census.gov/table/ACSDT5Y${year}.${table}?g=${geo}`;
}

function placeSource(ds: Dataset, place: Place, measure: Measure, group: Group): EnvelopeValue["source"] {
  const { meta } = ds.bwdp;
  const prior = group === "prior";
  if (measure.kind === "hmda") {
    return {
      id: HMDA_ID, ...trackedSource(ds, HMDA_ID), url: "https://ffiec.cfpb.gov/data-browser/",
      period: String(prior ? meta.loans_prior : meta.loans),
    };
  }
  const period = prior ? meta.prior : meta.period;
  if (OTHER_GROUPS.has(group)) {
    return { id: ACS_CORE_ID, ...trackedSource(ds, ACS_CORE_ID), url: surveyPage(ds), period };
  }
  const { table } = measure;
  if (!table) throw new Error(`Census measure "${measure.id}" has no table`);
  return {
    id: ACS_CORE_ID, ...trackedSource(ds, ACS_CORE_ID), url: censusUrl(ds, place, table, group),
    table, period,
  };
}

function placeValues(ds: Dataset, place: Place, m: MeasureRef, groups: Group[]): EnvelopeValue[] {
  const measure = ds.measureById.get(m.id);
  const figures = place.m[m.id];
  if (!measure || !figures) return [];
  return groups.flatMap((group) => {
    const stored = figures[PLACE_KEYS[group]];
    if (!stored) return [];
    return [toValue(place, m, group, {
      value: stored.v, margin: stored.m, reliability: stored.q, base: stored.n ?? null,
      source: placeSource(ds, place, measure, group),
    })];
  });
}

const publishedRow = (ds: Dataset, measureId: string, placeId: string): PublishedRow | undefined =>
  ds.publishedById.get(measureId)?.find((row) => row.place === placeId);

/** A published figure cites its own row's source: state and county rows can differ. */
function publishedValues(ds: Dataset, place: Place, m: MeasureRef, groups: Group[]): EnvelopeValue[] {
  const row = publishedRow(ds, m.id, place.id);
  if (!row) return [];
  return groups.flatMap((group) => {
    const value = row[PLACE_KEYS[group]];
    if (value === null) return [];
    const period = group === "prior" ? row.pyear : row.year;
    return [toValue(place, m, group, {
      // The site stores one flag per row, for the current Black figure; it gives none for the other columns.
      value, margin: null, reliability: group === "black" ? row.q : "unflagged", base: null,
      source: { id: row.sourceId, ...trackedSource(ds, row.sourceId), name: row.src, url: row.u, period },
    })];
  });
}

/** A group with no stored figure has no entry, so an empty result means nothing is published. */
export function valuesFor(ds: Dataset, place: Place, m: MeasureRef, groups: Group[] = ALL_GROUPS): EnvelopeValue[] {
  return m.kind === "place" ? placeValues(ds, place, m, groups) : publishedValues(ds, place, m, groups);
}

/** The site's footnotes for measures whose figures carry no note of their own. */
const MEASURE_NOTES: Record<string, string> = {
  denial: "Covers all types of home loan. Does not account for income, credit or debt, so it does not show "
    + "why loans were denied.",
  nobroadband: "Includes homes with no computer. The earlier figure is much higher partly because home "
    + "internet grew quickly.",
  income: "Not compared over time because older figures are in older dollars.",
};

/** What the site prints beside the figures behind `values`: its footnotes, then row notes. All marked as source text. */
export function noteCaveats(ds: Dataset, values: EnvelopeValue[]): string[] {
  const footnotes = [...new Set(values.map((v) => v.measureId))].flatMap((id) => {
    const note = MEASURE_NOTES[id];
    return note ? [`${note} (The site's note on "${ds.measureById.get(id)!.t}".)`] : [];
  });
  const rowNotes = values.map((v) => publishedRow(ds, v.measureId, v.placeId)?.note).filter((note) => note !== undefined);
  return [...new Set([...footnotes, ...rowNotes].filter((note) => note !== "").map(cleanSourceText))];
}

/** A Census survey figure with no table is one for a group the data names no table for. */
export function untabledCaveats(ds: Dataset, values: EnvelopeValue[]): string[] {
  const untabled = values.some((v) => v.source.id === ACS_CORE_ID && !v.source.table && ds.measureById.has(v.measureId));
  return untabled ? [OTHER_GROUP_TABLE_CAVEAT] : [];
}
