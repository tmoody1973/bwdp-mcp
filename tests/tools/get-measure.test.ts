import { expect, test } from "vitest";
import { ALL_GROUPS, OTHER_GROUP_TABLE_CAVEAT } from "../../src/core/measures.js";
import { allMeasures } from "../../src/data/catalog.js";
import { figureTable, formatMargin } from "../../src/server/envelope.js";
import { getMeasure } from "../../src/server/tools/get-measure.js";
import { ds } from "../helpers/ds.js";

const READING = "p:third-graders-who-read-at-grade-level";
const CARE = 'Figures marked "use with caution" carry the site\'s own reliability flag.';

type Input = Parameters<typeof getMeasure.run>[1];
const run = async (input: Input) => getMeasure.run(ds, input);

test("homeownership statewide and Milwaukee", async () => {
  const o = await run({ measures: ["own"], places: ["state", "079"] });
  expect(o.text.split("\n")[0]).toBe("Homeownership rate for Black residents in Wisconsin: 27.3% (2020-2024).");
  const pick = (p: string, g: string) => o.envelope.values.find((v) => v.placeId === p && v.group === g)!.display;
  expect([pick("state", "black"), pick("state", "prior"), pick("state", "white"), pick("079", "black")])
    .toEqual(["27.3%", "25.5%", "72.7%", "27.9%"]);
  expect(o.text).toContain("[1] Source: Census Bureau, American Community Survey, 2020-2024, table B25003B.");
  expect(o.envelope.view).toBe("brief");
  expect(o.envelope.headline).toBe(o.text.split("\n")[0]);
});

