/** The figures the site shows as tables, with the site's headings, units, notes and dashes. */
import type { Dataset } from "../data/load.js";
import { num } from "./format.js";
import type { Cell, Envelope } from "./types.js";

export type SiteTable = NonNullable<Envelope["tables"]>[number];
type SiteLink = NonNullable<SiteTable["sources"]>[number];

export const DASH = "-";
export const SEE_SOURCE = "See source";
const BIRTHPLACES = ["Born in Africa", "Born in the Caribbean", "Born in the U.S. or to U.S. parents abroad"];

export const flagged = (text: string, flag: boolean): string => (flag ? `${text} *` : text);

/** The tracked record for a source that may be cited but not copied, matched by the link or name shown. */
export const citeOnly = (ds: Dataset, { t, u }: SiteLink) => [...ds.trackedById.values()]
  .find((r) => r.license === "cite-only" && (r.pageUrl === u || r.dataUrl === u || r.name === t));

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

/**
 * Rows that each name their own source. The table lists every source; when their links differ,
 * the first cell of each row also links to that row's own.
 */
export function cited(rows: { cells: [string, ...string[]]; source: SiteLink }[]): Pick<SiteTable, "rows" | "sources"> {
  const distinct = new Map(rows.map(({ source }) => [JSON.stringify([source.t, source.u]), source] as const));
  const mixed = new Set(rows.map(({ source }) => source.u)).size > 1;
  return {
    rows: rows.map(({ cells: [first, ...rest], source }): Cell[] =>
      [mixed ? { t: first, u: source.u } : first, ...rest]),
    sources: [...distinct.values()],
  };
}

type TableRow = Dataset["bwdp"]["tables"]["deaths"][number];

/** A row from a cite-only source, or stored with no number, shows no number. */
function fromRows(
  ds: Dataset, title: string, heads: string[], rows: TableRow[],
  format: (value: number, label: string) => string, extra: (row: TableRow) => string[], note: (year: string) => string,
): SiteTable[] {
  const first = rows[0];
  if (!first) return [];
  return [{
    title, heads, note: note(first.y),
    ...cited(rows.map((row) => ({
      cells: [row.t, row.v === undefined || citeOnly(ds, { t: row.s, u: row.u }) ? SEE_SOURCE : format(row.v, row.t),
        ...extra(row)],
      source: { t: row.s, u: row.u },
    }))),
  }];
}

/** The site's own list tables. One from a cite-only source keeps its headings and nothing else. */
export function listTables(ds: Dataset, topicId: string): SiteTable[] {
  const sections = Object.entries(ds.bwdp.lists.sections).find(([id]) => id === topicId)?.[1] ?? [];
  return sections.flatMap(({ title, heads, rows, note, sources }) => {
    const links = rows.flatMap((row) => row.filter((cell) => typeof cell !== "string"));
    const restricted = [...sources, ...links].some((source) => citeOnly(ds, source));
    const shown: Cell[][] = restricted ? [heads.map(() => SEE_SOURCE)] : rows;
    return shown.length > 0 ? [{ title, heads, rows: shown, note, sources }] : [];
  });
}

const PEOPLE_SOURCE = "Census Bureau, survey person records";
const PROFESSIONS_NOTE = "Jobs with enough people surveyed to report. Doctors, lawyers, engineers and other careers "
  + "are missing because too few were surveyed, not because no one holds them.";

/** The tables built from the Census person records share a note ending and a source. */
export function peopleTable(ds: Dataset, title: string, heads: string[], rows: Cell[][], note: string): SiteTable[] {
  const { link } = ds.bwdp.people;
  return rows.length > 0 ? [{ title, heads, rows, note, sources: [{ t: PEOPLE_SOURCE, u: link }] }] : [];
}

const residentsNote = (ds: Dataset): string =>
  `${ds.bwdp.people.period}. Black residents, including those who are also another race.`;

function collegeTables(ds: Dataset): SiteTable[] {
  const colleges = [...ds.bwdp.colleges].sort((a, b) => b.b - a.b);
  const first = colleges[0];
  if (!first) return [];
  return [{
    title: "Technical colleges", heads: ["College", "Black students"], note: `${first.year}.`,
    ...cited(colleges.map((c) => ({ cells: [c.n, num(c.b)], source: { t: c.src, u: c.u } }))),
  }];
}

function jobTables(ds: Dataset): SiteTable[] {
  const { occ, cow } = ds.bwdp.people;
  return [
    ...peopleTable(ds, "Most common professions",
      ["Profession", "Black workers", "Share of all workers in this job"],
      occ.map(([name, n, , flag, share]) => [name, flagged(num(n), flag), `${share.toFixed(1)}%`]),
      `${PROFESSIONS_NOTE} ${residentsNote(ds)}`),
    ...peopleTable(ds, "Who Black workers work for", ["Employer", "Black workers"],
      cow.map(([label, n, , flag]) => [label, flagged(num(n), flag)]), residentsNote(ds)),
  ];
}

const familyTables = (ds: Dataset): SiteTable[] => peopleTable(ds, "Who Black children live with",
  ["Black children under 18", "Children"],
  ds.bwdp.people.kids.map(([label, n, , flag]) => [label, flagged(num(n), flag)]),
  `The last row overlaps with the others. ${residentsNote(ds)}`);

function infantNote(ds: Dataset): string {
  const [deaths, year] = ds.bwdp.lists.infant;
  return `${num(deaths)} Black babies died in ${year}. Rates move up and down from year to year because the `
    + "numbers are small. For 2011, another state file lists 13.7 instead of 13.9.";
}

const oneDecimal = (v: number): string => v.toFixed(1);
const none = (): string[] => [];

/** What each topic page adds after its list tables, in the site's words. Nothing here is computed. */
const TOPIC_TABLES: Record<string, (ds: Dataset) => SiteTable[]> = {
  education: collegeTables,
  business: (ds) => [industryTable(ds)],
  money: (ds) => [loansTable(ds)],
  jobs: jobTables,
  families: familyTables,
  childcare: (ds) => fromRows(ds, "Childcare for all Wisconsin families", ["All families", "Number", "When"],
    ds.bwdp.tables.childcare, (v, label) => (label.includes("price") ? `$${num(v)}` : num(v)), (row) => [row.y],
    () => ""),
  babies: (ds) => fromRows(ds, "Black infant deaths", ["Year", "Deaths before age 1 per 1,000 live births"],
    ds.bwdp.tables.infant, oneDecimal, none, () => infantNote(ds)),
  diseases: (ds) => fromRows(ds, "Leading causes of death for Black residents", ["Cause", "Deaths per 100,000 people"],
    ds.bwdp.tables.deaths, oneDecimal, none,
    (y) => `${y}. Adjusted for age. The National Cancer Institute gives the same cancer rate for 2020 to 2024.`),
  homelessness: (ds) => fromRows(ds, "Where they were staying", ["Place", "Black residents"],
    ds.bwdp.tables.homeless, num, none, (y) => `${y}, one night.`),
  faith: (ds) => fromRows(ds, "Religion of Black adults nationwide", ["Group", "Share"],
    ds.bwdp.tables.faith, (v) => `${v}%`, none, (y) => `${y}.`),
  lgbtq: (ds) => fromRows(ds, "LGBT adults in Wisconsin", ["All races", "Number"],
    ds.bwdp.tables.lgbtq, num, none,
    (y) => `${y}. The same report has a figure for Black adults, but its range is too wide to use.`),
};

export const topicTables = (ds: Dataset, topicId: string): SiteTable[] =>
  [...listTables(ds, topicId), ...(TOPIC_TABLES[topicId]?.(ds) ?? [])];
