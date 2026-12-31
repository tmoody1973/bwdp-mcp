import { describe, expect, test } from "vitest";
import { CONFIRM, findPrograms } from "../../src/core/programs.js";
import type { Dataset } from "../../src/data/load.js";
import { findBusinessSupport } from "../../src/server/tools/find-business-support.js";
import { findHelp } from "../../src/server/tools/find-help.js";
import { ds } from "../helpers/ds.js";

const STATEWIDE = "These programs are listed statewide. The site does not list programs by county.";
const CRISIS = "If you or someone you know is struggling, call or text 988, any time.";

/** The real data set with other listings in place of the site's. */
const withResources = (resources: Dataset["bwdp"]["resources"]): Dataset =>
  ({ ...ds, bwdp: { ...ds.bwdp, resources } });

test("7 business programs, WWBIC first", () => {
  const o = findBusinessSupport.run(ds, {});
  expect(o.envelope.programs).toHaveLength(7); expect(o.envelope.programs![0]!.name).toBe("WWBIC");
  expect(o.envelope.view).toBe("find-help");
  expect(o.text).toContain(CONFIRM);
});

test("loans filter", () => {
  const o = findBusinessSupport.run(ds, { need: "loans" });
  expect(o.envelope.programs!.every((p) => p.need === "Loans and money")).toBe(true);
  expect(o.envelope.programs![0]).toMatchObject({ link: "https://www.wwbic.com", checked: "2026-12-30" });
  expect(o.envelope.programs![0]!.whatItDoes).toBe("[source-data] Small business loans, including for startups, plus coaching.");
  expect(o.text).toContain("Link: https://www.wwbic.com (link checked 2026-12-30)");
  expect(o.text).toContain("from the Black Wisconsin Data Project site's programs list, copied from the site on");
});

test("business figures table includes 2020 with 28.5% denied", () => {
  const t = findBusinessSupport.run(ds, {}).envelope.tables!.find((x) => x.title.startsWith("Home loans"))!;
  expect(t.rows.find((r) => r[0] === "2020")).toEqual(["2020", "6,123", "4,147", "$659 million", "28.5%"]);
});

test("industry and conditions tables follow the site", () => {
  const o = findBusinessSupport.run(ds, {});
  const [, industry, conditions] = o.envelope.tables!;
  expect(industry!.rows).toHaveLength(17);
  expect(industry!.rows[0]).toEqual(["Transportation and warehousing", "7,300", "-"]);
  expect(conditions!.rows).toHaveLength(2);
  expect(conditions!.rows[0]).toEqual(["Adults 25+ with a bachelor's degree or higher", "45.1%", "30.0% *", "16.2%"]);
  expect(conditions!.rows[1]).toEqual(["Below the poverty line", "21.4% *", "-", "26.2%"]);
  expect(o.envelope.caveats).toContain("* means use with caution.");
  expect(o.text).toContain("Source: Census Bureau, business owner statistics, https://www.census.gov/programs-surveys/abs.html (copied from the site on");
});

test("find_help by need", () => {
  const o = findHelp.run(ds, { need: "health insurance" });
  expect(o.envelope.programs!.length).toBeGreaterThan(0);
  expect(o.envelope.programs!.every((p) => /health insurance/i.test(p.need))).toBe(true);
  expect(o.envelope.headline).toBe('1 program(s) for "health insurance".');
});

test("find_help with no match lists the needs", () => {
  const o = findHelp.run(ds, { need: "yacht repair" });
  expect(o.isError).toBeUndefined(); expect(o.envelope.programs).toEqual([]);
  expect(o.envelope.headline).toBe('No listed program matches "yacht repair".');
  const listed = o.text.match(/Needs listed: (.*)\./)![1]!.split(", ");
  expect(listed).toHaveLength(14);
  expect(listed).toContain("Health insurance"); expect(listed).not.toContain("Loans and money");
  expect(o.text).toContain("list_catalog");
});

test("find_help with a county says programs are statewide", () => {
  expect(findHelp.run(ds, { need: "finding work", place: "Milwaukee" }).envelope.caveats).toContain(STATEWIDE);
});

test("an unknown place is an error, in both tools", () => {
  for (const tool of [findHelp, findBusinessSupport]) {
    expect(tool.run(ds, { place: "Atlantis" }).isError).toBe(true);
  }
});

describe("which listings", () => {
  test("data and business listings are left out unless the area names them", () => {
    const all = findHelp.run(ds, {}).envelope.programs!;
    expect(all.some((p) => p.area === "data" || p.area === "biz")).toBe(false);
    expect(findHelp.run(ds, { area: "DATA" }).envelope.programs!.every((p) => p.area === "data")).toBe(true);
    expect(findHelp.run(ds, { area: "biz" }).envelope.programs).toHaveLength(7);
    expect(findPrograms(ds, {})).toHaveLength(ds.bwdp.resources.length);
  });

  test("a safety request carries the 988 line, others do not", () => {
    expect(findHelp.run(ds, { area: "safety" }).text).toContain(CRISIS);
    expect(findHelp.run(ds, { need: "Safety" }).text).toContain(CRISIS);
    expect(findHelp.run(ds, {}).text).not.toContain("988,");
  });

  test("unknown arguments are refused", () => {
    expect(() => findHelp.inputSchema.parse({ county: "Dane" })).toThrow();
    expect(() => findBusinessSupport.inputSchema.parse({ need: "grants" })).toThrow();
  });
});

describe("a listing with gaps", () => {
  const bare = {
    area: "biz", need: "Advice", name: "Bare", link: "javascript:alert(1)", "what it does": "",
    "who can use it": "", cost: "", checked: "2026-12-30", row: 1,
  };

  test("prints nothing for an empty field or a link that is not http", () => {
    const o = findBusinessSupport.run(withResources([bare]), {});
    expect(o.text).toContain("**Bare**\n\n");
    for (const absent of ["Who can use it", "Cost:", "Link:", "javascript:", "N/A"]) expect(o.text).not.toContain(absent);
    expect(o.envelope.programs![0]).toMatchObject({ link: "", whatItDoes: "", whoCanUse: "", cost: "" });
  });

  test("a business need with no listing is a plain answer that keeps the figures", () => {
    const o = findBusinessSupport.run(withResources([bare]), { need: "loans" });
    expect(o.isError).toBeUndefined();
    expect(o.envelope.headline).toBe('No listed program matches "loans".');
    expect(o.text).toContain("Needs listed: Advice.");
    expect(o.envelope.tables).toHaveLength(3);
  });
});
