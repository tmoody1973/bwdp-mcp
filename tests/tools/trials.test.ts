import { describe, expect, test } from "vitest";
import { searchTrials } from "../../src/core/trials.js";
import { searchClinicalTrials } from "../../src/server/tools/search-clinical-trials.js";
import { ds } from "../helpers/ds.js";

const run = (input: Parameters<typeof searchClinicalTrials.run>[1]) => searchClinicalTrials.run(ds, input);
const lines = (input: Parameters<typeof searchClinicalTrials.run>[1]) => run(input).text.split("\n").filter(Boolean);
const { studies, cities, checked } = ds.bwdp.trials;
const day = ds.trackedById.get("clinicaltrials-gov")!.lastIngested!.slice(0, 10);
const COPY = `This list is the site's copy of ClinicalTrials.gov, made on ${day}. `
  + "A study may have closed or changed since, so confirm on ClinicalTrials.gov.";
const CRISIS = "If you or someone you know is struggling, call or text 988, any time.";

test("sickle cell in Milwaukee", () => {
  const o = run({ condition: "sickle cell", city: "Milwaukee" });
  expect(o.envelope.studies!.length).toBeGreaterThan(0);
  for (const s of o.envelope.studies!) {
    expect(s.url).toBe(`https://clinicaltrials.gov/study/${s.nctId}`);
    expect(s.sites.every((x) => x.city === "Milwaukee")).toBe(true);
    expect((s.title + " " + s.conditions.join(" ")).toLowerCase()).toContain("sickle cell");
    expect(o.text).toContain(s.url);
  }
  expect(o.text).toContain("confirm on the study page");
});

test("no filters returns the first 20 of all, in the data's order", () => {
  const o = run({});
  expect(o.envelope.studies!.map((s) => s.nctId)).toEqual(studies.slice(0, 20).map(([id]) => id));
  expect(o.text.split("\n")[0]).toBe(`${studies.length.toLocaleString("en-US")} of 890 studies match.`);
  expect(o.text).toContain("Showing the first 20 of 890");
});

test("unknown city offers candidates", () => {
  const o = run({ city: "Milwakee" });
  expect(o.isError).toBe(true);
  expect(o.text).toContain("Did you mean: Milwaukee?");
  expect(o.text).toContain(COPY);
});

test.each(["Zzyzx", "Chicago"])("a city with nothing like %s says so and lists every city", (typed) => {
  const o = run({ city: typed });
  expect(o.isError).toBe(true);
  expect(o.text).toContain(`No stored city starts like "${typed}".`);
  expect(o.text).not.toContain("Did you mean");
  for (const city of cities) expect(o.text).toContain(city);
});

test.each([["Lacrosse", "La Crosse"], ["fond-du-lac", "Fond du Lac"], ["eauclaire", "Eau Claire"]])(
  "%s is refused and %s suggested", (typed, city) => {
    const o = run({ city: typed });
    expect(o.isError).toBe(true);
    expect(o.envelope.studies).toBeUndefined();
    expect(o.text).toContain(`Did you mean: ${city}?`);
  });

test("no status argument exists", () => {
  expect(Object.keys(searchClinicalTrials.inputSchema.shape)).toEqual(["condition", "city", "limit"]);
});

test("condition and city ignore case and outer spaces", () => {
  expect(searchTrials(ds, { condition: "  SICKLE cell ", city: "milwaukee" }))
    .toEqual(searchTrials(ds, { condition: "sickle cell", city: "Milwaukee" }));
  expect(searchTrials(ds, {})).toHaveLength(studies.length);
});

test("the copy date follows the headline of every answer", () => {
  // The copy is made on or after the day the site checked its list.
  expect(day >= checked).toBe(true);
  for (const input of [{}, { condition: "sickle cell" }, { condition: "zzzz" }, { city: "Madison" }, { city: "x" }]) {
    expect(lines(input)[1]).toBe(COPY);
  }
});

const CLOSING = "Open to everyone who qualifies. Copied from ClinicalTrials.gov by the site on "
  + `${day}. Studies open and close often, so confirm on the study page.`;
const SOURCE = "Source: ClinicalTrials.gov. https://clinicaltrials.gov/";

