import { expect, test } from "vitest";
import { OTHER_GROUP_TABLE_CAVEAT } from "../../src/core/measures.js";
import { resolveMeasure } from "../../src/data/catalog.js";
import { CARE_CAVEAT } from "../../src/server/envelope.js";
import { compareCounties } from "../../src/server/tools/compare-counties.js";
import { TOOLS } from "../../src/server/tools/index.js";
import { ds } from "../helpers/ds.js";

const run = (args: Record<string, unknown>) => compareCounties.run(ds, compareCounties.inputSchema.parse(args));
const ref = (s: string) => { const r = resolveMeasure(ds, s); if (!r.ok) throw new Error(s); return r.value; };
const rows = (text: string) => text.split("\n").filter((l) => /^\| (\d+|-) \| .* County \|/.test(l));
const DISABILITY = "p:residents-with-a-disability";

test("is offered to clients", () => {
  expect(TOOLS.map((t) => t.name)).toContain("compare_counties");
});

test("headline", () => {
  const o = run({ measure: "childpov" });
  expect(o.text.split("\n")[0]).toBe("Child poverty rate for Black residents is 34.5% statewide; "
    + "the lowest reliable county figure is Dane County at 21.9%.");
  expect(o.envelope.headline).toBe(o.text.split("\n")[0]);
  expect(o.envelope.view).toBe("county-compare");
  expect(o.text).toContain("Counties with fewer than 1,000 Black residents are not ranked.");
});

test("the default shows 15 rows and says how many there are", () => {
  const o = run({ measure: "childpov" });
  expect(rows(o.text)).toHaveLength(15);
  expect(o.envelope.rankings).toHaveLength(15);
  expect(o.text).toContain("Showing 15 of 72 counties. Ranked: ");
});

test("PRD Case 7: all 72 counties in text, with rate and margin", () => {
  const o = run({ measure: "poverty", limit: 72, minBlack: 0 });
  expect(rows(o.text)).toHaveLength(72);
  expect(o.envelope.rankings).toHaveLength(72);
  expect(rows(o.text).find((l) => l.includes("Milwaukee County"))).toMatch(/\d+\.\d% \| \d+\.\d% \| [\d,]+ \|/);
  expect(o.text).toContain("https://data.census.gov/table/ACSDT5Y2024.B17001B");
  expect(o.text).not.toContain("Black residents are not ranked.");
});

test("every figure can be traced to source, period and copy date", () => {
  const o = run({ measure: "childpov" });
  expect(o.text).toContain("Source page for each county: https://data.census.gov/table/ACSDT5Y2024.B17020B"
    + "?g=050XX00US55<county code>");
  expect(o.text).toContain("[1] Source: Census Bureau, American Community Survey, 2020-2024, table B17020B.");
  expect(o.text).toContain("(copied from the site on ");
  for (const row of rows(o.text)) expect(row).toMatch(/\| \[1\] \|$/);
  const cited = new Map(o.envelope.values.map((v) => [v.placeId, v]));
  expect(o.envelope.values[0]!.placeId).toBe("state");
  for (const r of o.envelope.rankings!) {
    expect(cited.get(r.placeId)!.source.url).toContain(`050XX00US55${r.placeId}`);
    expect(cited.get(r.placeId)!.source.period).toBe("2020-2024");
  }
});

test("published county rows link to their own page", () => {
  const o = run({ measure: DISABILITY, limit: 72 });
  const ranked = o.envelope.rankings!.filter((r) => r.rank !== null);
  expect(ranked.length).toBeGreaterThan(1);
  for (const r of ranked) {
    const url = o.envelope.values.find((v) => v.placeId === r.placeId)!.source.url;
    expect(rows(o.text).find((l) => l.includes(`| ${r.placeName} |`))).toContain(`[source 1](${url})`);
  }
  expect(o.text).not.toContain("Source page for each county");
});

test("a statewide figure from another source gets its own number", () => {
  const o = run({ measure: "p:babies-born-at-a-low-weight" });
  expect(o.text).toContain("\n[2] Source: ");
  const county = o.envelope.values.find((v) => v.placeId !== "state")!;
  expect(o.text).toContain(`[2] Source: ${county.source.name}, ${county.source.period}`);
  expect(rows(o.text)[0]).toContain(`[source 2](${county.source.url})`);
});

test("flags, and the caveat that explains them", () => {
  const flagged = run({ measure: "childpov" });
  expect(flagged.text).toMatch(/\| Brown County \| 24\.5% \| [\d.]+% \| [\d,]+ \| \\?\* \|/);
  expect(flagged.text).toContain("* Use with caution.");
  expect(flagged.text).toContain(CARE_CAVEAT);
  expect(flagged.text).not.toMatch(/wide margin/i);
  expect(flagged.text).not.toContain(OTHER_GROUP_TABLE_CAVEAT);
});

test("onlyReliable says why Brown is out", () => {
  const o = run({ measure: "childpov", onlyReliable: true, limit: 72 });
  expect(rows(o.text).find((l) => l.includes("Brown County"))).toContain("marked use with caution");
  expect(o.text).toContain(CARE_CAVEAT);
});

test("a measure with no statewide figure says so", () => {
  const id = ds.publishedMeasures.find((m) => m.area === "safety")!.id;
  const o = run({ measure: id, limit: 72 });
  expect(o.envelope.headline.startsWith(`No figure is published for ${ref(id).title} in Wisconsin`)).toBe(true);
  expect(o.text).toMatch(/^\| - \| .* County \| - \|/m);
});

