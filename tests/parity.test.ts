/**
 * The committed data files say what the site copy says. Two guards:
 * 1. field by field against the fixture, without going through the generator;
 * 2. regenerating from the fixture gives the committed bytes, which covers every derived field.
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { runExtract } from "../scripts/extract-site-data.js";
import type { BuildFile } from "../src/data/schema.js";
import type { SiteData } from "../src/data/site-schema.js";
import type { SourcesFile } from "../src/data/source-schema.js";
import { pageWith } from "./helpers/page.js";

const read = (relative: string) => readFileSync(new URL(`../${relative}`, import.meta.url), "utf8");
const fixture = JSON.parse(read("tests/fixtures/site-D.json")) as SiteData;
const bwdpText = read("data/bwdp.json");
const bwdp = JSON.parse(bwdpText) as Record<string, unknown>;
const sourcesText = read("data/sources.json");
const sourcesFile = JSON.parse(sourcesText) as SourcesFile;
const buildText = read("data/build.json");
const build = JSON.parse(buildText) as BuildFile;

/**
 * The JSON path of every value in `expected` that `actual` lacks or changes. Objects in `actual`
 * may carry extra keys (the generator adds some); arrays must have the same length.
 */
function mismatches(expected: unknown, actual: unknown, path: string): string[] {
  if (expected === null || typeof expected !== "object") {
    return Object.is(expected, actual)
      ? []
      : [`${path}: expected ${JSON.stringify(expected)}, found ${JSON.stringify(actual)}`];
  }
  if (actual === null || typeof actual !== "object" || Array.isArray(expected) !== Array.isArray(actual)) {
    return [`${path}: expected ${Array.isArray(expected) ? "an array" : "an object"}`];
  }
  if (Array.isArray(expected) && expected.length !== (actual as unknown[]).length) {
    return [`${path}: expected ${expected.length} items, found ${(actual as unknown[]).length}`];
  }
  const found = actual as Record<string, unknown>;
  return Object.entries(expected).flatMap(([key, value]) =>
    mismatches(value, found[key], Array.isArray(expected) ? `${path}[${key}]` : `${path}.${key}`),
  );
}

const { sources: siteSources, library: siteLibrary, ...siteFigures } = fixture;

/** What the site says about each source, under the names sources.json uses. */
const siteTracked = siteSources.map((s) => ({
  name: s.source,
  whatItGives: s["what it gives"],
  pageUrl: s.link,
  dataUrl: s["data link"] || null,
  newestData: s["newest data"],
  siteLastUpdated: s["last updated"],
}));

describe("parity with the site copy", () => {
  test("every figure in the site copy is in bwdp.json unchanged", () => {
    expect(mismatches(siteFigures, bwdp, "$")).toEqual([]);
  });

  test("every tracked source keeps the site's name, links and dates", () => {
    expect(mismatches(siteTracked, sourcesFile.tracked, "$.tracked")).toEqual([]);
  });

  test("every library entry is unchanged", () => {
    expect(mismatches(siteLibrary, sourcesFile.library, "$.library")).toEqual([]);
  });

  test("build.json checksum matches bwdp.json on disk", () => {
    expect(createHash("sha256").update(bwdpText).digest("hex")).toBe(build.checksum);
  });

  test("regenerating from the fixture gives the committed data files", () => {
    const outDir = mkdtempSync(join(tmpdir(), "bwdp-parity-"));
    runExtract({
      html: pageWith(fixture),
      outDir,
      fixturePath: join(outDir, "site-D.json"),
      copiedAt: build.copiedAt,
    });
    const regenerated = (name: string) => readFileSync(join(outDir, name), "utf8");
    expect(regenerated("bwdp.json")).toBe(bwdpText);
    expect(regenerated("sources.json")).toBe(sourcesText);
    expect(regenerated("build.json")).toBe(buildText);
  });

  test("the comparison reports a changed figure, a dropped row and a changed type", () => {
    const site = { places: [{ v: 0.2727 }], rows: [1, 2], n: 5 };
    const edited = { places: [{ v: 0.2728, added: true }], rows: [1], n: "5" };
    expect(mismatches(site, edited, "$")).toEqual([
      "$.places[0].v: expected 0.2727, found 0.2728",
      "$.rows: expected 2 items, found 1",
      '$.n: expected 5, found "5"',
    ]);
  });
});