test("the site's words follow the study list, and the enrollment table comes last", () => {
  const all = lines({});
  const at = all.indexOf(CLOSING);
  expect(all[at - 1]).toBe(`https://clinicaltrials.gov/study/${studies[19]![0]}`);
  expect(all[at + 1]).toBe(SOURCE);
  expect(all[at + 2]).toMatch(/^Data: site build /);
  expect(all[at + 3]).toBe("### Who joined studies held only in Wisconsin");
  expect(all.at(-1)).toBe('The site records the newest data from this source as "through 2026".');
});

test("a zero-match answer has no open-to-everyone line", () => {
  const o = run({ condition: "zzzz" });
  expect(o.text).not.toContain("Open to everyone");
  expect(o.text).not.toContain("study page");
  for (const part of [COPY, "0 of 890", "Search ClinicalTrials.gov:", SOURCE, "### Who joined"]) {
    expect(o.text).toContain(part);
  }
});

test.each(["suicide", "Suicidal", "crisis", "overdose", "overdoses", "self-harm", "self harm", "self-harming"])("988 for %s", (condition) => {
  expect(lines({ condition })[2]).toBe(CRISIS);
  expect(run({ condition }).envelope.caveats).toContain(CRISIS);
  expect(run({ condition, city: "Nowhere" }).text).toContain(CRISIS);
});

test.each(["asthma", "cancer"])("no 988 line for %s", (condition) => {
  expect(run({ condition }).text).not.toContain("988");
});

test("a search with no match is plain and guesses nothing", () => {
  const o = run({ condition: "zzzz", city: "Milwaukee" });
  expect(o.isError).toBeUndefined();
  expect(o.envelope.headline).toBe('0 of 890 studies match condition "zzzz" in Milwaukee.');
  expect(o.envelope.studies).toEqual([]);
  expect(o.text).toContain("Search ClinicalTrials.gov: https://clinicaltrials.gov/");
});

test("source text is marked and the fifth stored item is not shown", () => {
  const o = run({ limit: 1 });
  const [first] = o.envelope.studies!;
  expect(first!.title).toBe(`[source-data] ${studies[0]![1]}`);
  expect(first!.conditions.every((c) => c.startsWith("[source-data] "))).toBe(true);
  expect(first!.sites.every((s) => s.name.startsWith("[source-data] "))).toBe(true);
  expect(Object.keys(first!)).toEqual(["nctId", "title", "conditions", "url", "sites"]);
  expect(o.text).not.toContain(studies[0]![4]);
});

test("the text names three sites and counts the rest; the data keeps all", () => {
  const o = run({ limit: 1 });
  const total = studies[0]![3].length;
  expect(o.envelope.studies![0]!.sites).toHaveLength(total);
  expect(o.text).toContain(`and ${total - 3} more`);
});

test("the enrollment table is the site's, with its note, source and period", () => {
  const o = run({});
  const [site] = ds.bwdp.lists.sections.trials;
  expect(o.envelope.tables).toEqual([site]);
  expect(o.text).toContain("| Substance use | 34 | 87,827 | 11.2% |");
  expect(o.text).toContain(site!.note);
  expect(o.text).toContain("Source: ClinicalTrials.gov, posted results, https://clinicaltrials.gov/data-api/api");
  expect(o.text).toContain('"through 2026"');
});

describe("size", () => {
  test("no city or unfiltered answer at limit 50 passes 40,000 characters", () => {
    const longest = Math.max(...[undefined, ...cities].map((city) => run({ city, limit: 50 }).text.length));
    expect(longest).toBeLessThan(40_000);
  });
});

test("an answer that would pass 40,000 characters is refused with how to narrow it", () => {
  const long = studies.map(([id, , conditions, sites, date]) =>
    [id, "word ".repeat(300), conditions, sites, date] as (typeof studies)[number]);
  const big = { ...ds, bwdp: { ...ds.bwdp, trials: { ...ds.bwdp.trials, studies: long } } };
  const full = searchClinicalTrials.run(big, { condition: "word", limit: 50 });
  expect(full.isError).toBe(true);
  expect(full.text.split("\n")[1]).toBe(COPY);
  expect(full.text).toContain("smaller limit");
});
