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
  /** Second sources: what each covers, its name and its link. */
  also: z.array(z.strictObject({ w: z.string(), t: z.string(), u: z.string() })).optional(),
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

export const SiteTopic = z.strictObject({
  id: z.string(),
  t: z.string(),
  blurb: z.string(),
  lead: z.string().optional(),
  parts: z.array(z.string()).optional(),
  skip: z.array(z.string()).optional(),
  table: z.array(z.string()).optional(),
  note: z.string().optional(),
});

export const SiteDiaspora = z.strictObject({
  k: z.string(),
  g: z.string(),
  p: z.string(),
  y: z.string(),
  n: z.number(),
  m: z.number().nullable(),
  c: z.boolean(),
  s: z.string(),
  u: z.string(),
});

export const SiteCollege = z.strictObject({
  n: z.string(),
  b: z.number(),
  all: z.number(),
  year: z.string(),
  src: z.string(),
  u: z.string(),
});

const SiteTableRow = z.strictObject({
  t: z.string(),
  v: z.number(),
  y: z.string(),
  s: z.string(),
  u: z.string(),
});

/**
 * Rows whose source may be cited but not republished have `v` stripped before commit. Such a row
 * can sit in any table; the audit rejects a missing `v` on every other row.
 */
const SiteCiteRow = SiteTableRow.partial({ v: true });

export const SiteTables = z.strictObject({
  deaths: z.array(SiteCiteRow),
  infant: z.array(SiteCiteRow),
  childcare: z.array(SiteCiteRow),
  homeless: z.array(SiteCiteRow),
  faith: z.array(SiteCiteRow),
  lgbtq: z.array(SiteCiteRow),
});

/** [estimate, margin, flag] */
const Estimate = z.tuple([z.number(), z.number(), z.boolean()]);
/** [label, estimate, margin, flag] */
const LabelledEstimate = z.tuple([z.string(), z.number(), z.number(), z.boolean()]);
/** [number, flag] */
const Flagged = z.tuple([z.number(), z.boolean()]);

export const SiteMore = z.strictObject({
  any: z.number(),
  anyYear: z.string(),
  anyLink: z.string(),
  industry: z.array(z.tuple([z.string(), Flagged.nullable(), Flagged.nullable()])),
  industryYear: z.string(),
  industryLink: z.string(),
  loans: z.array(z.tuple([z.string(), z.number(), z.number(), z.number(), z.number()])),
  /** measure label -> birthplace label -> estimate */
  conditions: z.record(z.string(), z.record(z.string(), Estimate)),
  conditionsYear: z.string(),
  conditionsLink: z.string(),
});

export const SitePeople = z.strictObject({
  period: z.string(),
  link: z.string(),
  file: z.string(),
  occ: z.array(z.tuple([z.string(), z.number(), z.number(), z.boolean(), z.number()])),
  cow: z.array(LabelledEstimate),
  cit: z.array(z.tuple([z.string(), Estimate, Estimate])),
  kids: z.array(LabelledEstimate),
  lan: z.array(LabelledEstimate),
});

const Link = z.strictObject({ t: z.string(), u: z.string() });

const ListBlocks = z.array(
  z.strictObject({
    title: z.string(),
    heads: z.array(z.string()),
    rows: z.array(z.array(z.union([z.string(), Link]))),
    note: z.string(),
    sources: z.array(Link),
  }),
);

export const SiteLists = z.strictObject({
  sections: z.strictObject({
    jobs: ListBlocks,
    diaspora: ListBlocks,
    families: ListBlocks,
    childcare: ListBlocks,
    diseases: ListBlocks,
    trials: ListBlocks,
    homelessness: ListBlocks,
    faith: ListBlocks.optional(),
    lgbtq: ListBlocks,
    babies: ListBlocks,
    health: ListBlocks,
  }),
  /** [value, year] */
  infant: z.tuple([z.number(), z.string()]),
});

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
  topics: z.array(SiteTopic),
  diaspora: z.array(SiteDiaspora),
  colleges: z.array(SiteCollege),
  tables: SiteTables,
  more: SiteMore,
  people: SitePeople,
  lists: SiteLists,
});

export type SiteData = z.infer<typeof SiteD>;
