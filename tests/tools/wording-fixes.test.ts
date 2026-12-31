/** Wording a person reads, from the S1 final review (MOO-1018). */
import { describe, expect, test } from "vitest";
import { valuesFor } from "../../src/core/measures.js";
import { allMeasures } from "../../src/data/catalog.js";
import { CARE_CAVEAT, errorOutput, UNOFFICIAL } from "../../src/server/envelope.js";
import { readResource } from "../../src/server/resources.js";
import { TOOLS } from "../../src/server/tools/index.js";
import { ds } from "../helpers/ds.js";

const call = async (name: string, args: unknown) => {
  const tool = TOOLS.find((t) => t.name === name)!;
  return tool.run(ds, tool.inputSchema.parse(args));
};
const READING = "p:third-graders-who-read-at-grade-level";
const CENSUS_CAVEAT = "The site cites the Census table for Black residents";

describe("the caution flag sits only on the figure the site flags", () => {
  test("every published row: only the current Black figure carries it", () => {
    let flagged = 0;
    for (const m of allMeasures(ds).filter((x) => x.kind === "published")) {
      for (const place of ds.bwdp.places) {
        const values = valuesFor(ds, place, m);
        flagged += values.filter((v) => v.reliability === "care").length;
        expect(values.filter((v) => v.group !== "black" && v.reliability !== "unflagged")).toEqual([]);
      }
    }
    expect(flagged).toBe(ds.bwdp.published.filter((r) => r.q === "care").length);
  });

  test.each([
    ["get_measure", { measures: [READING], places: ["Brown"] }],
    ["explain_change", { measure: READING, place: "Brown" }],
    ["get_topic_brief", { topic: "education", place: "Brown" }],
  ])("%s flags no prior, everyone, White or U.S. figure", async (name, args) => {
    const o = await call(name, args);
    const reading = o.envelope.values.filter((v) => v.measureId === READING);
    expect(reading.filter((v) => v.reliability === "care").map((v) => v.group)).toEqual(["black"]);
    expect(o.envelope.caveats).toContain(CARE_CAVEAT);
  });

  test("the prior figure in a change headline is not flagged", async () => {
    const o = await call("explain_change", { measure: READING, place: "Brown" });
    expect(o.envelope.headline).not.toMatch(/from [\d.]+% \([^)]*use with caution/);
  });
});

describe("two statewide counts are never under one label", () => {
  const state = ds.placeById.get("state")!;
  const any = ds.bwdp.more.any.toLocaleString("en-US");
  const perPlace = state.black.toLocaleString("en-US");
  const differ = `The site publishes two statewide counts of Black residents, ${any} and ${perPlace}, `
    + "and its data does not state here how they differ.";

  test("list_catalog and bwdp://catalog label the column and say so", async () => {
    const o = await call("list_catalog", {});
    for (const text of [o.text, readResource(ds, "bwdp://catalog")![1]!.text]) {
      expect(text).toContain(`Black residents (per-place count, ${ds.bwdp.meta.period})`);
      expect(text).toContain(differ);
    }
    expect(o.envelope.tables!.find((t) => t.title === "Places")!.note).toBe(differ);
  });

  test("the state place resource says the same, with one note about sources", () => {
    const text = readResource(ds, "bwdp://places/state")![1]!.text;
    expect(text).toContain(differ);
    expect(text).toContain("The site does not state a source table or link for the resident counts.");
    expect(text).not.toContain("does not publish a link");
    expect(readResource(ds, "bwdp://places/079")![1]!.text).not.toContain("two statewide counts");
  });
});

describe("the Census caveat only goes on Census survey figures", () => {
  test("home-loan data does not get it", async () => {
    const o = await call("calculate_gap", { measure: "denial", place: "Milwaukee" });
    expect(o.envelope.values.some((v) => v.group === "white" || v.group === "all")).toBe(true);
    expect(o.text).not.toContain(CENSUS_CAVEAT);
  });
  test("a Census measure still does", async () => {
    expect((await call("calculate_gap", { measure: "own" })).text).toContain(CENSUS_CAVEAT);
  });
});

describe("a place already on the better side is not told it has a target and a gap", () => {
  const UNTESTED = "The difference could not be tested: the source gives no usable margin of error for one of the figures.";

  test("higher is better", async () => {
    const o = await call("calculate_gap", { measure: "own", place: "Jackson" });
    expect(o.envelope.headline).toBe("Homeownership rate for Black residents in Jackson County is 100.0%, 52.2 points "
      + 'higher than the comparison figure "Best county: Ozaukee County" (47.8%, margin of error 10.4 points). '
      + `Higher is better for this measure, so Jackson County is on the better side. ${UNTESTED}`);
    expect(o.text).toContain("| Comparison figure | Their figure | Margin | Difference |");
    expect(o.text).toContain("| Best county: Ozaukee County | 47.8% | 10.4 points | Ahead by 52.2 points |");
    expect(o.envelope.targets![0]).toMatchObject({ estimate: null, estimateDisplay: "Ahead by 52.2 points" });
    expect(o.envelope.caveats).toContain(UNTESTED);
  });

  test("lower is better; Dane denial is ahead of the state and behind White residents, so the behind row leads", async () => {
    const o = await call("calculate_gap", { measure: "denial", place: "Dane" });
    expect(o.envelope.headline).toContain('is 25.4%; the comparison figure "White residents in Dane County" is 10.4%');
    expect(o.envelope.headline).not.toContain("on the better side");
    expect(o.envelope.headline).not.toContain("target");
    expect(o.text).toContain("| Black residents statewide | 36.8% | not published | Ahead by 11.4 points |");
    expect(o.envelope.caveats).toContain("No people estimate is given: the base counts loan applications, not people.");
    expect(o.envelope.caveats).toContain(UNTESTED);
  });

  test("every row of every place: ahead reads ahead, and nobody is counted", async () => {
    for (const m of allMeasures(ds).filter((x) => x.kind === "place" && x.better !== "")) {
      for (const place of ds.bwdp.places) {
        const o = await call("calculate_gap", { measure: m.id, place: place.id });
        const [current, ...targets] = o.envelope.values;
        targets.forEach((t, i) => {
          const ahead = m.better === "high" ? current!.value! > t.value! : current!.value! < t.value!;
          const { estimate, estimateDisplay } = o.envelope.targets![i]!;
          if (!ahead) return;
          expect(estimate).toBeNull();
          expect(estimateDisplay).toMatch(/^(Ahead by |Already there)/);
          if (m.id === "denial" && (t.margin === null || current!.margin === null)) {
            expect(o.envelope.caveats).toContain(UNTESTED);
          }
        });
        for (const t of targets) {
          if (m.id === "denial" && (t.margin === null || current!.margin === null)) {
            expect(o.text).toContain("could not be tested");
          }
        }
      }
    }
  });
});