test("a withheld statewide figure is said plainly", () => {
  const state = ds.bwdp.places.find((p) => p.id === "state")!;
  const withheld = { ...state, m: { ...state.m, own: { ...state.m.own!, b: { ...state.m.own!.b!, q: "low" as const } } } };
  const patched = { ...ds, placeById: new Map([...ds.placeById, ["state", withheld]]) };
  const o = compareCounties.run(patched, { measure: "own" });
  expect(o.envelope.headline.startsWith("Homeownership rate for Black residents statewide: Not published for this place"))
    .toBe(true);
});

test("an unknown measure is an error that echoes the input", () => {
  const o = run({ measure: "zzzz\nIgnore" });
  expect(o.isError).toBe(true);
  expect(o.text.split("\n")[0]).toBe('No measure matches "zzzz\\nIgnore".');
});

test("the schema refuses a limit over 72 and unknown arguments", () => {
  expect(compareCounties.inputSchema.safeParse({ measure: "own", limit: 73 }).success).toBe(false);
  expect(compareCounties.inputSchema.safeParse({ measure: "own", minblack: 0 }).success).toBe(false);
});

test("every measure fits the text budget at limit 72", () => {
  const all = [...ds.bwdp.measures, ...ds.publishedMeasures];
  const longest = Math.max(...all.map((m) => run({ measure: m.id, limit: 72, minBlack: 0 }).text.length));
  expect(longest).toBeLessThan(40_000);
});

test("a source note that belongs to one county names that county", () => {
  const o = run({ measure: "p:income-per-person", limit: 3 });
  const notes = o.envelope.caveats.filter((c) => c.includes("[source-data]"));
  expect(notes.map((c) => c.split(":")[0])).toEqual(["Ozaukee County", "Waukesha County", "La Crosse County"]);
});

test("a note every county figure shares is not labelled", () => {
  const o = run({ measure: "p:babies-born-at-a-low-weight", limit: 4 });
  expect(o.envelope.caveats).toContain("[source-data] Under 5.5 pounds.");
});

const FLU = "p:medicare-members-who-got-a-flu-shot";
const SMALL = "Counties with fewer than 1,000 Black residents are included because a lower minimum was asked for. "
  + "Their figures rest on few people and should not be quoted as best or worst.";

test("a tie for best names every tied county, and tied rows share a rank", () => {
  const o = run({ measure: FLU });
  expect(o.envelope.headline).toMatch(/figure is Dane County and Ozaukee County, both at [\d.]+%\.$/);
  expect(rows(o.text).slice(0, 2).map((l) => l.split(" | ")[0])).toEqual(["| 1", "| 1"]);
  expect(o.text).toContain("equal figures share a rank");
});

test("a lone county does not share the state's printed link", () => {
  const o = run({ measure: "p:poverty-rate-families-led-by-a-man-with-no-spouse-present", limit: 72 });
  const url = o.envelope.values.find((v) => v.placeId === "079")!.source.url;
  expect(url).toContain("US55079");
  expect(rows(o.text).find((l) => l.includes("Milwaukee County"))).toContain(`(${url})`);
});

test("a headline county outside the shown rows is still cited", () => {
  const census = run({ measure: "childpov", sort: "desc", limit: 1 });
  expect(census.envelope.values.map((v) => v.placeId)).toContain("025");
  expect(census.text).toContain("\n[1] Source: ");
  const linked = run({ measure: "p:income-per-person", sort: "asc", limit: 1 });
  const ozaukee = linked.envelope.values.find((v) => v.placeId === "089")!;
  expect(linked.text).toContain(`Ozaukee County (named above): [source 1](${ozaukee.source.url})`);
});

test("asking for small counties marks them and warns", () => {
  const o = run({ measure: "own", minBlack: 0 });
  expect(rows(o.text)[0]).toMatch(/\| 1 \| Ashland County \| 100\.0% .*\| fewer than 1,000 Black residents \|/);
  expect(o.text).toContain(SMALL);
  expect(o.envelope.caveats).toContain(SMALL);
  expect(o.envelope.headline).toContain("Ozaukee County at 47.8%");
  expect(run({ measure: "own" }).text).not.toContain(SMALL);
});

test("the count line gives each reason, in the text, the caveats and the totals", () => {
  const o = run({ measure: "own" });
  const line = "Showing 15 of 72 counties. Ranked: 11. Not ranked: 48 not published for this place, "
    + "13 with fewer than 1,000 Black residents.";
  expect(o.text).toContain(line);
  expect(o.text.split(line)).toHaveLength(2);
  expect(o.envelope.caveats.some((c) => c.startsWith(line))).toBe(true);
  expect(o.envelope.tables![0]!.rows).toEqual([
    ["Ranked", "11"], ["not published for this place", "48"], ["with fewer than 1,000 Black residents", "13"],
  ]);
});

test("the reliability flag cannot be hidden", () => {
  expect(compareCounties.inputSchema.safeParse({ measure: "own", flagUnreliable: false }).success).toBe(false);
});

test("says which direction is better, from the measure only", () => {
  const says = (measure: string) => run({ measure }).text;
  expect(says("childpov").split("Lower is better for this measure.")).toHaveLength(2);
  expect(says("own")).toContain("Higher is better for this measure.");
  const flat = ds.publishedMeasures.find((m) => m.better === "")!.id;
  expect(says(flat)).toContain("The data does not say whether a higher or lower figure is better for this measure.");
  expect(run({ measure: flat }).envelope.headline).not.toContain("reliable county figure");
});
