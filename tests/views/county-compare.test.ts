// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from "vitest";
import type { Envelope } from "../../src/core/types.js";
import { checkKey, type Dataset } from "../../src/data/load.js";
import { compareCounties } from "../../src/server/tools/compare-counties.js";
import type { ViewCtx } from "../../src/views/shared/app.js";
import { render, skeleton } from "../../src/views/county-compare/view.js";
import { ds } from "../helpers/ds.js";

const CHECKED_AT = "2026-12-31T21:19:57.665Z";

/** A fixture check on every Black child poverty figure, as the loader would attach the scheduled check's. */
const checkedDs: Dataset = {
  ...ds,
  checks: new Map(ds.bwdp.places.map((place) =>
    [checkKey(place.id, "childpov", "b"), { outcome: "match" as const, checkedAt: CHECKED_AT }])),
};

/** The Envelope as the host delivers it: real tool output, through JSON. */
const run = (args: Record<string, unknown>, data: Dataset = checkedDs): Envelope => JSON.parse(JSON.stringify(
  compareCounties.run(data, compareCounties.inputSchema.parse(args)).envelope));

const childPoverty = (): Envelope => run({ measure: "childpov" });

const ctx = (over: Partial<ViewCtx> = {}): ViewCtx => ({
  displayMode: "inline", canFullscreen: true, canOpen: true, canSay: true, canCall: true,
  requestFullscreen: vi.fn(async () => {}), say: vi.fn(async () => {}), open: vi.fn(async () => {}),
  callTool: vi.fn(async (args: Record<string, unknown>) => run(args)), show: vi.fn(),
  ...over,
});

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement("main");
  document.body.replaceChildren(root);
});

function draw(env: Envelope, over: Partial<ViewCtx> = {}): ViewCtx {
  const made = ctx(over);
  render(root, env, made);
  return made;
}

const all = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
const text = () => root.textContent!;
const rows = () => all(".row");
const buttons = () => all("button:not(.link)").map((b) => b.textContent);
const press = (label: string) => all("button").find((b) => b.textContent === label)!.click();

test("child poverty inline: five bars, Dane first, Brown flagged, what was left out and why", () => {
  draw(childPoverty());
  expect(text()).toContain("Black residents · 2020-2024");
  expect(root.querySelector("h2")!.textContent).toBe("Child poverty rate, by county");
  expect(text()).toContain("the lowest reliable county figure is Dane County at 21.9%");
  expect(text()).toContain("Lower is better for this measure.");
  expect(rows()).toHaveLength(5);
  expect(rows()[0]!.textContent).toMatch(/^1Dane County.*21\.9%±5\.0%$/);
  expect(rows()[1]!.querySelector(".flag")!.textContent).toBe("caution");
  expect(rows()[0]!.querySelector(".flag")).toBeNull();
  expect(rows()[0]!.querySelector("svg")!.getAttribute("aria-label"))
    .toBe("Dane County: 21.9%, margin of error ±5.0%. Wisconsin 34.5%");
  expect(all(".row .mark")).toHaveLength(5);
  expect(root.querySelector(".held")!.textContent).toBe("9 of 72 counties are ranked. "
    + "Showing the 5 lowest. 62 have no published figure for this measure. 1 has fewer than 1,000 Black residents.");
  expect(text()).toContain("Wisconsin, 34.5%");
  expect(text()).toContain("Unofficial");
  expect(text()).toContain("Source: Census Bureau, American Community Survey, table B17020B");
});

test("inline has two buttons, and each does its own thing", () => {
  const env = childPoverty();
  const made = draw(env);
  expect(buttons()).toEqual(["See all 72 counties", "What would it take?"]);
  press("See all 72 counties");
  expect(made.requestFullscreen).toHaveBeenCalledOnce();
  press("What would it take?");
  expect(made.say).toHaveBeenCalledWith(expect.stringContaining("Child poverty rate"));
  press("open table");
  expect(made.open).toHaveBeenCalledWith(env.values[0]!.source.url);
});

