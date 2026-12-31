import { describe, expect, test } from "vitest";
import { CONFIRM, findPrograms, isStale, programText } from "../../src/core/programs.js";
import type { Dataset } from "../../src/data/load.js";
import { findBusinessSupport } from "../../src/server/tools/find-business-support.js";
import { PROGRAM_WORDS } from "../../src/core/program-words.js";
import { listingAnswer } from "../../src/server/listing.js";
import { findHelp } from "../../src/server/tools/find-help.js";
import { ds } from "../helpers/ds.js";

const SCOPE = "The site does not sort programs by county. Some serve only certain areas; read each description.";
const BUSINESS = "For business loans, contracts and advice, use find_business_support.";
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

test("loans also names listings filed elsewhere that mention lenders, apart from the match", () => {
  const o = findBusinessSupport.run(ds, { need: "loans" });
  expect(o.envelope.headline).toBe("1 program(s) for loans.");
  expect(o.envelope.programs!.map((p) => p.name)).toEqual(
    ["WWBIC", "WEDC list of chambers and lenders", "Milwaukee County business resources"]);
  const note = "The site files these under another heading; their name or description mentions loans or lenders.";
  expect(o.text).toContain(note);
  expect(o.text.indexOf("**WWBIC**")).toBeLessThan(o.text.indexOf(note));
  expect(o.text.indexOf(note)).toBeLessThan(o.text.indexOf("**Milwaukee County business resources**"));
  expect(o.envelope.caveats.join(" ")).toContain("chosen by this project's word list, not by the site");
  // Other needs are untouched.
  expect(findBusinessSupport.run(ds, { need: "contracts" }).envelope.programs).toHaveLength(2);
  expect(findBusinessSupport.run(ds, {}).text).not.toContain(note);
});

