import { expect, test } from "vitest";
import { figureTable, formatMargin } from "../../src/server/envelope.js";
import { getMeasure } from "../../src/server/tools/get-measure.js";
import { ds } from "../helpers/ds.js";

const READING = "p:third-graders-who-read-at-grade-level";
const CARE = 'Figures marked "use with caution" have wide margins of error.';

type Input = Parameters<typeof getMeasure.run>[1];
const run = async (input: Input) => getMeasure.run(ds, input);

test("homeownership statewide and Milwaukee", async () => {
  const o = await run({ measures: ["own"], places: ["state", "079"] });
  expect(o.text.split("\n")[0]).toBe("Homeownership rate for Black residents in Wisconsin: 27.3% (2020-2024).");
  const pick = (p: string, g: string) => o.envelope.values.find((v) => v.placeId === p && v.group === g)!.display;
  expect([pick("state", "black"), pick("state", "prior"), pick("state", "white"), pick("079", "black")])
    .toEqual(["27.3%", "25.5%", "72.7%", "27.9%"]);
  expect(o.text).toContain("Source: Census Bureau, American Community Survey, 2020-2024, table B25003B.");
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
  expect(o.text).not.toContain("| Place |");
  expect(o.envelope.headline).toBe(line);
});

test("a pair with no figure is listed beside pairs that have one", async () => {
  const o = await run({ measures: [READING], places: ["state", "001"] });
  expect(o.text).toContain("\nNo figure is published for Third graders who read at grade level in Adams County.");
  expect(o.text).toContain("| Place | Measure | Group | Figure | Margin | Base | Reliability | Period |");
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
  expect(o.text).toContain("| Adams County | Homeownership rate | Black residents | Not published for this place "
    + "| not published | not published | not published | 2020-2024 |");
});

test("published notes and the caution line are caveats", async () => {
  const noted = await run({ measures: [READING], places: ["state"] });
  expect(noted.envelope.caveats).toEqual([expect.stringContaining("[source-data] Share meeting or above")]);
  expect(noted.text).toContain(noted.envelope.caveats[0]);
  const care = await run({ measures: ["income"], places: ["059"] });
  expect(care.envelope.caveats).toContain(CARE);
  expect(care.text).toContain("| $104,852 | $31,466 |");
  expect(care.text).toContain("| use with caution |");
  expect((await run({ measures: ["own"], places: ["state"] })).envelope.caveats).toEqual([]);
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
    .toBe("| Wisconsin | Homeownership rate | Black residents | 27.3% | 0.9% | 134,171 | ok | 2020-2024 |");
});
