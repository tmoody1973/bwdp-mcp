/**
 * The shape of the figures file the server reads: the site data without `sources`
 * and `library`, plus a few descriptive fields. No figure is changed.
 */
import { z } from "zod";
import { Newest } from "./newest-schema.js";
import { SiteD, SiteMeasure, SitePublished } from "./site-schema.js";

export const ACS_CORE_ID = "acs-core";
export const HMDA_ID = "hmda";

const BwdpMeasure = SiteMeasure.extend({
  kind: z.enum(["acs", "hmda"]),
  unit: z.enum(["rate", "usd"]),
  sourceId: z.string(),
});

/** `id` names the measure (the title), so rows for different places share it. */
const BwdpPublished = SitePublished.extend({
  id: z.string(),
  sourceId: z.string(),
});

/** Wording the site's page prints outside `const D`. A key the page adds or drops fails the extract. */
export const PageNotes = z.strictObject({
  /** Footnotes by measure id. */
  measures: z.strictObject({ denial: z.string().min(1), nobroadband: z.string().min(1), income: z.string().min(1) }),
  residentsIncludingOtherRaces: z.string().min(1),
  countingOtherRaces: z.string().min(1),
  whoIsCounted: z.string().min(1),
  reliability: z.string().min(1),
});

export type PageNotes = z.infer<typeof PageNotes>;

const BwdpShape = SiteD.omit({ sources: true, library: true }).extend({
  measures: z.array(BwdpMeasure),
  published: z.array(BwdpPublished),
  pageNotes: PageNotes,
  newest: Newest,
});

type Figure = { v: number } | null | undefined;

/** Every measure value with where it sits; the national row is the "us" group. */
function measureValues(d: z.infer<typeof BwdpShape>) {
  const places = d.places.flatMap((place) =>
    Object.entries(place.m).flatMap(([measure, groups]) =>
      Object.entries(groups as Record<string, Figure>).map(([group, value]) => ({
        place: place.id,
        measure,
        group,
        value,
        path: ["places", place.id, measure, group],
      })),
    ),
  );
  const nation = Object.entries(d.nation as Record<string, Figure>).map(([measure, value]) => ({
    place: "nation",
    measure,
    group: "us",
    value,
    path: ["nation", measure],
  }));
  return [...places, ...nation];
}

/** Rates are fractions: 27.27 would mean a percent slipped in. */
export const Bwdp = BwdpShape.superRefine((d, ctx) => {
  const dollars = new Set<string>(d.measures.filter((m) => m.unit === "usd").map((m) => m.id));
  for (const { place, measure, group, value, path } of measureValues(d)) {
    if (!value || dollars.has(measure) || (value.v >= 0 && value.v <= 1)) continue;
    const message = `rate ${value.v} is outside 0..1 (place "${place}", measure "${measure}", group "${group}")`;
    ctx.addIssue({ code: "custom", path, message });
  }
});

export type Bwdp = z.infer<typeof Bwdp>;

export const UNOFFICIAL =
  "Unofficial experiment by Tarik Moody. Data from the Black Wisconsin Data Project. Not operated by the Fields Institute.";

/** What this copy of the data is. `checksum` is the sha256 hex of the bytes of bwdp.json. */
export const BuildFile = z.strictObject({
  buildId: z.string(),
  siteBuilt: z.string(),
  copiedAt: z.iso.datetime(),
  checksum: z.string().regex(/^[0-9a-f]{64}$/),
  counts: z.record(z.string(), z.int().nonnegative()),
  unofficial: z.literal(UNOFFICIAL),
});

export type BuildFile = z.infer<typeof BuildFile>;