test("a button the host cannot honour is not drawn", () => {
  draw(childPoverty(), { canFullscreen: false, canSay: false, canOpen: false });
  expect(all("button")).toHaveLength(0);
});

test("the checked line shows only for a check, and turns neutral when a figure differs", () => {
  draw(childPoverty());
  expect(root.querySelector(".ok")!.textContent)
    .toBe("✓ Checked against the Census Bureau's own data on 2026-12-31");
  draw(run({ measure: "childpov" }, ds));
  expect(text()).not.toContain("Checked against");
  const differs = childPoverty();
  differs.values[1]!.check = { outcome: "value-differs", checkedAt: CHECKED_AT };
  draw(differs);
  expect(root.querySelector(".ok")).toBeNull();
  expect(text()).toContain("Some figures here differ from the Census Bureau's data. See the written answer.");
});

test("full screen: a real table of every county, withheld ones without any number", () => {
  draw(run({ measure: "childpov", limit: 72 }), { displayMode: "fullscreen" });
  expect(all("thead th").map((th) => th.textContent)).toEqual(["Rank", "County", "Figure", "Margin", "Base", "Flag"]);
  expect(all("tbody tr")).toHaveLength(72);
  const withheld = all("tbody tr").filter((tr) => tr.textContent!.includes("Not published for this place"));
  expect(withheld).toHaveLength(62);
  for (const tr of withheld) expect(tr.textContent).not.toMatch(/\d/);
  expect(buttons()).toContain("Find help for this need");
  expect(text()).toContain('Figures marked "use with caution"');
  expect(text()).not.toContain("Set limit to 72");
});

test("on a narrow screen the flag sits under the county name, so it cannot scroll out of sight", () => {
  draw(run({ measure: "childpov", limit: 72 }), { displayMode: "fullscreen" });
  const county = (name: string) => all("tbody th").find((th) => th.textContent!.startsWith(name))!;
  expect(county("Brown County").querySelector(".narrow")!.textContent).toBe("caution");
  expect(county("Chippewa County").querySelector(".narrow")!.textContent).toBe("fewer than 1,000 Black residents");
  expect(county("Dane County").querySelector(".narrow")).toBeNull();
});

test("full screen asks for all 72 once when it holds fewer", async () => {
  const env = childPoverty();
  const made = draw(env, { displayMode: "fullscreen" });
  render(root, env, made);
  expect(made.callTool).toHaveBeenCalledOnce();
  expect(made.callTool).toHaveBeenCalledWith({ ...env.query, limit: 72 });
  await vi.waitFor(() => expect(made.show).toHaveBeenCalled());
});

test.each([
  ["Highest first", { sort: "desc" }],
  ["Only reliable", { onlyReliable: true }],
  ["At least 1,000 Black residents", { minBlack: 0 }],
])("%s calls the tool again with one argument changed", async (label, change) => {
  const env = run({ measure: "childpov", limit: 72 });
  const made = draw(env, { displayMode: "fullscreen" });
  press(label);
  expect(made.callTool).toHaveBeenCalledWith({ ...env.query, limit: 72, ...change });
  await vi.waitFor(() => expect(made.show).toHaveBeenCalled());
});

test("the switches show what is on, and a small-county answer keeps its warning inline", () => {
  draw(run({ measure: "childpov", limit: 72 }), { displayMode: "fullscreen" });
  const pressed = () => all('[aria-pressed="true"]').map((b) => b.textContent);
  expect(pressed()).toEqual(["Lowest first", "At least 1,000 Black residents"]);
  draw(run({ measure: "childpov", sort: "desc", minBlack: 0, onlyReliable: true, limit: 72 }),
    { displayMode: "fullscreen" });
  expect(pressed()).toEqual(["Highest first", "Only reliable"]);
  draw(run({ measure: "childpov", minBlack: 0 }));
  expect(text()).toContain("should not be quoted as best or worst");
});

