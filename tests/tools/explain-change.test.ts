import { expect, test } from "vitest";
import { explainChange } from "../../src/server/tools/explain-change.js";
import { CARE_CAVEAT } from "../../src/server/envelope.js";
import { ds } from "../helpers/ds.js";

const run = (measure: string, place: string) => explainChange.run(ds, { measure, place });
const firstLine = (text: string) => text.split("\n")[0];

test("homeownership headline", () => {
  const o = run("own", "state");
  expect(firstLine(o.text)).toBe("Homeownership rate for Black residents in Wisconsin went from 25.5% (2015-2019) to 27.3% (2020-2024): +1.8 points, a real change.");
  expect(o.envelope.change).toMatchObject({ significant: true, deltaDisplay: "+1.8 points" });
  expect(o.envelope.change!.combinedMargin!).toBeCloseTo(0.0121, 3);
  expect(o.text).toContain("Combined margin of error: 1.2 points");
});

test("both figures carry their own numbered source, prior first", () => {
  const o = run("own", "state");
  expect(o.envelope.values.map((v) => v.group)).toEqual(["prior", "black"]);
  expect(o.text).toMatch(/\[1\] Source: .*, 2015-2019, table/);
  expect(o.text).toMatch(/\[2\] Source: .*, 2020-2024, table/);
});

test("home-loan denial is reported but not tested", () => {
  const o = run("denial", "state");
  expect(firstLine(o.text)).toContain("from 28.5% (2020) to 36.8% (2025): +8.3 points, not tested, because the source gives no margin of error.");
  expect(o.envelope.change).toMatchObject({ combinedMargin: null, significant: null });
  expect(o.text).toContain("Combined margin of error: not published");
});

test("published figure with a prior year", () => {
  const o = run("p:third-graders-who-read-at-grade-level", "079");
  expect(firstLine(o.text)).toContain("from 17.1% (2023-24) to 17.8% (2025-26): +0.7 points, not tested");
});

test("no prior figure", () => {
  const row = ds.bwdp.published.find((r) => r.pb === null)!;
  const o = run(row.id, row.place);
  expect(o.isError).toBeUndefined();
  expect(o.envelope.change).toBeUndefined();
  expect(o.text).toContain("No earlier figure is published, so no change can be shown.");
  expect(o.envelope.values).toHaveLength(1);
});

test("no row at all", () => {
  const o = run("p:third-graders-who-read-at-grade-level", "001");
  expect(o.isError).toBeUndefined();
  expect(o.envelope.headline).toBe("No figure is published for Third graders who read at grade level in Adams County.");
  expect(o.text).not.toContain("| Place |");
});

test("a withheld figure shows no change", () => {
  const p = ds.bwdp.places.find((x) => x.m.own?.b.q === "low")!;
  const o = run("own", p.id);
  expect(o.isError).toBeUndefined();
  expect(o.envelope.change).toBeUndefined();
  expect(o.envelope.headline).toContain("The figure is not published for this place, so no change can be shown.");
});

test("a flagged figure says use with caution in the headline", () => {
  const row = ds.bwdp.published.find((r) => r.q === "care" && r.pb !== null)!;
  const o = run(row.id, row.place);
  expect(o.envelope.headline).toContain("use with caution");
  expect(o.envelope.caveats).toContain(CARE_CAVEAT);
});

test("unknown measure or place is an error", () => {
  expect(run("nope-nope", "state").isError).toBe(true);
  expect(run("own", "Milwakee").isError).toBe(true);
});

test("an unknown argument is refused", () => {
  expect(explainChange.inputSchema.safeParse({ measure: "own", place: "state", year: 2020 }).success).toBe(false);
});

const UNROUNDED = "The difference and the test use the unrounded figures.";

test("the margin of a rate change is in points, followed by the rounding note", () => {
  const o = run("unemployed", "state");
  expect(o.text).toContain(`Combined margin of error: 0.8 points\n${UNROUNDED}`);
});

test.each([["011", "Buffalo"], ["099", "Price"]])("a zero margin is not tested (%s %s)", (place) => {
  const o = run("own", place);
  expect(firstLine(o.text))
    .toContain("not tested, because the source gives a margin of error of zero for one of the figures.");
  expect(o.envelope.change).toMatchObject({ significant: null, combinedMargin: null });
  expect(o.envelope.change).not.toHaveProperty("untested");
  expect(o.text).toContain(`Combined margin of error: not calculated\n${UNROUNDED}`);
});

test("when only the current figure is withheld, the headline says which", () => {
  const p = ds.bwdp.places.find((x) => x.m.unemployed?.b.q === "low" && x.m.unemployed.pb?.q !== "low"
    && x.m.unemployed.pb)!;
  const o = run("unemployed", p.id);
  expect(o.envelope.headline)
    .toContain("The current figure is not published for this place, so no change can be shown.");
  expect(o.envelope.change).toBeUndefined();
});