describe("the site's footnotes travel with their figures", () => {
  const BROADBAND = "[source-data] Includes homes with no computer. The earlier figure is much higher partly because "
    + 'home internet grew quickly. (The site\'s note on "Homes without home internet".)';
  const title = ds.measureById.get("nobroadband")!.t;
  const note = BROADBAND.replace("Homes without home internet", title);

  test.each([
    ["get_measure", { measures: ["nobroadband"], places: ["state"] }],
    ["explain_change", { measure: "nobroadband", place: "state" }],
    ["compare_counties", { measure: "nobroadband" }],
    ["calculate_gap", { measure: "nobroadband" }],
    ["get_topic_brief", { topic: "technology" }],
  ])("%s", async (name, args) => {
    const o = await call(name, args);
    expect(o.envelope.caveats).toContain(note);
    expect(o.text.split(note)).toHaveLength(2);
  });

  test.each([
    ["denial", "Covers all types of home loan."], ["income", "Not compared over time"],
  ])("%s", async (measure, start) => {
    const o = await call("get_measure", { measures: [measure], places: ["state"] });
    expect(o.envelope.caveats.join("\n")).toContain(`[source-data] ${start}`);
  });
});

describe("every error says the server is unofficial", () => {
  test.each([
    ["get_measure", { measures: ["zzz"], places: ["state"] }],
    ["get_source", { sourceId: "zzz" }],
    ["search_clinical_trials", { city: "zzz" }],
    ["find_help", { need: "housing", place: "zzz" }],
  ])("%s", async (name, args) => {
    const o = await call(name, args);
    expect(o.isError).toBe(true);
    expect(o.text.endsWith(UNOFFICIAL)).toBe(true);
    expect(o.text).toContain("Data: site build ");
  });
  test("errorOutput", () => expect(errorOutput(ds, {}, "Nope.").text.endsWith(UNOFFICIAL)).toBe(true));
});

test("compare_counties writes 1,000 the same way everywhere", async () => {
  const o = await call("compare_counties", { measure: "own", limit: 72 });
  expect(o.text).not.toContain("fewer than 1000");
  expect(o.envelope.rankings!.some((r) => r.excludedReason === "fewer than 1,000 Black residents")).toBe(true);
});

describe("a gap headline never hides a row that is behind (MOO-1019)", () => {
  test("Ozaukee homeownership: ahead of one figure, behind others, so the headline names a behind row", async () => {
    const { text } = await call("calculate_gap", { measure: "own", place: "Ozaukee" });
    const headline = text.split("\n")[0]!;
    expect(headline).not.toContain("on the better side");
    expect(headline).toContain('the comparison figure "');
    expect(headline).not.toContain("the target");
  });

  test("every measure and place: no 'better side' headline while a row is behind", async () => {
    let mixed = 0;
    for (const m of allMeasures(ds).filter((x) => x.kind === "place")) {
      for (const place of ds.bwdp.places) {
        const out = await call("calculate_gap", { measure: m.id, place: place.id });
        if (out.isError) continue;
        const targets = (out.envelope as { targets?: { alreadyThere: boolean; estimateDisplay: string }[] }).targets ?? [];
        const behind = targets.some((t) => !t.alreadyThere && !t.estimateDisplay.startsWith("Ahead"));
        const ahead = targets.some((t) => t.estimateDisplay.startsWith("Ahead"));
        if (!(behind && ahead)) continue;
        mixed++;
        expect(out.text.split("\n")[0], `${m.id} ${place.name}`).not.toContain("on the better side");
      }
    }
    expect(mixed).toBeGreaterThan(0);
  });
});

describe("no 'ok' where the site gave no flag (MOO-1019)", () => {
  test("a published row: only the current Black figure has a reliability the site stored", async () => {
    const out = await call("get_measure", { measures: [READING], places: ["Brown"] });
    const rows = out.text.split("\n").filter((l) => l.startsWith("|Brown County|"));
    expect(rows.find((l) => l.includes("|Black residents|"))).toContain("|use with caution|");
    for (const row of rows.filter((l) => !l.includes("|Black residents|"))) {
      expect(row).toContain("|no flag given by the site|");
      expect(row).not.toContain("|ok|");
    }
    const values = (out.envelope as { values: { group: string; reliability: string }[] }).values;
    expect(values.filter((v) => v.group !== "black").every((v) => v.reliability === "unflagged")).toBe(true);
  });

  test("Census measures keep the flag the site stores for each group", async () => {
    const out = await call("get_measure", { measures: ["own"], places: ["state"] });
    expect(out.text).not.toContain("no flag given by the site");
  });
});