test("a failed or rate-limited call keeps the rows and says so", async () => {
  const callTool = vi.fn(async () => { throw new Error("429"); });
  draw(run({ measure: "childpov", limit: 72 }), { displayMode: "fullscreen", callTool });
  press("Only reliable");
  await vi.waitFor(() => expect(text()).toContain("Could not load that. The rows shown are unchanged."));
  expect(all("tbody tr")).toHaveLength(72);
  expect(all("button[disabled]")).toHaveLength(0);
});

test("an error Envelope shows the tool's message and no chart", () => {
  draw(run({ measure: "no such measure" }));
  expect(text()).toContain('No measure matches "no such measure".');
  expect(all("svg, table, button")).toHaveLength(0);
});

const NO_COUNTY = "p:adults-who-smoke";

test("a measure that ranks no county says so and draws no bars", () => {
  draw(run({ measure: NO_COUNTY }));
  expect(text()).toContain("No county is ranked for this measure.");
  expect(all("svg, .row, .legend")).toHaveLength(0);
});

test("with no county ranked there is nothing to 'see all' of; the question needs a statewide figure", () => {
  const env = run({ measure: NO_COUNTY });
  draw(env);
  expect(buttons()).toEqual(["What would it take?"]);
  for (const displayMode of ["inline", "fullscreen"] as const) {
    draw({ ...env, values: env.values.filter((v) => v.placeId !== "state") }, { displayMode, canCall: false });
    expect(buttons()).toEqual([]);
  }
});

test("under the full table, one line says what Base counts", () => {
  const line = "Base is the number of people the figure is measured on. "
    + "It is not the county's Black population, which decides whether a county is ranked.";
  draw(run({ measure: "childpov", limit: 72 }), { displayMode: "fullscreen" });
  expect(root.querySelector(".table + .base-note")!.textContent).toBe(line);
  draw(childPoverty());
  expect(text()).not.toContain(line);
});

test("with no statewide figure there is no mark and no 'statewide'", () => {
  draw(run({ measure: "p:life-expectancy-at-birth-in-years" }));
  expect(rows().length).toBeGreaterThan(0);
  expect(all(".mark")).toHaveLength(0);
  expect(text().toLowerCase()).not.toContain("statewide");
});

test("ranked rows with no margin draw no margin line and say so", () => {
  draw(run({ measure: "p:income-per-person" }));
  expect(rows()).toHaveLength(5);
  expect(all(".row .margin")).toHaveLength(0);
  expect(rows()[0]!.textContent).toContain("margin not published");
  expect(rows()[0]!.textContent).toContain("$49,665");
});

test("fewer than five ranked rows draws only those", () => {
  draw(run({ measure: "childpov", limit: 2 }));
  expect(rows()).toHaveLength(2);
});

test("when the county and statewide figures differ in source, each row and the mark name theirs", () => {
  draw(run({ measure: "p:babies-born-at-a-low-weight" }));
  for (const row of rows()) expect(row.textContent).toContain("County Health Rankings, 2025 Wisconsin workbook");
  expect(text()).toMatch(/Wisconsin, [\d.]+% \(2024\)/);
  expect(root.querySelector(".foot")!.textContent)
    .toContain("Statewide figure: Wisconsin Department of Health Services, birth tables, 2024");
  expect(text()).toContain("Black residents · 2017-2023");
});

test("markup in a place name is text", () => {
  const env = childPoverty();
  env.rankings![0]!.placeName = '<img src=x onerror="x()"> & Co';
  draw(env);
  expect(all("img")).toHaveLength(0);
  expect(text()).toContain('<img src=x onerror="x()"> & Co');
});

const CARE = 'Figures marked "use with caution" carry the site\'s own reliability flag.';

test("inline, a shown caution tag is explained in the tool's own words, and only then", () => {
  const env = childPoverty();
  draw(env);
  expect(root.querySelector(".care")!.textContent).toBe(CARE);
  draw({ ...env, caveats: env.caveats.filter((c) => c !== CARE) });
  expect(root.querySelector(".care")).toBeNull();
  draw(run({ measure: "childpov", limit: 1 }));
  expect(root.querySelector(".care")).toBeNull();
});

