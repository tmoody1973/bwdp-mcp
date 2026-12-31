/**
 * The shape of the figures file the server reads: the site data without `sources`
 * and `library`, plus a few descriptive fields. No figure is changed.
 */
import { z } from "zod";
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

export const Bwdp = SiteD.omit({ sources: true, library: true }).extend({
  measures: z.array(BwdpMeasure),
  published: z.array(BwdpPublished),
});

export type Bwdp = z.infer<typeof Bwdp>;
