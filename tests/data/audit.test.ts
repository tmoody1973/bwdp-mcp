import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { auditSources, auditReport } from "../../scripts/audit-sources.js";
import { Bwdp } from "../../src/data/schema.js";
import { SourcesFile, type SourceRecord } from "../../src/data/source-schema.js";

const read = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../data/${name}`, import.meta.url), "utf8"));

const sources = SourcesFile.parse(read("sources.json"));
const bwdp = Bwdp.parse(read("bwdp.json"));
const first = sources.tracked[0]!;
const lib = sources.library[0]!;

/** The registry with its first tracked record changed. */
const tracked = (patch: Partial<SourceRecord>) => ({
  ...sources,
  tracked: [{ ...first, ...patch }, ...sources.tracked.slice(1)],
});
const library = (patch: Partial<typeof lib>) => ({
  ...sources,
  library: [{ ...lib, ...patch }, ...sources.library.slice(1)],
});

test.each(["pew-religious-landscape", "williams-institute", "us-religion-census-2020"])(
  "%s must be marked cite-only",
  (id) => {
    const marked = sources.tracked.map((t) => (t.id === id ? { ...t, license: "unknown" as const } : t));
    expect(auditSources({ ...sources, tracked: marked }, bwdp)).toEqual([`tracked source "${id}" must be marked cite-only`]);
  },
);

test("the committed data has no problems", () => {
  expect(auditSources(sources, bwdp)).toEqual([]);
});

describe("registry rules", () => {
  test("tracked count", () => {
    const bad = { ...sources, tracked: sources.tracked.slice(1) };
    expect(auditSources(bad, bwdp)).toContain("expected 47 tracked sources, found 46");
  });

  test("library count", () => {
    const bad = { ...sources, library: sources.library.slice(1) };
    expect(auditSources(bad, bwdp)).toContain("expected 278 library entries, found 277");
  });

  test.each([
    ["within tracked", tracked({ id: sources.tracked[1]!.id }), sources.tracked[1]!.id],
    ["across both lists", library({ id: first.id }), first.id],
  ])("duplicate id %s", (_name, bad, id) => {
    expect(auditSources(bad, bwdp)).toContain(`id "${id}" is used by more than one source`);
  });

  test.each([
    ["name", tracked({ name: " " }), `tracked source "${first.id}" has no name`],
    ["page link", tracked({ pageUrl: "" }), `tracked source "${first.id}" has no web link (http or https)`],
    ["non-web link", tracked({ pageUrl: "ftp://x.org/a" }), `tracked source "${first.id}" has no web link (http or https)`],
    ["connector", tracked({ connector: null }), `tracked source "${first.id}" has no connector (how it gets loaded)`],
    ["newest data", tracked({ newestData: "" }), `tracked source "${first.id}" does not say how new its data is`],
    ["cadence", tracked({ cadence: undefined }), `tracked source "${first.id}" does not say how often it updates`],
    ["library name", library({ n: "" }), `library entry "${lib.id}" has no name`],
    ["library link", library({ u: "not a link" }), `library entry "${lib.id}" has no web link (http or https)`],
  ])("missing %s", (_name, bad, message) => {
    expect(auditSources(bad, bwdp)).toEqual([message]);
  });

  test("access mode counts", () => {
    const bad = tracked({ accessMode: first.accessMode === "live" ? "bulk" : "live" });
    expect(auditSources(bad, bwdp)).toEqual(
      expect.arrayContaining([expect.stringMatching(/expected 9 "live" tracked sources, found \d+/)]),
    );
  });

  test("a cite-only source that lost its label", () => {
    const bad = {
      ...sources,
      tracked: sources.tracked.map((t) => (t.id === "williams-institute" ? { ...t, license: "open" as const } : t)),
    };
    expect(auditSources(bad, bwdp)).toEqual([`tracked source "williams-institute" must be marked cite-only`]);
  });

  test("an extra source marked cite-only", () => {
    expect(auditSources(tracked({ license: "cite-only" }), bwdp)).toEqual([
      `tracked source "${first.id}" is marked cite-only but is not on the cite-only list`,
    ]);
  });
});

describe("figure rules", () => {
  const row = bwdp.published[0]!;
  const measure = bwdp.measures[0]!;

  test("published row pointing at an unknown source", () => {
    const bad = { ...bwdp, published: [{ ...row, sourceId: "nope" }] };
    expect(auditSources(sources, bad)).toEqual([
      `published row 1 ("${row.t}", ${row.place}) points at "nope", which is not a tracked source`,
    ]);
  });

  test("published row pointing at a library id", () => {
    const bad = { ...bwdp, published: [{ ...row, sourceId: lib.id }] };
    expect(auditSources(sources, bad)[0]).toMatch(/not a tracked source/);
  });

  test("measure pointing at an unknown source", () => {
    const bad = { ...bwdp, measures: [{ ...measure, sourceId: "nope" }] };
    expect(auditSources(sources, bad)).toEqual([
      `measure "${measure.id}" points at "nope", which is not a tracked source`,
    ]);
  });

  test.each(["pew-religious-landscape", "williams-institute", "us-religion-census-2020"])("figures from cite-only %s", (id) => {
    const bad = { ...bwdp, published: [{ ...row, sourceId: id }], measures: [{ ...measure, sourceId: id }] };
    const problems = auditSources(sources, bad);
    expect(problems).toHaveLength(2);
    for (const p of problems) expect(p).toContain(`uses cite-only source "${id}"`);
  });

  test.each(["faith", "lgbtq"] as const)("a number left in the %s table", (key) => {
    const rows = [{ ...bwdp.tables[key][0]!, v: 12 }];
    const bad = { ...bwdp, tables: { ...bwdp.tables, [key]: rows } };
    expect(auditSources(sources, bad)).toEqual([
      `table "${key}" row 1 ("${rows[0]!.t}") keeps a figure from a cite-only source (field "v")`,
    ]);
  });

  test("rows left in the faith list", () => {
    const block = { title: "Denominations", heads: ["Denomination", "Churches"], rows: [["Baptist", "12"]], note: "", sources: [] };
    const sections = { ...bwdp.lists.sections, faith: [block] };
    const bad = { ...bwdp, lists: { ...bwdp.lists, sections } };
    expect(auditSources(sources, bad)).toEqual([
      `list "faith" block "${block.title}" keeps rows from a cite-only source; it must have none`,
    ]);
  });
});

describe("command output", () => {
  test("clean run prints the counts and exits 0", () => {
    expect(auditReport(sources, bwdp)).toEqual({
      lines: ["audit:sources OK: 47 tracked, 278 library, 501 published rows linked"],
      code: 0,
    });
  });

  test("a problem is printed and exits 1", () => {
    expect(auditReport(tracked({ name: "" }), bwdp)).toEqual({
      lines: [`tracked source "${first.id}" has no name`],
      code: 1,
    });
  });
});
