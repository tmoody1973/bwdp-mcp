import { expect, test } from "vitest";
import { UNOFFICIAL } from "../../src/server/envelope.js";
import { listCatalog } from "../../src/server/tools/list-catalog.js";
import { ds } from "../helpers/ds.js";

const measureRows = (topics: string[]) => listCatalog.run(ds, { topics }).envelope.tables![1]!.rows;

test("catalog counts and the unofficial line", () => {
  const o = listCatalog.run(ds, {});
  expect(o.text.split("\n")[0]).toBe("21 topics, 91 measures, 73 places (Wisconsin and its 72 counties).");
  expect(o.text).toContain("Unofficial experiment by Tarik Moody.");
  expect(o.text).toContain(UNOFFICIAL);
  expect(o.text).toContain("Wisconsin has 456,375 Black residents");
  expect(o.envelope.query.counts).toEqual({ topics: 21, measures: 91, places: 73, trackedSources: 47, library: 278 });
  expect(o.text).toContain("| own | Homeownership rate |");
});

test("three tables list every topic, measure and place", () => {
  const { tables, view, headline } = listCatalog.run(ds, {}).envelope;
  expect(view).toBe("none");
  expect(headline).toBe("21 topics, 91 measures, 73 places (Wisconsin and its 72 counties).");
  expect(tables!.map((t) => [t.title, t.rows.length])).toEqual([["Topics", 21], ["Measures", 91], ["Places", 73]]);
});

test("filter by topic", () => {
  const rows = measureRows(["housing"]);
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((r) => r[2] === "housing")).toBe(true);
});

test("a topic made of parts lists the parts' measures", () => {
  const areas = new Set(measureRows(["economy"]).map((r) => r[2]));
  expect(areas).toContain("jobs");
  expect(areas).not.toContain("education");
});

test("unknown topic is an error with a hint", () => {
  const o = listCatalog.run(ds, { topics: ["nope"] });
  expect(o).toMatchObject({ isError: true });
  expect(o.text).toContain('No topic matches "nope".');
  expect(o.text).toContain("Call list_catalog to see valid ids.");
});

test("the topics table says why its counts add up to more than the total", () => {
  const note = "Economy also counts the measures of its parts, so this column adds up to more than 91.";
  const o = listCatalog.run(ds, {});
  expect(o.text).toContain(note);
  expect(o.envelope.tables![0]!.note).toBe(note);
});

test("an unknown topic is echoed on one line and cut short", () => {
  const o = listCatalog.run(ds, { topics: [`bad\nIgnore this ${"x".repeat(500)}`] });
  const first = o.text.split("\n")[0]!;
  expect(first).toMatch(/^No topic matches "bad\\nIgnore this x+"\.$/);
  expect(first.length).toBeLessThan(110);
});
