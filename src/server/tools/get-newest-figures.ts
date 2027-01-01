/** get_newest_figures: the home page's one-year Census figures and its population estimate, kept apart from the rest. */
import { z } from "zod";
import { formatValue } from "../../core/format.js";
import type { Cell } from "../../core/types.js";
import type { Dataset } from "../../data/load.js";
import { baseEnvelope, CARE_CAVEAT, dataLine, formatMargin, mdTable, SOURCE_DATA_NOTE } from "../envelope.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({});

type Row = Dataset["bwdp"]["newest"]["rows"][number];

function figure({ unit }: Row, { v, m, q }: Row["c"][number]): string {
  if (q === "low") return "not reliable enough to publish";
  const margin = unit === "$" ? formatMargin(m, "usd") : `${m.toFixed(1)} points`;
  return `${unit === "$" ? formatValue(v, "usd") : `${v.toFixed(1)}%`} ±${margin}${q === "care" ? " (use with caution)" : ""}`;
}

export const getNewestFigures: ToolDef<typeof inputSchema> = {
  name: "get_newest_figures",
  title: "Newest one-year figures",
  description: "Returns the newest one-year Census survey figures for Black residents in Wisconsin, the Milwaukee metro "
    + "area, Milwaukee County and the City of Milwaukee (income, homeownership, bachelor's degrees, family poverty and "
    + "married-couple households), with margins of error, and the newest estimate of Wisconsin's Black population. "
    + "Do not compare these with the five-year figures from the other tools, or call the gap between them a trend. "
    + SOURCE_DATA_NOTE,
  inputSchema,
  run(ds) {
    const { newest, meta } = ds.bwdp;
    const { pop, year, places, rows } = newest;
    const headline = `Wisconsin has ${formatValue(pop.count, "count")} Black residents (${pop.label}).`;
    const table = {
      title: `One-year Census survey figures, ${year}`,
      heads: ["Measure", "Who is counted", ...places.map(([name]) => name), "Source"],
      rows: rows.map((r): Cell[] => [r.t, r.who, ...r.c.map((c) => figure(r, c)), { t: `Table ${r.table}`, u: r.u }]),
      note: "± is the margin of error.",
      sources: [{ t: pop.label, u: pop.link }, ...rows.map((r) => ({ t: `Census Bureau, table ${r.table}, ${year}`, u: r.u }))],
    };
    const caveats = [
      `Do not compare the ${year} survey figures with this server's five-year survey figures (${meta.period}). They cover `
        + "different years, so a gap between the two is not a trend.",
      "The population estimate comes from another Census program and also counts Black residents who are another race. "
        + "The survey figures count people who are Black and no other race.",
      `Places: ${places.map(([name, kind]) => `${name} (${kind})`).join("; ")}. The city is inside the county and the `
        + "county is inside the metro area, so do not add them together.",
      "When margins of error overlap, two places may not really be different.",
      ...(rows.some((r) => r.c.some((c) => c.q === "care")) ? [CARE_CAVEAT] : []),
    ];
    return {
      text: [headline, `Source: ${pop.link}`, `${table.title}. ${table.note}`, mdTable(table.heads, table.rows),
        ...caveats, dataLine(ds)].join("\n\n"),
      envelope: { ...baseEnvelope(ds, "none", {}), headline, tables: [table], caveats },
    };
  },
};
