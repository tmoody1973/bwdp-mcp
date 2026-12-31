/** Sets the Census results beside the site's figures. The site's figure is never changed. */
import { censusUrl } from "../../src/core/measures.js";
import type { Finding } from "../../src/data/checks-schema.js";
import type { Dataset, Place } from "../../src/data/load.js";
import { ACS_CORE_ID } from "../../src/data/schema.js";
import { isCompared, YEARS } from "./acs-recipes.js";
import type { NormalizedRecord, Value } from "./types.js";

type Outcome = Finding["outcome"];
type Pair = Pick<Finding, "outcome" | "site" | "census">;

const key = (placeId: string, measureId: string, group: string): string => `${placeId} ${measureId} ${group}`;

function judge(site: { v: number; m: number | null; q?: string } | null | undefined, census: Value | undefined): Pair {
  if (!site || site.q === "low") return { outcome: "site-withholds", site: null, census: null };
  const figures = { site: { v: site.v, m: site.m }, census: census ? { v: census.v, m: census.m } : null };
  if (!census) return { outcome: "census-has-none", ...figures };
  if (census.v !== site.v) return { outcome: "value-differs", ...figures };
  return { outcome: census.m === site.m ? "match" : "margin-differs", ...figures };
}

/** One finding for every place, core measure and Black group, in the data set's order. */
export function compare(ds: Dataset, records: readonly NormalizedRecord[]): Finding[] {
  const census = new Map(records.flatMap((r) =>
    Object.entries(r.values).map(([group, value]) => [key(r.placeId, r.measureId, group), value] as const)));
  const measures = ds.bwdp.measures.filter((m) => m.sourceId === ACS_CORE_ID);
  return ds.bwdp.places.flatMap((place) => measures.flatMap(({ id }) => YEARS.map(({ group, period }) => {
    const pair: Pair = isCompared(id, group)
      ? judge(place.m[id]?.[group], census.get(key(place.id, id, group)))
      : { outcome: "not-checked", site: null, census: null };
    return { placeId: place.id, measureId: id, group, period, ...pair };
  })));
}

const OUTCOMES: readonly Outcome[] =
  ["value-differs", "margin-differs", "census-has-none", "match", "site-withholds", "not-checked"];

export const countLines = (findings: readonly Finding[]): string[] =>
  OUTCOMES.map((outcome) => `${outcome}: ${findings.filter((f) => f.outcome === outcome).length}`);

function shown(figure: Finding["site"], unit: "rate" | "usd"): string {
  if (!figure) return "no figure";
  const { v, m } = figure;
  const value = unit === "usd" ? `$${v.toLocaleString("en-US")}` : `${(v * 100).toFixed(2)}%`;
  if (m === null) return `${value} (no margin)`;
  return `${value} (margin ${unit === "usd" ? `$${m.toLocaleString("en-US")}` : `${(m * 100).toFixed(2)} points`})`;
}

const isLarge = ({ site, census }: Finding): boolean =>
  site !== null && census !== null && site.m !== null && Math.abs(census.v - site.v) > 5 * site.m;

function line(ds: Dataset, finding: Finding): string {
  const place: Place = ds.placeById.get(finding.placeId)!;
  const measure = ds.measureById.get(finding.measureId)!;
  const link = censusUrl(ds, place, measure.table!, finding.group === "pb" ? "prior" : "black");
  return `- ${place.name}, ${measure.t}, ${finding.period}: the site has ${shown(finding.site, measure.unit)}; ` +
    `the Census has ${shown(finding.census, measure.unit)}${isLarge(finding) ? ", large difference" : ""}. ${link}`;
}

function section(ds: Dataset, findings: readonly Finding[], outcome: Outcome, title: string): string[] {
  const rows = findings.filter((f) => f.outcome === outcome);
  return rows.length ? ["", `## ${title}`, "", ...rows.map((f) => line(ds, f))] : [];
}

/** Markdown for the person who reads the run. Rows that were not compared are counted, never listed. */
export function report(ds: Dataset, findings: readonly Finding[]): string {
  return [
    "# Census check of the Black-resident figures",
    "",
    "The site's figures are still the ones served. Nothing was changed.",
    "",
    ...countLines(findings).map((count) => `- ${count}`),
    ...section(ds, findings, "value-differs", "The figure differs"),
    ...section(ds, findings, "margin-differs", "Same figure, different margin of error"),
    ...section(ds, findings, "census-has-none", "The site has a figure and the Census publishes none"),
    "",
  ].join("\n");
}
