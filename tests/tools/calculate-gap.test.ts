import { expect, test } from "vitest";
import { GAP_NOTE } from "../../src/core/gap.js";
import { OTHER_GROUP_TABLE_CAVEAT } from "../../src/core/measures.js";
import { CARE_CAVEAT } from "../../src/server/envelope.js";
import { calculateGap } from "../../src/server/tools/calculate-gap.js";
import { TOOLS } from "../../src/server/tools/index.js";
import { ds } from "../helpers/ds.js";

const run = (args: unknown) => calculateGap.run(ds, calculateGap.inputSchema.parse(args));
const METHOD = "rounded to the nearest whole number";

test("is offered to clients", () => {
  expect(TOOLS.map((t) => t.name)).toContain("calculate_gap");
});

test("tool refuses a forecast-shaped argument", () => {
  expect(calculateGap.inputSchema.safeParse({ measure: "own", place: "state", year: 2030 }).success).toBe(false);
  expect(calculateGap.inputSchema.safeParse({ measure: "own", targetRate: 0.5 }).success).toBe(false);
});

test("text carries the not-a-forecast note, the method and the sources", () => {
  const o = run({ measure: "own", targets: ["white"] });
  expect(o.text.split("\n")[0]).toBe("Wisconsin: 60,900 more Black households owning a home would bring "
    + 'the Black rate (27.3%) to the target "White residents in Wisconsin" (72.7%, margin of error 0.3 points).');
  expect(o.envelope.headline).toBe(o.text.split("\n")[0]);
  expect(o.text).toContain("| Target | Their figure | Margin | Gap |");
  expect(o.text).toContain("| White residents in Wisconsin | 72.7% | 0.3 points | 60,900 |");
  expect(o.text).toContain(GAP_NOTE);
  expect(o.text.split(METHOD)).toHaveLength(2);
  expect(o.text).toContain("[1] Source: ");
  expect(o.text).toContain("[2] Source: ");
  expect(o.text).toContain("(copied from the site on ");
  expect(o.envelope.caveats).toContain(GAP_NOTE);
  expect(o.envelope.caveats).toContain(OTHER_GROUP_TABLE_CAVEAT);
  expect(o.envelope.view).toBe("gap-calculator");
  expect(o.envelope.values.map((v) => v.group)).toEqual(["black", "white"]);
  expect(o.envelope.isForecast).toBe(false);
});

test("income and denial say why and count nobody", () => {
  for (const [measure, why] of [
    ["income", "No people estimate is given: this measure is a dollar amount, not a count of people."],
    ["denial", "No people estimate is given: the base counts loan applications, not people."],
  ]) {
    const o = run({ measure, targets: ["white"] });
    expect(o.text).toContain(why);
    expect(o.envelope.caveats).toContain(why);
    expect(o.text).not.toMatch(/more Black/);
    expect(o.text).not.toContain(METHOD);
    expect(o.envelope.targets!.every((t) => t.estimate === null)).toBe(true);
  }
});

test("the best county is named and cited as itself", () => {
  const o = run({ measure: "childpov", targets: ["best_county"] });
  expect(o.envelope.targets![0]!.label).toBe("Best county: Dane County");
  expect(o.envelope.values[1]).toMatchObject({ placeId: "025", group: "black" });
  expect(o.text).toContain("Counties with fewer than 1,000 Black residents are not used as the best county.");
});

test("every target already there", () => {
  const o = run({ measure: "income", place: "065", targets: ["best_county"] });
  expect(o.envelope.headline).toBe("Black residents in Lafayette County are already at or past every comparison "
    + "figure shown for Median household income.");
  expect(o.text).not.toContain(METHOD);
});

test("an untested lead reads as a lead that was not tested, not as a gap", () => {
  const o = run({ measure: "own", place: "053", targets: ["best_county"] });
  expect(o.envelope.headline).toBe("Homeownership rate for Black residents in Jackson County is 100.0%, 52.2 points "
    + 'higher than the comparison figure "Best county: Ozaukee County" (47.8%, margin of error 10.4 points). '
    + "Higher is better for this measure, so Jackson County is on the better side. The difference could not be tested: "
    + "the source gives no usable margin of error for one of the figures.");
  expect(o.text).not.toMatch(/already/i);
  expect(o.text).not.toMatch(/target|Gap/);
});

test("a place that is its own best county says so", () => {
  const o = run({ measure: "childpov", place: "025", targets: ["best_county"] });
  expect(o.text).toContain("Best county: this is the place itself.");
  expect(o.text).not.toContain("Already there");
  expect(o.envelope.targets).toEqual([]);
});

test("a best-county headline shows the margin, and its own source page is linked", () => {
  const o = run({ measure: "own" });
  expect(o.envelope.headline)
    .toContain('"Best county: Ozaukee County" (47.8%, margin of error 10.4 points).');
  const best = o.envelope.values[1]!;
  expect(best.source.url).toContain("050XX00US55089");
  expect(o.text).toContain(`Best county source page: ${best.source.url}`);
});

test("a dollar target shows its margin in dollars", () => {
  const o = run({ measure: "income", targets: ["white"] });
  expect(o.envelope.headline).toContain("is $81,064 (margin of error $432).");
});

test("no nobroadband answer counts anyone or calls the base households", () => {
  for (const place of ds.bwdp.places) {
    const o = run({ measure: "nobroadband", place: place.id });
    const rest = o.text.replace(/No people estimate is given: the site labels[^\n]*/g, "");
    expect(rest).not.toMatch(/households/i);
    expect(rest).not.toContain(METHOD);
    expect((o.envelope.targets ?? []).every((t) => t.estimate === null)).toBe(true);
  }
});

test("a care figure is flagged and counts nobody", () => {
  const place = ds.bwdp.places.find((p) => {
    const f = p.m.own;
    return f?.b?.q === "care" && f.w && f.w.q !== "low" && f.w.v > f.b.v;
  })!;
  const o = run({ measure: "own", place: place.id, targets: ["white"] });
  expect(o.envelope.headline).toContain("(use with caution)");
  expect(o.envelope.caveats).toContain(CARE_CAVEAT);
  expect(o.envelope.targets![0]!.estimate).toBeNull();
  expect(o.text).not.toMatch(/more Black/);
});

test("a withheld current value gives no gap", () => {
  const p = ds.bwdp.places.find((x) => x.m.own?.b?.q === "low")!;
  const o = run({ measure: "own", place: p.id });
  expect(o.isError).toBeUndefined();
  expect(o.envelope.targets).toEqual([]);
  expect(o.envelope.headline).toBe(
    `Homeownership rate for Black residents in ${p.name}: Not published for this place, so no gap can be calculated.`);
});

test("only the state itself asked for gives a plain answer", () => {
  const o = run({ measure: "own", targets: ["state"] });
  expect(o.envelope.targets).toEqual([]);
  expect(o.envelope.headline)
    .toBe("No comparison figure is available for Homeownership rate for Black residents in Wisconsin.");
  expect(o.text).toContain("Black residents statewide: this is the place itself, so it is left out.");
});

test("published measure is declined with a pointer", () => {
  const o = run({ measure: "p:third-graders-who-read-at-grade-level" });
  expect(o.isError).toBe(true);
  expect(o.text).toContain("calculate_gap works for the 10 Census and home-loan measures. Use get_measure for this one.");
});

test("unknown measure and place are errors", () => {
  expect(run({ measure: "nope" }).isError).toBe(true);
  expect(run({ measure: "own", place: "nowhere" }).isError).toBe(true);
});
