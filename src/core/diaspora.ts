/** The site's Black Diaspora page: its boxes and tables, in its order, with its wording. Nothing is computed. */
import type { Dataset } from "../data/load.js";
import { num } from "./format.js";
import {
  cited, conditionsTable, DASH, flagged, listTables, peopleTable, type SiteTable,
} from "./site-tables.js";

type Row = Dataset["bwdp"]["diaspora"][number];

const WI = "Wisconsin";
const ABROAD = "Born in another country";
const CAR = /Jamaican|Haitian|Trinidadian|West Indian|Virgin|Barbadian|Bahamian|St\. Lucian/;
const CB = /Caribbean|Dominican|Jamaica|Cuba|Haiti|Trinidad|Brazil/;
const BIG = /^(African American|All )/;
const COUNTY_GROUPS = [
  "African American", "All Sub-Saharan African groups", "All Caribbean groups",
  "Nigerian", "Somali", "Jamaican", "Haitian",
];

const count = (row: Row | undefined): string => (row ? flagged(num(row.n), row.c) : DASH);
const source = (row: Row) => ({ t: row.s, u: row.u });
const unique = (items: string[]): string[] => [...new Set(items)];
const ofKind = (ds: Dataset, kind: string): Row[] => ds.bwdp.diaspora.filter((d) => d.k === kind);
const statewide = (ds: Dataset, kind: string): Row[] => ofKind(ds, kind).filter((d) => d.p === WI);

type Column = [head: string, cell: (row: Row) => string];

const group = (row: Row): string => row.g;

/**
 * One of the site's boxes of groups. `label` is what the first column shows; the margin column is there
 * only when some row stores a margin.
 */
function box(
  title: string, rows: Row[], note: string, [heading, label]: Column = ["Group", group], extra: Column[] = [],
): SiteTable[] {
  if (rows.length === 0) return [];
  const columns: Column[] = [
    ["Residents", count],
    ...(rows.some((row) => row.m !== null)
      ? [["Margin of error", (row: Row) => (row.m === null ? "" : `±${num(row.m)}`)] satisfies Column] : []),
    ...extra,
  ];
  return [{
    title, heads: [heading, ...columns.map(([head]) => head)], note,
    ...cited(rows.map((row) => ({ cells: [label(row), ...columns.map(([, cell]) => cell(row))], source: source(row) }))),
  }];
}

function identityBoxes(ds: Dataset): SiteTable[] {
  const identity = statewide(ds, "identity");
  const small = identity.filter((d) => !BIG.test(d.g));
  const largest = "How people identified in 2020. Largest groups.";
  return [
    ...box("How people identified in 2020", identity.filter((d) => BIG.test(d.g)),
      "Alone or together with another group."),
    ...box("African communities", small.filter((d) => !CAR.test(d.g)).slice(0, 14), largest),
    ...box("Caribbean communities", identity.filter((d) => CAR.test(d.g)), largest),
  ];
}

/** The two figures the site's opening sentence is built from, earlier one first. */
function bornAbroad(ds: Dataset): SiteTable[] {
  const rows = statewide(ds, "nativity").filter((d) => d.g === ABROAD).sort((a, b) => a.y.localeCompare(b.y));
  return box("Black residents born in another country", rows, `${rows.map((d) => d.y).join(" and ")}.`,
    ["Period", (row) => row.y]);
}

/** What the site's county page shows for this topic. */
export function countyDiasporaTables(ds: Dataset, county: string): SiteTable[] {
  const rows = ds.bwdp.diaspora.filter((d) => d.p === county && ((d.k === "identity" && BIG.test(d.g))
    || (d.k === "nativity" && d.g === ABROAD && d.y === ds.bwdp.meta.period)));
  return box("Communities", rows, "Groups are from the 2020 Census. People can count in more than one group.",
    ["Group", (row) => (row.k === "nativity" ? "Black residents born in another country" : row.g)],
    [["Period", (row) => row.y]]);
}

