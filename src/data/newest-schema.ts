/** The home page's newest figures (`const NEW` on the site): one-year Census survey rates and one population estimate. */
import { z } from "zod";

const Cell = z.strictObject({ v: z.number(), m: z.number().nonnegative(), q: z.enum(["ok", "care", "low"]) });

const NewestFigures = z.strictObject({
  pop: z.strictObject({ count: z.int().positive(), label: z.string().min(1), link: z.url({ protocol: /^https$/ }) }),
  year: z.int(),
  /** Name, then what the place is. The city is inside the county, and the county inside the metro area. */
  places: z.array(z.tuple([z.string().min(1), z.string().min(1)])).min(1),
  rows: z.array(z.strictObject({
    t: z.string().min(1), unit: z.enum(["%", "$"]), who: z.string().min(1), table: z.string().min(1),
    u: z.url({ protocol: /^https$/ }), c: z.array(Cell),
  })).min(1),
});

type Figures = z.infer<typeof NewestFigures>;

/** A figure per place, and percentages (display numbers: 32.1 means 32.1%) inside 0 to 100. */
function checkRows(d: Pick<Figures, "places" | "rows">, ctx: z.RefinementCtx): void {
  for (const [i, row] of d.rows.entries()) {
    const issue = (message: string) => ctx.addIssue({ code: "custom", path: ["rows", i], message });
    if (row.c.length !== d.places.length) issue(`"${row.t}" has ${row.c.length} figures for ${d.places.length} places`);
    if (row.unit === "%" && row.c.some((c) => c.v < 0 || c.v > 100)) issue(`"${row.t}" is outside 0..100`);
  }
}

export const Newest = NewestFigures.superRefine(checkRows);
export type Newest = Figures;

/** As the page prints it. Its two extra Sources rows are read and left out: each figure carries its own link. */
export const SiteNewest = NewestFigures.extend({ sources: z.array(z.record(z.string(), z.unknown())) }).superRefine(checkRows)
  .transform(({ pop, year, places, rows }): Newest => ({ pop, year, places, rows }));
