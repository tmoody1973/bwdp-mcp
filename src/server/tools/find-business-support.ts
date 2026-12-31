/** find_business_support: the site's listings for Black-owned businesses, with its business figures. */
import { z } from "zod";
import { findPrograms } from "../../core/programs.js";
import { conditionsTable, industryTable, loansTable } from "../../core/site-tables.js";
import { echo, SOURCE_DATA_NOTE } from "../envelope.js";
import { distinctNeeds, listingAnswer } from "../listing.js";
import type { ToolDef } from "./tool-def.js";

const inputSchema = z.strictObject({
  need: z.enum(["loans", "contracts", "advice", "networks"]).optional(),
  place: z.string().optional(),
});

/** The site's wording for each need. */
const SITE_NEEDS = { loans: "Loans and money", contracts: "Contracts", advice: "Advice", networks: "Networks" } as const;

/**
 * The site files some lender directories under Advice or Networks, so "loans" alone misses them.
 * ponytail: loans only, the one need where this was seen; add a pattern per need if another turns up.
 */
const MENTIONS_LENDING = /\b(loan|lend)/i;
const FILED_ELSEWHERE = "The site files these under another heading; their name or description mentions loans or lenders.";

export const findBusinessSupport: ToolDef<typeof inputSchema> = {
  name: "find_business_support",
  title: "Find business support",
  description: "Lists lenders, advisers, contract programs and networks for Black-owned businesses in Wisconsin, "
    + `with the site's business figures. ${SOURCE_DATA_NOTE}`,
  inputSchema,
  run(ds, input) {
    const { need, place } = input;
    const listed = findPrograms(ds, { area: "biz" });
    const nearest = need !== "loans" ? [] : listed.filter((p) =>
      p.need !== SITE_NEEDS.loans && MENTIONS_LENDING.test(`${p.name} ${p.whatItDoes}`));
    return listingAnswer(ds, {
      query: input, place,
      // The site's category exactly, not the word search find_help uses.
      programs: listed.filter((p) => !need || p.need === SITE_NEEDS[need]),
      subject: need ?? "Black-owned businesses",
      searched: echo(need ?? "Black-owned businesses"),
      needsListed: distinctNeeds(listed),
      nearest, nearestNotes: [FILED_ELSEWHERE],
      tables: [loansTable(ds), industryTable(ds), conditionsTable(ds)],
    });
  },
};