function originBoxes(ds: Dataset): SiteTable[] {
  const { period } = ds.bwdp.meta;
  const birthplace = statewide(ds, "birthplace");
  const born = `${period}. Counts residents of every race born there.`;
  const residents = `${period}. Black residents, including those who are also another race.`;
  const cards = [...ofKind(ds, "greencards")].sort((a, b) => b.n - a.n).slice(0, 12);
  return [
    ...box("Where Black residents were born", statewide(ds, "nativity").filter((d) => d.y === period), `${period}.`),
    ...box("Born in Africa", birthplace.filter((d) => !CB.test(d.g)), born),
    ...box("Born in the Caribbean and Brazil", birthplace.filter((d) => CB.test(d.g)), born),
    ...box("Black residents by birthplace", ofKind(ds, "blackborn"),
      `${residents} Countries with too few people surveyed are left out.`),
    ...box("Black and Hispanic or Latino, by origin", ofKind(ds, "blackhispanic"), residents),
    ...box("New green cards", cards,
      `Fiscal ${cards[0]?.y}. By country of birth, largest groups, rounded to 10. Race is not reported.`),
    ...box("Ancestry", statewide(ds, "ancestry"),
      `${period}. Ancestry people wrote in, whatever their race or birthplace.`),
    ...box("Black and Hispanic, by place", ofKind(ds, "afrolatino").slice(0, 6),
      `${period}. Counts only people who reported Black as their one race, so it is smaller than the count by origin.`,
      ["Group", (row) => row.p]),
  ];
}

function citizenshipAndLanguages(ds: Dataset): SiteTable[] {
  const { period, cit, lan } = ds.bwdp.people;
  return [
    ...peopleTable(ds, "Citizenship of Black residents born abroad", ["Born", "U.S. citizens", "Not U.S. citizens"],
      cit.map(([born, yes, no]) =>
        [born, flagged(num(yes[0]), yes[2]), no ? flagged(num(no[0]), no[2]) : DASH]),
      `${period}. "Not U.S. citizens" includes green card holders, students, workers and refugees.`),
    ...peopleTable(ds, "Languages other than English spoken at home",
      ["Language", "Black residents age 5 and older"],
      lan.map(([label, n, , flag]) => [label, flagged(num(n), flag)]),
      `${period}. Languages with too few people surveyed are left out.`),
  ];
}

/** Years with only South African arrivals are left out of the columns and said in the note. */
function refugeeTable(ds: Dataset): SiteTable[] {
  const arrivals = ofKind(ds, "arrivals");
  const years = unique(arrivals.map((d) => d.y))
    .filter((year) => arrivals.some((d) => d.y === year && d.g !== "South Africa"));
  const shown = arrivals.filter((d) => years.includes(d.y));
  if (shown.length === 0) return [];
  // One file per year: the columns, and the later years the note counts, each cite their own.
  const files = new Map(arrivals.map((d) => [d.y, { t: `${d.s}, fiscal ${d.y}`, u: d.u }] as const));
  const later = arrivals.filter((d) => d.g === "South Africa" && !years.includes(d.y));
  const since = later.length === 0 ? "" : ` All arrivals since October 2025 (${
    later.map((d) => `${num(d.n)} in fiscal ${d.y}`).join(", ")
  }) were South African nationals. Do not count them as Black residents.`;
  return [{
    title: "Refugees placed in Wisconsin, African and Caribbean nationalities",
    heads: ["Nationality", ...years.map((year) => `Fiscal ${year}`)],
    rows: unique(shown.map((d) => d.g)).map((g) =>
      [g, ...years.map((year) => count(shown.find((d) => d.y === year && d.g === g)))]),
    note: `These reports give nationality, not race.${since}`,
    sources: [...files].sort(([a], [b]) => a.localeCompare(b)).map(([, file]) => file),
  }];
}

function countyTable(ds: Dataset): SiteTable[] {
  const rows = ofKind(ds, "identity").filter((d) => d.p !== WI);
  const first = rows[0];
  if (!first) return [];
  const counties = unique(rows.map((d) => d.p))
    .map((place) => ({ place, found: COUNTY_GROUPS.map((g) => rows.find((d) => d.p === place && d.g === g)) }));
  // As on the site, this sum only orders the counties; it is never shown.
  const size = ({ found }: (typeof counties)[number]): number => (found[1]?.n ?? 0) + (found[2]?.n ?? 0);
  return [{
    title: "By county, 2020",
    heads: ["County", ...COUNTY_GROUPS.map((g) => g.replace("All ", "").replace(" groups", ""))],
    rows: counties.sort((a, b) => size(b) - size(a)).slice(0, 15)
      .map(({ place, found }) => [place, ...found.map(count)]),
    note: "Alone or together with another group. A dash means the Census Bureau did not publish a count.",
    sources: [source(first)],
  }];
}

export function diasporaTables(ds: Dataset): SiteTable[] {
  return [
    ...bornAbroad(ds),
    ...identityBoxes(ds),
    ...originBoxes(ds),
    conditionsTable(ds),
    ...listTables(ds, "diaspora"),
    ...citizenshipAndLanguages(ds),
    ...refugeeTable(ds),
    ...countyTable(ds),
  ];
}
