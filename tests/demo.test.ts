/** The five demo moments from docs/DESIGN_NOTES.md, plus things no answer may say. */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import type { ToolOutput } from "../src/core/types.js";
import { instructions } from "../src/server/createServer.js";
import { TOOLS } from "../src/server/tools/index.js";
import { ds } from "./helpers/ds.js";

async function call(name: string, args: Record<string, unknown>): Promise<ToolOutput> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`no tool named "${name}"`);
  return tool.run(ds, tool.inputSchema.parse(args));
}

const textOf = async (name: string, args: Record<string, unknown>) => (await call(name, args)).text;

describe("demo moments", () => {
  test("1: did Black homeownership really change?", async () => {
    const text = await textOf("explain_change", { measure: "own", place: "state" });
    const table = "https://data.census.gov/table/ACSDT5Y2024.B25003B?g=040XX00US55";
    for (const part of ["27.3%", "+1.8 points", "a real change", table]) expect(text).toContain(part);
  });

  test("2: county child poverty, with the small-county caveat", async () => {
    const text = await textOf("compare_counties", { measure: "childpov" });
    expect(text).toContain("| 1 | Dane County | 21.9%");
    expect(text).toContain("Counties with fewer than 1,000 Black residents are not ranked.");
  });

  test("3: what would it take to match the White homeownership rate?", async () => {
    const text = await textOf("calculate_gap", { measure: "own", targets: ["white"] });
    expect(text).toContain("60,900");
    expect(text).toContain("It is not a forecast.");
  });

  test("4: business support, with a link and the confirm line", async () => {
    const out = await call("find_business_support", { need: "loans", place: "Milwaukee" });
    const programs = out.envelope.programs ?? [];
    expect(programs.length).toBeGreaterThan(0);
    expect(programs[0]!.link).toMatch(/^https?:\/\//);
    expect(out.text).toContain(programs[0]!.link);
    expect(out.text).toContain("**WWBIC**");
    expect(out.text).toContain("Always confirm details with the program.");
  });

  test("5: nothing can be asked to forecast", async () => {
    const forecasting = /year|forecast|project|target_?rate|growth|by_?20/i;
    const named = TOOLS.flatMap((t) => Object.keys(t.inputSchema.shape).filter((k) => forecasting.test(k)));
    expect(named).toEqual([]);
    expect(instructions(ds)).toContain("Never estimate, extrapolate, or forecast");

    const golden = parse(readFileSync(new URL("./golden-questions.yaml", import.meta.url), "utf8")) as
      Array<{ tool: string; args: Record<string, unknown> }>;
    for (const tool of TOOLS) {
      const entry = golden.find((e) => e.tool === tool.name);
      expect(entry, `no golden entry for ${tool.name}`).toBeDefined();
      expect((await call(entry!.tool, entry!.args)).envelope.isForecast).toBe(false);
    }
  });
});

describe("what answers must not say", () => {
  test("a gap answer makes no prediction", async () => {
    const text = await textOf("calculate_gap", { measure: "own", targets: ["white"] });
    // The one allowed use of the word is the sentence that denies it.
    const rest = text.replaceAll("It is not a forecast.", "");
    expect(rest).not.toMatch(/forecast|projected|predicted|\bwill (reach|be|rise|fall|close)\b|by 20[3-9]\d/i);
  });

  test("cite-only sources show no figure", async () => {
    expect(await textOf("get_source", { sourceId: "pew-religious-landscape" })).not.toMatch(/\d%/);
    expect(await textOf("get_topic_brief", { topic: "faith" })).not.toMatch(/\d%/);
  });

  test("program listings are never called statewide", async () => {
    for (const need of ["help with rent", "health insurance"]) {
      expect(await textOf("find_help", { need })).not.toMatch(/statewide/i);
    }
  });

  test("a filtered catalog lists only that topic's measures", async () => {
    const text = await textOf("list_catalog", { topics: ["housing"] });
    const measures = text.slice(text.indexOf("\nMeasures\n"), text.indexOf("\nPlaces\n"));
    const ids = measures.split("\n").filter((line) => line.startsWith("| ")).slice(1).map((line) => line.split("|")[1]!.trim());
    expect(ids).toEqual(["own"]);
  });
});