test("loans filter", () => {
  const o = findBusinessSupport.run(ds, { need: "loans" });
  expect(o.envelope.programs!.filter((p) => p.need === "Loans and money").map((p) => p.name)).toEqual(["WWBIC"]);
  expect(o.envelope.programs![0]).toMatchObject({ link: "https://www.wwbic.com", checked: "2026-12-30" });
  expect(o.envelope.programs![0]!.whatItDoes).toBe("[source-data] Small business loans, including for startups, plus coaching.");
  expect(o.text).toContain("Link: https://www.wwbic.com\nLast checked by the site on Dec 30, 2026");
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
  // The literal match first; the word list adds the BadgerCare listing after it.
  expect(o.envelope.programs!.map((p) => p.need)).toEqual(["Health insurance", "BadgerCare Plus"]);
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

test("find_help with a county says the list is not sorted or filtered by county", () => {
  expect(findHelp.run(ds, { need: "finding work", place: "Milwaukee" }).envelope.caveats)
    .toEqual(expect.arrayContaining([SCOPE, "This list is not filtered to Milwaukee County."]));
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
    expect(o.text).toContain("**Bare**\nLast checked by the site on");
    for (const absent of ["Who can use it", "Cost:", "Link:", "javascript:", "N/A", "[source-data] \n"]) expect(o.text).not.toContain(absent);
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

describe("the crisis line", () => {
  test.each(["suicide", "crisis", "I want to die", "overdose", "domestic violence", "health insurance"])(
    "is directly under the headline for %s", (need) => {
      const o = findHelp.run(ds, { need });
      expect(o.text.split("\n").filter(Boolean)[1]).toBe(CRISIS);
      expect(o.text.split(CRISIS)).toHaveLength(2);
      expect(o.envelope.caveats).toContain(CRISIS);
    });

  test("is on the unfiltered list and on an unknown place", () => {
    for (const o of [findHelp.run(ds, {}), findHelp.run(ds, { place: "Atlantis" })]) {
      expect(o.text.split("\n").filter(Boolean)[1]).toBe(CRISIS);
      expect(o.envelope.caveats).toContain(CRISIS);
    }
  });
});

const names = (need: string): string[] => findHelp.run(ds, { need }).envelope.programs!.map((p) => p.name);

describe("ordinary words", () => {
  test.each([
    ["housing", "HUD-approved housing counselors"],
    ["job", "Job Center of Wisconsin"],
    ["jobs", "Job Center of Wisconsin"],
    ["GED", "Wisconsin GED and HSED program"],
    ["prison", "Department of Corrections reentry programs"],
    ["driver license", "Legal Action of Wisconsin"],
    ["Driver\u2019s License", "Legal Action of Wisconsin"],
    ["health insurance", "Covering Wisconsin"],
    ["badgercare", "ACCESS Wisconsin"],
  ])("%s finds %s", (need, name) => {
    expect(names(need)).toContain(name);
  });

  test("a word matches only where a word starts", () => {
    expect(names("rent")).not.toContain("Wisconsin Shares");
    expect(names("arents")).toEqual([]);
  });

  test("natural phrases find what their topic word finds", () => {
    expect(names("I need a job")).toEqual(names("job"));
    expect(names("Where can I get some help with housing, please?")).toEqual(names("housing"));
    expect(names("help with rent")).toEqual(names("rent"));
  });

  test("a short word matches only itself or its plural", () => {
    const records = ds.bwdp.resources.filter((r) => names("car").includes(r.name));
    expect(records.every((r) => /\bcars?\b/i.test(JSON.stringify(r)))).toBe(true);
    expect(names("job")).toEqual(expect.arrayContaining(names("jobs")));
    expect(names("hous")).toEqual(names("housing"));
  });

  test.each(["a", "I", "to", "the", "I need help with the", "   !  "])(
    "%j leaves no word to search, so nothing matches", (need) => {
      const o = findHelp.run(ds, { need: need.trim() || "!" });
      expect(o.envelope.programs).toEqual([]);
      expect(o.text).toContain("No words were left to search");
    });

  test.each([
    ["housing", 2], ["job", 2], ["jobs", 1], ["GED", 1], ["prison", 1], ["driver license", 1],
    ["childcare", 2], ["child care", 2],
  ])("%s still finds %i", (need, count) => {
    expect(names(need)).toHaveLength(count);
  });

  test("childcare and child care find the same programs", () => {
    expect(names("childcare")).toEqual(names("child care"));
    expect(names("childcare")).toEqual(expect.arrayContaining(["ACCESS Wisconsin", "Wisconsin Shares"]));
  });

  test("every word must match, and punctuation alone matches nothing", () => {
    expect(names("housing yacht")).toEqual([]);
    expect(names("!!!")).toEqual([]);
  });

  test("results keep the site order", () => {
    const key = (p: { need: string; name: string }): string => `${p.need}|${p.name}`; // names repeat
    const all = findPrograms(ds, {}).map(key);
    const at = findPrograms(ds, { need: "wisconsin" }).map((p) => all.indexOf(key(p)));
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  test("the answer quotes the words actually searched, on a match and on a miss", () => {
    const line = 'Searched each program\'s need, topic, name, description and "who can use it" line for: ';
    expect(findHelp.run(ds, { need: "I need a job" }).text).toContain(`${line}job.`);
    expect(findHelp.run(ds, { need: "help with rent" }).text).toContain(`${line}rent.`);
  });

  test("the business line sits beside the needs list, before the data line", () => {
    const { text } = findHelp.run(ds, { need: "loans" });
    expect(text).toMatch(new RegExp(`Needs listed: .*\\.\n${BUSINESS}`));
    expect(text.indexOf(BUSINESS)).toBeLessThan(text.indexOf("\nData: "));
    expect(text.split(BUSINESS)).toHaveLength(2);
    expect(findHelp.run(ds, { need: "housing" }).text).not.toContain(BUSINESS);
  });

  test("the business filter stays on the site's category", () => {
    expect(findBusinessSupport.run(ds, { need: "advice" }).envelope.programs!.every((p) => p.need === "Advice")).toBe(true);
    expect(findBusinessSupport.run(ds, { need: "contracts" }).envelope.programs).toHaveLength(2);
  });
});

describe("the scope caveat", () => {
  test("is on every answer that lists a program, and the county line only with a place", () => {
    for (const o of [findHelp.run(ds, {}), findHelp.run(ds, { need: "housing" }), findBusinessSupport.run(ds, {})]) {
      expect(o.envelope.caveats).toContain(SCOPE);
      expect(o.text).toContain(SCOPE);
      expect(o.text).not.toContain("This list is not filtered to");
    }
    expect(findHelp.run(ds, { need: "yacht repair" }).envelope.caveats).not.toContain(SCOPE);
  });
});

describe("business figures say they are statewide", () => {
  const notes = (place?: string): string[] =>
    findBusinessSupport.run(ds, place ? { place } : {}).envelope.tables!.map((t) => t.note!);

  test.each([
    [undefined, "Statewide figures. "], ["Wisconsin", "Statewide figures. "],
    ["Vilas County", "Statewide figures, not for this county. "],
  ])("with place %s", (place, start) => {
    expect(notes(place).every((note) => note.startsWith(start))).toBe(true);
    expect(findBusinessSupport.run(ds, place ? { place } : {}).text.split(start.trim())).toHaveLength(4);
  });
});

describe("a listing the site calls old", () => {
  const program = findPrograms(ds, { need: "health insurance" })[0]!;
  const after = (days: number): Date => new Date(new Date("2026-12-30T12:00").getTime() + days * 864e5);
  const OLD = ". This may be out of date.";

  test("is old only past 183 days, as on the site", () => {
    expect([isStale("2026-12-30", after(182)), isStale("2026-12-30", after(184))]).toEqual([false, true]);
    expect(programText(program, after(182))).toContain("Last checked by the site on Dec 30, 2026");
    expect(programText(program, after(182))).not.toContain(OLD);
    expect(programText(program, after(184))).toContain(`Last checked by the site on Dec 30, 2026${OLD}`);
  });

  test("is named in dataStatus.stale", () => {
    const listing = { query: {}, programs: [program], searched: "x", needsListed: [] };
    expect(listingAnswer(ds, { ...listing, now: after(182) }).envelope.dataStatus.stale).toEqual([]);
    expect(listingAnswer(ds, { ...listing, now: after(184) }).envelope.dataStatus.stale).toEqual([`program:${program.name}`]);
    const twice = { ...listing, programs: [program, program], now: after(184) };
    expect(listingAnswer(ds, twice).envelope.dataStatus.stale).toEqual([`program:${program.name}`]);
  });
});

const NEAREST = "Nearest listed need, from this project's own word list (not the site's): ";
const CHOSEN = 'Listings under "Nearest listed need" were chosen by this project\'s word list, not by the site: ';
const RENT_NOTE = "This listing's description does not mention renting or eviction. Ask the agency whether it helps renters.";

describe("the plain-word list", () => {
  const listings = findPrograms(ds, {});

  test("names only needs the data has, never a data or business one", () => {
    for (const need of Object.values(PROGRAM_WORDS).flatMap((entry) => entry.needs)) {
      const areas = listings.filter((p) => p.need === need).map((p) => p.area);
      expect(areas.length, need).toBeGreaterThan(0);
      expect(areas.filter((a) => a === "biz" || a === "data"), need).toEqual([]);
    }
  });

  test("holds no homeless or crisis word", () => {
    expect(Object.keys(PROGRAM_WORDS).join(" ")).not.toMatch(/homeless|shelter|suicide|overdose|violence|crisis/);
  });

  test.each([
    ["rent", ["Buying or keeping a home"]],
    ["eviction", ["Buying or keeping a home"]],
    ["daycare", ["Food and child care", "Paying for childcare"]],
    ["day care", ["Food and child care", "Paying for childcare"]],
    ["food stamps", ["Food and child care"]],
    ["medicaid", ["Health insurance", "BadgerCare Plus"]],
  ])("%s reaches the nearest need, under its own line", (need, needs) => {
    const o = findHelp.run(ds, { need });
    expect(o.envelope.programs!.map((p) => p.need)).toEqual(needs);
    expect(o.envelope.headline).toMatch(/^No listing uses the words? ".*"\. \d listed under the nearest needs?\.$/);
    expect(o.text).toContain(`${NEAREST}${needs.join(", ")}.`);
    expect(o.text.indexOf(NEAREST)).toBeLessThan(o.text.indexOf("**"));
    expect(o.text).toContain("Needs listed: ");
    expect(o.text).toContain(BUSINESS);
    const chosen = o.envelope.programs!.map((p) => `${p.name} (${p.need})`).join("; ");
    expect(o.envelope.caveats).toEqual(expect.arrayContaining([`${CHOSEN}${chosen}.`, SCOPE, CRISIS]));
  });

  test("help with rent behaves like rent", () => {
    const [phrase, word] = ["help with rent", "rent"].map((need) => findHelp.run(ds, { need }));
    expect(phrase!.envelope.headline).toBe(word!.envelope.headline);
    expect(phrase!.envelope.headline).toBe('No listing uses the word "rent". 1 listed under the nearest need.');
    expect(phrase!.envelope.programs).toEqual(word!.envelope.programs);
  });

  test("literal matches print first and are not repeated or counted twice", () => {
    const o = findHelp.run(ds, { need: "health insurance" });
    expect(o.envelope.headline).toBe('1 program(s) for "health insurance".');
    expect(o.envelope.programs!.map((p) => p.name)).toEqual(["Covering Wisconsin", "ACCESS Wisconsin"]);
    expect(o.text.split("**Covering Wisconsin**")).toHaveLength(2);
    expect(o.text.indexOf("**Covering Wisconsin**")).toBeLessThan(o.text.indexOf(NEAREST));
    expect(o.text.indexOf(NEAREST)).toBeLessThan(o.text.indexOf("**ACCESS Wisconsin**"));
    expect(o.text).not.toContain("Needs listed: ");
  });

  test.each(["homeless", "suicide", "housing", "car insurance"])("adds nothing for %s", (need) => {
    const o = findHelp.run(ds, { need });
    expect(o.text).not.toContain(NEAREST);
    expect(o.envelope.caveats.filter((c) => c.startsWith(CHOSEN))).toEqual([]);
    expect(o.envelope.programs).toEqual(findPrograms(ds, { need }));
    expect(o.text).toContain(CRISIS);
  });

  test("an area still narrows the added listings", () => {
    expect(findHelp.run(ds, { need: "rent", area: "jobs" }).envelope.programs).toEqual([]);
    expect(findHelp.run(ds, { need: "rent", area: "biz" }).envelope.programs).toEqual([]);
  });
});

describe("the trimmed word list", () => {
  test("a mixed answer names which listing the word list chose", () => {
    expect(findHelp.run(ds, { need: "health insurance" }).envelope.caveats)
      .toContain(`${CHOSEN}ACCESS Wisconsin (BadgerCare Plus).`);
  });

  test.each(["rent", "renting", "renter", "eviction", "evicted"])("%s says the listing does not mention renting", (need) => {
    const o = findHelp.run(ds, { need });
    expect(o.text).toContain(`${NEAREST}Buying or keeping a home.\n${RENT_NOTE}\n`);
    expect(o.envelope.caveats).toContain(RENT_NOTE);
  });

  test("the renting note stays off other words, and off an answer that adds nothing", () => {
    for (const o of [findHelp.run(ds, { need: "mortgage" }), findHelp.run(ds, { need: "rent", area: "jobs" })]) {
      expect(o.text).not.toContain(RENT_NOTE);
    }
  });

  test("the renting note is still true of the listings", () => {
    const home = findPrograms(ds, {}).filter((p) => p.need === "Buying or keeping a home");
    expect(home.length).toBeGreaterThan(0);
    for (const p of home) expect(`${p.name} ${p.whatItDoes} ${p.whoCanUse}`).not.toMatch(/\b(rent|evict)/i);
  });

  test.each(["jail", "unemployment", "bills", "landlord"])("%s was cut", (need) => {
    expect(findHelp.run(ds, { need }).text).not.toContain(NEAREST);
  });

  test("foreclosed reaches what foreclosure does", () => {
    expect(findHelp.run(ds, { need: "foreclosed" }).envelope.programs)
      .toEqual(findHelp.run(ds, { need: "foreclosure" }).envelope.programs);
    expect(findHelp.run(ds, { need: "foreclosed" }).envelope.programs).toHaveLength(1);
  });
});
