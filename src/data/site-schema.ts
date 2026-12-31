/**
 * The input contract: the raw `const D` object the site embeds in its page.
 * Objects are strict so a renamed or added key fails loudly instead of being dropped.
 */
import { z } from "zod";

const count = z.int().nonnegative();

const MeasureId = z.enum([
  "own",
  "poverty",
  "childpov",
  "bachelors",
  "nodiploma",
  "uninsured",
  "nobroadband",
  "unemployed",
  "income",
  "denial",
]);

export const SiteValue = z.strictObject({
  v: z.number(),
  m: z.number().nullable(),
  q: z.enum(["ok", "care", "low"]),
  n: count.optional(),
});

/** One measure for one place: Black now and prior, then the comparison groups. */
const SiteGroup = z.strictObject({
  b: SiteValue,
  pb: SiteValue.nullable(),
  all: SiteValue.nullable(),
  h: SiteValue.nullable(),
  a: SiteValue.nullable(),
  w: SiteValue.nullable(),
});

export const SiteMeasure = z.strictObject({
  id: MeasureId,
  area: z.string(),
  t: z.string(),
  table: z.string().optional(),
  better: z.enum(["high", "low"]),
  goal: z.string().optional(),
  of: z.string().optional(),
});

export const SitePlace = z.strictObject({
  id: z.string(),
  name: z.string(),
  pop: count,
  black: count,
  m: z.record(MeasureId, SiteGroup),
});

export const SitePublished = z.strictObject({
  area: z.string(),
  t: z.string(),
  place: z.string(),
  year: z.string(),
  better: z.enum(["high", "low", ""]),
  b: z.number(),
  pb: z.number().nullable(),
  pyear: z.string(),
  all: z.number().nullable(),
  h: z.number().nullable(),
  a: z.number().nullable(),
  w: z.number().nullable(),
  us: z.number().nullable(),
  q: z.enum(["ok", "care"]),
  unit: z.enum(["%", "", "$", "$M"]),
  note: z.string(),
  src: z.string(),
  u: z.string(),
});

export const SiteSource = z.strictObject({
  sections: z.string(),
  source: z.string(),
  "what it gives": z.string(),
  link: z.string(),
  "data link": z.string(),
  "how it updates": z.string(),
  updater: z.string(),
  "newest data": z.string(),
  "last updated": z.string(),
  row: count,
});

export const SiteResource = z.strictObject({
  area: z.string(),
  need: z.string(),
  name: z.string(),
  link: z.string(),
  "what it does": z.string(),
  "who can use it": z.string(),
  cost: z.string(),
  checked: z.string(),
  row: count,
});

export const SiteLibrary = z.strictObject({
  n: z.string(),
  p: z.string(),
  t: z.string(),
  w: z.string(),
  u: z.string(),
  k: z.string(),
  a: z.string(),
  c: z.string(),
  b: z.string(),
});

/** [nctId, title, conditions, [siteName, index into trials.cities][], date of unknown meaning] */
export const SiteStudy = z.tuple([
  z.string(),
  z.string(),
  z.array(z.string()),
  z.array(z.tuple([z.string(), count])),
  z.string(),
]);

export const SiteD = z.strictObject({
  meta: z.strictObject({
    year: count,
    period: z.string(),
    prior: z.string(),
    loans: count,
    loans_prior: count,
    name: z.string(),
    sponsor: z.string(),
    site: z.string(),
    built: z.string(),
  }),
  measures: z.array(SiteMeasure),
  places: z.array(SitePlace),
  // The national row has no home-loan denial figure.
  nation: z.record(MeasureId.exclude(["denial"]), SiteValue),
  featured: z.array(z.string()),
  published: z.array(SitePublished),
  sources: z.array(SiteSource),
  resources: z.array(SiteResource),
  library: z.array(SiteLibrary),
  trials: z.strictObject({
    checked: z.string(),
    cities: z.array(z.string()),
    studies: z.array(SiteStudy),
  }),
  // Typed from the real page in Task 4 (MOO-995).
  topics: z.unknown(),
  diaspora: z.unknown(),
  colleges: z.unknown(),
  tables: z.unknown(),
  more: z.unknown(),
  people: z.unknown(),
  lists: z.unknown(),
});

export type SiteData = z.infer<typeof SiteD>;
