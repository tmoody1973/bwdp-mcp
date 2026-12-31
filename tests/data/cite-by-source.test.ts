import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { auditSources } from "../../scripts/audit-sources.js";
import { reduceCiteOnly } from "../../scripts/lib/cite-only.js";
import { Bwdp } from "../../src/data/schema.js";
import type { SiteData } from "../../src/data/site-schema.js";
import { SourcesFile } from "../../src/data/source-schema.js";

const read = (relative: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../${relative}`, import.meta.url), "utf8"));

const fixture = read("tests/fixtures/site-D.json") as SiteData;
const sources = SourcesFile.parse(read("data/sources.json"));
const bwdp = Bwdp.parse(read("data/bwdp.json"));

const pew = fixture.tables.faith[0]!;
const pewRow = { ...pew, t: "Probe", v: 44 };
const pewBlock = {
  title: "Probe block",
  heads: ["h"],
  rows: [["x", "1"]],
  note: "",
  sources: [{ t: "Some study", u: "https://www.pewresearch.org/x" }],
};
const withProbes = (d: SiteData): SiteData => ({
  ...d,
  tables: { ...d.tables, deaths: [...d.tables.deaths, pewRow] },
  lists: { ...d.lists, sections: { ...d.lists.sections, lgbtq: [pewBlock] } },
});

test("a Pew row in another table loses its figure, a Pew block in another list loses its rows", () => {
  const out = reduceCiteOnly(withProbes(fixture));
  expect(out.tables.deaths.at(-1)).toEqual({ t: "Probe", y: pew.y, s: pew.s, u: pew.u });
  expect(out.tables.deaths.slice(0, -1)).toEqual(fixture.tables.deaths);
  expect(out.lists.sections.lgbtq).toEqual([{ ...pewBlock, rows: [] }]);
});

describe("the audit reports figures that cite a restricted source", () => {
  const audit = (patch: Partial<Bwdp>) => auditSources(sources, { ...bwdp, ...patch });
  const probed = withProbes(fixture);

  test("table row outside the cite-only sections", () => {
    expect(audit({ tables: { ...bwdp.tables, deaths: probed.tables.deaths } })).toEqual([
      `table "deaths" row ${probed.tables.deaths.length} ("Probe") keeps a figure from a cite-only source (field "v")`,
    ]);
  });

  test("list block outside the cite-only sections", () => {
    const sections = { ...bwdp.lists.sections, lgbtq: [pewBlock] };
    expect(audit({ lists: { ...bwdp.lists, sections } })).toEqual([
      `list "lgbtq" block "Probe block" keeps rows from a cite-only source; it must have none`,
    ]);
  });

  test.each([
    ["Pew, by name", { src: pew.s, u: "https://example.org" }, "pew-religious-landscape"],
    ["Pew, by link", { src: "A study", u: pew.u }, "pew-religious-landscape"],
    ["church census", { src: "2020 U.S. Religion Census", u: "https://example.org" }, "us-religion-census-2020"],
  ])("published row: %s", (_name, cite, id) => {
    const row = { ...bwdp.published[0]!, ...cite };
    const problems = audit({ published: [...bwdp.published, row] });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`cites "${id}"`);
  });

  test("diaspora and college records", () => {
    const diaspora = [{ ...bwdp.diaspora[0]!, u: pew.u }];
    const colleges = [{ ...bwdp.colleges[0]!, src: "Williams Institute, UCLA" }];
    expect(audit({ diaspora, colleges })).toEqual([
      expect.stringContaining('diaspora row 1 cites "pew-religious-landscape"'),
      expect.stringContaining('college row 1 cites "williams-institute"'),
    ]);
  });

  test("a table row with no figure and no restricted source", () => {
    const [head, ...rest] = bwdp.tables.deaths;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { v, ...bare } = head!;
    expect(audit({ tables: { ...bwdp.tables, deaths: [bare, ...rest] } })).toEqual([
      `table "deaths" row 1 ("${head!.t}") has no figure`,
    ]);
  });

  test.each(["published", "measures", "places"] as const)("%s empty or missing", (key) => {
    const message = `bwdp.json has no ${key}; there is nothing to audit`;
    expect(audit({ [key]: [] })).toContain(message);
    expect(audit({ [key]: undefined })).toContain(message);
  });
});
