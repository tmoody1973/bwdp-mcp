/** The shape of the source registry: the 47 tracked sources and the library entries. */
import { z } from "zod";
import { SiteLibrary } from "./site-schema.js";

const Cadence = z.enum(["daily", "monthly", "quarterly", "annual", "biennial", "decennial", "continuous", "irregular"]);
const License = z.enum(["public-domain", "open", "cite-only", "unknown"]);
export type Cadence = z.infer<typeof Cadence>;
export type License = z.infer<typeof License>;

export const SourceRecord = z.strictObject({
  id: z.string(),
  name: z.string(),
  publisher: z.string(),
  topics: z.array(z.string()),
  whatItGives: z.string(),
  pageUrl: z.url(),
  dataUrl: z.url().nullable(),
  accessMode: z.enum(["live", "bulk", "manual", "registry"]),
  connector: z.string().nullable(),
  cadence: Cadence,
  updater: z.string().nullable(),
  newestData: z.string(),
  siteLastUpdated: z.string(),
  lastIngested: z.iso.datetime().nullable(),
  ingestKind: z.enum(["site-copy", "connector"]),
  raceNote: z.string().optional(),
  license: License,
  caveats: z.array(z.string()).default([]),
  tracked: z.boolean(),
});

/** The site's own keys, plus a stable id and an access mode. */
export const LibraryEntry = SiteLibrary.extend({
  id: z.string(),
  u: z.url(),
  c: z.iso.date(),
  accessMode: z.enum(["live", "bulk", "registry"]),
});

export const SourcesFile = z.strictObject({
  tracked: z.array(SourceRecord),
  library: z.array(LibraryEntry),
});

export type SourceRecord = z.infer<typeof SourceRecord>;
export type LibraryEntry = z.infer<typeof LibraryEntry>;
export type SourcesFile = z.infer<typeof SourcesFile>;