test("every value carries source, period and copy date", async () => {
  const o = await run({ measures: ["own", "denial", READING], places: ["state"] });
  expect(o.envelope.values.length).toBeGreaterThan(0);
  for (const v of o.envelope.values) {
    expect(v.source.url).toMatch(/^https?:\/\//);
    expect(v.source.period).not.toBe("");
    expect(v.source.lastIngested).toBe(ds.build.copiedAt);
  }
});

test("no figure for this place is said plainly, with no empty table", async () => {
  const o = await run({ measures: [READING], places: ["001"] });
  expect(o.isError).toBeUndefined();
  const line = "No figure is published for Third graders who read at grade level in Adams County.";
  expect(o.text.split("\n")[0]).toBe(line);
  expect(o.text.split(line)).toHaveLength(2);
  expect(o.text).not.toContain("|Place|");
  expect(o.envelope.headline).toBe(line);
});

test("a pair with no figure is listed beside pairs that have one", async () => {
  const o = await run({ measures: [READING], places: ["state", "001"] });
  expect(o.text).toContain("\nNo figure is published for Third graders who read at grade level in Adams County.");
  expect(o.text).toContain("|Place|Measure|Group|Figure|Margin|Base|Reliability|Period|Source|");
});

test("a group filter that matches nothing names the group, not the whole measure", async () => {
  const o = await run({ measures: ["own"], places: ["079"], groups: ["us"] });
  expect(o.envelope.headline)
    .toBe("No figure is published for Homeownership rate for Black residents nationwide in Milwaukee County.");
});

test("a withheld figure is never printed as a number", async () => {
  const o = await run({ measures: ["own"], places: ["001"] });
  expect(o.envelope.headline)
    .toBe("Homeownership rate for Black residents in Adams County: Not published for this place (2020-2024).");
  expect(o.text).toContain("|Adams County|Homeownership rate|Black residents|Not published for this place"
    + "|not published|not published|not published|2020-2024|[1]|");
});

test("published notes and the caution line are caveats", async () => {
  const noted = await run({ measures: [READING], places: ["state"] });
  expect(noted.envelope.caveats).toEqual([expect.stringContaining("[source-data] Share meeting or above")]);
  expect(noted.text).toContain(noted.envelope.caveats[0]);
  const care = await run({ measures: ["income"], places: ["059"] });
  expect(care.envelope.caveats).toContain(CARE);
  expect(care.text).toContain("|$104,852|$31,466|");
  expect(care.text).toContain("|use with caution|");
  expect((await run({ measures: ["own"], places: ["state"], groups: ["black"] })).envelope.caveats).toEqual([]);
});

test.each([
  [{ measures: ["homeownershp"], places: ["state"] }, "No measure matches \"homeownershp\"."],
  [{ measures: ["own"], places: ["Milwakee"] }, "Did you mean: Milwaukee County?"],
])("unresolved input %j", async (input, message) => {
  const o = await run(input);
  expect(o.isError).toBe(true);
  expect(o.text).toContain(message);
  expect(o.envelope.values).toEqual([]);
});

test("groups filter; an empty list means every group; repeated names count once", async () => {
  const values = async (input: Input) => (await run(input)).envelope.values;
  expect(await values({ measures: ["own"], places: ["state"], groups: ["black"] })).toHaveLength(1);
  expect(await values({ measures: ["own", "Homeownership rate"], places: ["state", "wi"], groups: [] })).toHaveLength(7);
});

test("an unknown argument is an error, not ignored", () => {
  const typo = { measures: ["own"], places: ["state"], plcae: ["079"] };
  expect(getMeasure.inputSchema.safeParse(typo).success).toBe(false);
});

test("input limits", () => {
  const six = ["1", "2", "3", "4", "5", "6"];
  expect(getMeasure.inputSchema.safeParse({ measures: six, places: ["state"] }).success).toBe(false);
  expect(getMeasure.inputSchema.safeParse({ measures: ["own"], places: [] }).success).toBe(false);
  expect(getMeasure.description).toContain('"all_counties"');
});

test("shared formatter", async () => {
  expect([formatMargin(0.0091, "rate"), formatMargin(31466, "usd"), formatMargin(null, "rate")])
    .toEqual(["0.9%", "$31,466", "not published"]);
  const { values } = (await run({ measures: ["own"], places: ["state"], groups: ["black"] })).envelope;
  expect(figureTable(values).split("\n")[2])
    .toBe("|Wisconsin|Homeownership rate|Black residents|27.3%|0.9%|134,171|ok|2020-2024|[1]|");
});

/** Every table row's [n] must name the source line that carries that row's name, period and table. */
function expectRowsToResolve(o: Awaited<ReturnType<typeof run>>) {
  const lines = o.text.split("\n");
  const rows = lines.filter((line) => line.startsWith("|") && !line.startsWith("|---")).slice(1);
  expect(rows).toHaveLength(o.envelope.values.length);
  rows.forEach((row, i) => {
    const { source } = o.envelope.values[i]!;
    const ref = /\|(\[\d+\])\|$/.exec(row)![1]!;
    const table = source.table ? `, table ${source.table}` : "";
    const line = lines.filter((l) => l.startsWith(`${ref} Source: `));
    expect(line).toHaveLength(1);
    expect(line[0]).toContain(`Source: ${source.name}, ${source.period}${table}. `);
  });
}

test("two-source answer: each row's number resolves to its own source line", async () => {
  const o = await run({ measures: ["own", "p:infant-deaths-per-1-000-live-births"], places: ["state", "079"] });
  expect(new Set(o.envelope.values.map((v) => v.source.id)).size).toBeGreaterThan(2);
  expectRowsToResolve(o);
});

test("two Census measures cite different numbers", async () => {
  const o = await run({ measures: ["own", "childpov"], places: ["state"], groups: ["black"] });
  expect(o.text).toContain("|2020-2024|[1]|");
  expect(o.text).toContain("|2020-2024|[2]|");
  expectRowsToResolve(o);
});

test("one source across several places prints one line and says where the other links are", async () => {
  const o = await run({ measures: ["own"], places: ["079", "025"], groups: ["black"] });
  const lines = o.text.split("\n").filter((line) => line.includes("Source: "));
  expect(lines).toEqual([expect.stringContaining(`[1] Source: `)]);
  expect(lines[0]).toContain(o.envelope.values[0]!.source.url);
  expect(lines[0]).toContain("structuredContent.values");
  expect(o.envelope.values[1]!.source.url).not.toBe(o.envelope.values[0]!.source.url);
  const single = await run({ measures: ["own"], places: ["079"], groups: ["black"] });
  expect(single.text).not.toContain("structuredContent.values");
});

test("all_counties takes exactly one measure", async () => {
  const o = await run({ measures: ["own", "childpov"], places: [" All_Counties "] });
  expect(o.isError).toBe(true);
  expect(o.text).toContain("all_counties works with one measure at a time");
  expect(o.text).toContain("compare_counties");
  expect(o.envelope.values).toEqual([]);
});

test("one-measure all_counties text stays under 40,000 characters for every measure", async () => {
  const sizes = await Promise.all(allMeasures(ds).map(async (m) => {
    const o = await run({ measures: [m.id], places: ["all_counties"], groups: [...ALL_GROUPS] });
    return { id: m.id, chars: o.text.length };
  }));
  const largest = sizes.sort((a, b) => b.chars - a.chars)[0]!;
  expect(largest.chars, largest.id).toBeLessThan(40_000);
});

test("a care value says so in the headline", async () => {
  const o = await run({ measures: ["income"], places: ["059"], groups: ["asian"] });
  expect(o.envelope.headline)
    .toBe("Median household income for Asian residents in Kenosha County: $104,852 (2020-2024, use with caution).");
});

test("Census figures for other groups carry the table caveat", async () => {
  const other = await run({ measures: ["own"], places: ["state"], groups: ["white"] });
  expect(other.envelope.caveats).toContain(OTHER_GROUP_TABLE_CAVEAT);
  expect(other.text).toContain(OTHER_GROUP_TABLE_CAVEAT);
  expect(other.envelope.values[0]!.source.table).toBeUndefined();
  for (const input of [{ measures: ["own"], groups: ["black" as const] }, { measures: [READING] }]) {
    expect((await run({ places: ["state"], ...input })).envelope.caveats).not.toContain(OTHER_GROUP_TABLE_CAVEAT);
  }
});

test("echoed input is bounded", async () => {
  for (const input of [{ measures: ["x".repeat(5000)], places: ["state"] },
    { measures: ["own"], places: ["x".repeat(5000)] }]) {
    // Every error ends with the data line; the bound is on what comes before it.
    expect((await run(input)).text.split("\nData: site build ")[0]!.length).toBeLessThan(300);
  }
});

test("the nationwide figure has its own source line and national link", async () => {
  const o = await run({ measures: ["own"], places: ["state"], groups: ["black", "us"] });
  const lines = o.text.split("\n").filter((line) => line.includes("Source: "));
  expect(lines).toEqual([expect.stringContaining("040XX00US55"), expect.stringContaining("010XX00US")]);
  expect(o.text).toContain("|44.0%|0.3%|15,641,707|ok|2020-2024|[2]|");
  expect(lines[1]).toMatch(/^\[2\] Source: /);
  expect(o.text).not.toContain("Link shown for the first");
});
