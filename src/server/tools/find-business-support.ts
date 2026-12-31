/** find_business_support: the site's listings for Black-owned businesses, with its business figures. */
import { z } from "zod";
import { findPrograms } from "../../core/programs.js";
import { conditionsTable, industryTable, loansTable } from "../../core/site-tables.js";
import { echo, SOURCE_DATA_NOTE } from "../envelope.js";
import { distinctNeeds, listingAnswer } from "./find-help.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({
  need: z.enum(["loans", "contracts", "advice", "networks"]).optional(),
  place: z.string().optional(),
});

/** The site's wording for each need. */
const SITE_NEEDS = { loans: "Loans and money", contracts: "Contracts", advice: "Advice", networks: "Networks" } as const;

export const findBusinessSupport: ToolDef<typeof inputSchema> = {
  name: "find_business_support",
  title: "Find business support",
  description: "Lists lenders, advisers, contract programs and networks for Black-owned businesses in Wisconsin, "
    + `with the site's business figures. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  run(ds, input) {
    const { need, place } = input;
    return listingAnswer(ds, {
      query: input, place,
      programs: findPrograms(ds, { area: "biz", ...(need ? { need: SITE_NEEDS[need] } : {}) }),
      subject: need ?? "Black-owned businesses",
      searched: echo(need ?? "Black-owned businesses"),
      needsListed: distinctNeeds(findPrograms(ds, { area: "biz" })),
      tables: [loansTable(ds), industryTable(ds), conditionsTable(ds)],
    });
  },
};