test("inline says which rows these are, from the order the tool used", () => {
  draw(run({ measure: "childpov", sort: "desc" }));
  expect(text()).toContain("Showing the 5 highest.");
  draw(run({ measure: "childpov", limit: 2 }));
  expect(text()).toContain("Showing the 2 lowest.");
  draw(run({ measure: "childpov", sort: "desc", limit: 1 }));
  expect(text()).toContain("Showing the 1 highest.");
  draw(run({ measure: NO_COUNTY }));
  expect(text()).not.toContain("Showing the");
});

test("full screen leaves out the asterisk note, and names the table", () => {
  draw(run({ measure: "childpov", limit: 72 }), { displayMode: "fullscreen" });
  expect(all(".notes li").map((li) => li.textContent)).not.toContain("* Use with caution.");
  expect(root.querySelector("table")!.getAttribute("aria-label")).toBe("Child poverty rate, by county");
});

test("on a narrow screen the source and its link sit under the county name", () => {
  const env = run({ measure: "p:babies-born-at-a-low-weight", limit: 72 });
  const made = draw(env, { displayMode: "fullscreen" });
  const first = all("tbody tr")[0]!.querySelector<HTMLElement>("th .narrow")!;
  expect(first.textContent).toContain("County Health Rankings, 2025 Wisconsin workbook, 2017-2023");
  first.querySelector("button")!.click();
  expect(made.open).toHaveBeenCalledWith(expect.stringMatching(/^https:/));
  expect(all("thead th").at(-1)!.className).toBe("source-column");
});

test("a Base column with nothing in it is one a narrow screen can drop", () => {
  draw(run({ measure: "p:babies-born-at-a-low-weight", limit: 72 }), { displayMode: "fullscreen" });
  expect(all("thead th")[4]!.className).toBe("empty-column");
  draw(run({ measure: "childpov", limit: 72 }), { displayMode: "fullscreen" });
  expect(all("thead th")[4]!.className).toBe("");
});

test("a redraw during a call keeps it pending, and a later failure still shows", async () => {
  let fail = () => {};
  const callTool = vi.fn(() => new Promise<Envelope>((_resolve, reject) => { fail = () => reject(new Error("429")); }));
  const env = run({ measure: "childpov", limit: 72 });
  draw(env, { displayMode: "fullscreen", callTool });
  press("Only reliable");
  draw(env, { displayMode: "fullscreen", callTool });
  expect(root.querySelector(".status")!.textContent).toBe("Loading");
  expect(all('.controls button[aria-disabled="true"]')).toHaveLength(4);
  press("Highest first");
  expect(callTool).toHaveBeenCalledOnce();
  fail();
  await vi.waitFor(() => expect(root.querySelector(".status")!.textContent).toContain("Could not load that."));
  expect(all("[aria-disabled]")).toHaveLength(0);
});

test("a switch keeps the keyboard focus while loading, after a redraw and after a failure", async () => {
  const callTool = vi.fn(async () => { throw new Error("429"); });
  const env = run({ measure: "childpov", limit: 72 });
  draw(env, { displayMode: "fullscreen", callTool });
  const focusOn = () => (document.activeElement as HTMLElement).textContent;
  all("button").find((b) => b.textContent === "Only reliable")!.focus();
  press("Only reliable");
  expect(all("button[disabled]")).toHaveLength(0);
  await vi.waitFor(() => expect(text()).toContain("Could not load that."));
  expect(focusOn()).toBe("Only reliable");
  draw(env, { displayMode: "fullscreen", callTool });
  expect(focusOn()).toBe("Only reliable");
});

test("the skeleton says it is loading", () => {
  skeleton(root);
  expect(root.querySelector('[aria-label="Loading"]')).not.toBeNull();
});

test("child poverty at 72 counties is about 52,000 characters; over 80,000 is growth to look at", () => {
  const size = JSON.stringify(run({ measure: "childpov", limit: 72 })).length;
  expect(size).toBeGreaterThan(20_000);
  expect(size).toBeLessThan(80_000);
});
