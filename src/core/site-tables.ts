/** The business figures the site shows as tables, with the site's headings, units, notes and dashes. */
import type { Dataset } from "../data/load.js";
import { num } from "./format.js";
import type { Envelope } from "./types.js";

type SiteTable = NonNullable<Envelope["tables"]>[number];

const DASH = "-";
const BIRTHPLACES = ["Born in Africa", "Born in the Caribbean", "Born in the U.S. or to U.S. parents abroad"];

const flagged = (text: string, flag: boolean): string => (flag ? `${text} *` : text);

export function loansTable(ds: Dataset): SiteTable {
  return {
    title: "Home loans to Black applicants, by year",
    heads: ["Year", "Applications decided", "Loans made", "Dollars lent", "Denied"],
    rows: ds.bwdp.more.loans.map(([year, applications, made, dollars, denied]) =>
      [year, num(applications), num(made), `$${num(dollars / 1e6)} million`, `${denied.toFixed(1)}%`]),
    note: "All types of home loan. Refinancing rose in 2020 and 2021 when interest rates were low.",
    sources: [{ t: "Federal home loan data (HMDA)", u: "https://ffiec.cfpb.gov/data-browser/" }],
  };
}

export function industryTable(ds: Dataset): SiteTable {
  const { industry, industryYear, industryLink } = ds.bwdp.more;
  return {
    title: "Black-owned businesses by industry",
    heads: ["Industry", "Without employees", "With employees"],
    // The site marks caution on firms with employees only.
    rows: industry.map(([name, without, withStaff]) => [
      name, without ? num(without[0]) : DASH, withStaff ? flagged(num(withStaff[0]), withStaff[1]) : DASH,
    ]),
    note: `${industryYear}. A dash means the Census Bureau did not publish a count or it is too uncertain to show.`,
    sources: [{ t: "Census Bureau, business owner statistics", u: industryLink }],
  };
}

export function conditionsTable(ds: Dataset): SiteTable {
  const { conditions, conditionsYear, conditionsLink } = ds.bwdp.more;
  return {
    title: "How Black residents are doing, by birthplace",
    heads: ["Measure", ...BIRTHPLACES],
    rows: Object.entries(conditions)
      .filter(([, byBirthplace]) => Object.keys(byBirthplace).length > 1)
      .map(([measure, byBirthplace]) => [measure, ...BIRTHPLACES.map((place) => {
        const estimate = byBirthplace[place];
        return estimate ? flagged(`${estimate[0].toFixed(1)}%`, estimate[2]) : DASH;
      })]),
    note: `${conditionsYear}. Black residents, including those who are also another race. A dash means there is not enough data.`,
    sources: [{ t: "Census Bureau, survey person records", u: conditionsLink }],
  };
}
