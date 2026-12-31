/** What the scheduled source check writes to data/checks.json. */
import { z } from "zod";

const Figure = z.strictObject({ v: z.number(), m: z.number().nullable() });

export const Finding = z.strictObject({
  placeId: z.string(),
  measureId: z.string(),
  group: z.enum(["b", "pb"]),
  period: z.string(),
  outcome: z.enum(["match", "value-differs", "margin-differs", "census-has-none", "site-withholds", "not-checked"]),
  /** The site's figure it was compared with. */
  site: Figure.nullable(),
  census: Figure.nullable(),
}).refine(
  (f) => (f.outcome !== "site-withholds" && f.outcome !== "not-checked") || (f.site === null && f.census === null),
  "a figure that was not compared carries no numbers",
);

export const ChecksFile = z.strictObject({
  checkedAt: z.iso.datetime(),
  source: z.literal("acs-core"),
  findings: z.array(Finding),
});

export type Finding = z.infer<typeof Finding>;
export type ChecksFile = z.infer<typeof ChecksFile>;
