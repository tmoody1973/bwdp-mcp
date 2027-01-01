import { expect, test } from "vitest";
import { getTopicBrief } from "../../src/server/tools/get-topic-brief.js";
import { TOOLS } from "../../src/server/tools/index.js";
import { ds } from "../helpers/ds.js";

const brief = (topic: string, place?: string) => getTopicBrief.run(ds, { topic, place });
const rows = (topic: string, title: string) => brief(topic).envelope.tables!.find((t) => t.title === title)!.rows;
const topics = [...ds.topicById.keys()];
const plain = (cells: (string | { t: string })[][]) => cells.map((r) => r.map((c) => (typeof c === "string" ? c : c.t)));
const CITE_ONLY = ["pew-religious-landscape", "williams-institute", "us-religion-census-2020"]
  .map((id) => ds.trackedById.get(id)!);

test("is registered", () => {
  expect(TOOLS.map((t) => t.name)).toContain("get_topic_brief");
});

test("housing statewide leads with homeownership", () => {
  const o = brief("housing");
  expect(o.text.split("\n")[0]).toBe("Housing in Wisconsin: Homeownership rate for Black residents: 27.3% (2020-2024).");
  expect(o.envelope.values.some((v) => v.measureId === "own" && v.group === "white" && v.display === "72.7%")).toBe(true);
});
test("education in Milwaukee County includes third-grade reading and no statewide tables", () => {
  const o = brief("education", "079");
  expect(o.envelope.values.find((v) => v.measureId === "p:third-graders-who-read-at-grade-level" && v.group === "black")!.display).toBe("17.8%");
  expect(o.envelope.tables).toEqual([]);
  expect(o.text).toContain("Call get_topic_brief without a place to see them.");
});
test("economy pulls in its parts and skips what the site skips", () => {
  const ids = new Set(brief("economy").envelope.values.map((v) => v.measureId));
  expect(ids.has("income")).toBe(true);
  expect(ids.has("nobroadband")).toBe(false);
});
test("colleges, professions, children", () => {
  expect(rows("education", "Technical colleges")).toHaveLength(16);
  expect(rows("education", "Technical colleges")[0]).toEqual(["Milwaukee Area", "9,859"]);
  expect(rows("jobs", "Most common professions")[0]).toEqual(["Personal Care Aides", "9,696", "28.0%"]);
  expect(rows("families", "Who Black children live with")[0]).toEqual(["Two parents", "41,274"]);
});
test("diaspora tables", () => {
  // No row stores a margin, so the column is dropped.
  expect(rows("diaspora", "How people identified in 2020")[0]).toEqual(["African American", "265,380"]);
  expect(rows("diaspora", "Languages other than English spoken at home")[0]).toEqual(["Spanish", "10,570"]);
  expect(rows("diaspora", "Citizenship of Black residents born abroad")).toHaveLength(3);
  expect(rows("diaspora", "By county, 2020")).toHaveLength(15);
  const { caveats } = brief("diaspora").envelope;
  expect(caveats.some((c) => c.startsWith("Please don't add these together."))).toBe(true);
  expect(caveats.some((c) => c.startsWith("Every group count here is a minimum."))).toBe(true);
});
test("faith shows citations, not copied values", () => {
  const o = brief("faith");
  expect(o.text).toContain("See source");
  expect(o.text).toContain("pewresearch.org");
  expect(rows("faith", "Religion of Black adults nationwide").every((r) => r[1] === "See source")).toBe(true);
  expect(o.envelope.caveats.some((c) => c.includes("may be cited but not copied"))).toBe(true);
  expect(o.text).not.toContain("national figures on Black adults");
});
/** The site took its church counts down, so no topic page has a table from the Religion Census now. */
const SHOWN = CITE_ONLY.filter((r) => r.name !== "2020 U.S. Religion Census");
test("faith says its figures are cited, not copied, with names and links", () => {
  for (const place of [undefined, "079"]) {
    const { headline } = brief("faith", place).envelope;
    expect(headline).toContain("this server does not copy their figures (not copied)");
    for (const r of SHOWN.filter((r) => r.topics.includes("faith")))
      expect(headline).toContain(`${r.name}, ${r.pageUrl}`);
  }
});
test("every value is cited, none from a cite-only source", () => {
  const values = topics.flatMap((id) => brief(id).envelope.values);
  expect(values.length).toBeGreaterThan(50);
  for (const v of values) {
    expect(v.source.url).toMatch(/^https?:\/\//);
    expect(CITE_ONLY.map((r) => r.id)).not.toContain(v.source.id);
  }
});
test("a table from a cite-only source holds no number and no copy date", () => {
  const urls = new Set(CITE_ONLY.map((r) => r.pageUrl));
  const tables = topics.flatMap((id) => brief(id).envelope.tables!)
    .filter((t) => t.sources!.some((s) => urls.has(s.u)));
  expect(tables.map((t) => t.title).sort()).toEqual([
    "LGBT adults in Wisconsin", "Religion of Black adults nationwide",
  ]);
  for (const t of tables) expect(t.rows.flatMap((r) => r.slice(1)).every((c) => c === "See source")).toBe(true);
  for (const r of SHOWN) {
    const text = brief(r.topics[0]!).text;
    expect(text).toContain(`Source: ${r.name}, ${r.pageUrl} (not copied)`);
  }
});
test("a table that mixes sources links each row's own", () => {
  const [price, , shares] = rows("childcare", "Childcare for all Wisconsin families");
  expect(price![1]).toBe("$17,400");
  expect((price![0] as { u: string }).u).toContain("wkow.com");
  expect((shares![0] as { u: string }).u).toContain("dcf.wisconsin.gov");
});
test("the crisis line is on the safety topic, as on the site", () => {
  const line = "If you or someone you know is struggling, call or text 988, any time.";
  expect(topics.filter((id) => brief(id).text.includes(line))).toEqual(["safety"]);
});
test("source prose is marked", () => {
  for (const id of topics)
    for (const t of brief(id).envelope.tables!) if (t.note) expect(t.note).toMatch(/^\[source-data\] /);
});
test("unknown topic lists the valid ones", () => {
  const o = brief("astronomy");
  expect(o.isError).toBe(true);
  for (const id of topics) expect(o.text).toContain(id);
});
test("unknown place", () => {
  expect(brief("housing", "Narnia").isError).toBe(true);
});
test("every topic and place stays under the size budget", () => {
  const places = ds.bwdp.places.map((p) => p.id);
  const longest = Math.max(...topics.flatMap((id) => places.map((place) => brief(id, place).text.length)));
  expect(longest).toBeLessThan(40_000);
}, 60_000);

const PLACES = [undefined, "079", "025", "051"];
const headline = (topic: string, place?: string) => brief(topic, place).envelope.headline;
const caveats = (topic: string, place?: string) => brief(topic, place).envelope.caveats;
const calculated = (topic: string) => caveats(topic).filter((c) => c.includes("This server does not calculate."));

test("no answer denies figures it prints", () => {
  for (const topic of topics) for (const place of PLACES) {
    const { envelope: e, text } = brief(topic, place);
    const digits = e.tables!.some((t) => t.rows.some((r) => r.some((c) => /\d/.test(typeof c === "string" ? c : c.t))));
    if (e.values.length > 0 || digits) expect(text, `${topic} ${place}`).not.toContain("No figure is published");
  }
});
test("headlines say where the figures are", () => {
  for (const topic of ["diaspora", "lgbtq"])
    expect(headline(topic)).toMatch(/in Wisconsin: the site gives tables for this topic and no single headline figure\.$/);
  expect(headline("safety")).toMatch(
    /^Injury and Safety in Wisconsin: the site publishes this topic's measures by county only \(.+\)\. Pass a county, or use compare_counties\.$/);
  expect(headline("homelessness", "079")).toBe(
    "Homelessness: not published for Milwaukee County. Call again without a place for the statewide figures.");
  expect(headline("families", "051")).toBe(
    "Families: not published for Iron County. Call again without a place for the statewide figures.");
  expect(headline("safety", "051")).toContain("by county only (");
});
test("diaspora with a county gives the site's county counts", () => {
  const o = brief("diaspora", "079");
  expect(o.envelope.headline).toBe(
    "Black Diaspora in Milwaukee County: the site gives tables for this topic and no single headline figure.");
  expect(plain(o.envelope.tables![0]!.rows)).toEqual([
    ["African American", "160,821", "", "2020 Census"],
    ["All Sub-Saharan African groups", "8,788", "", "2020 Census"],
    ["All Caribbean groups", "2,500", "", "2020 Census"],
    ["Black residents born in another country", "7,612", "±1,153", "2020-2024"],
  ]);
  expect(o.text).toContain("050XX00US55079 (copied from the site on");
});
test("a topic with county figures says which the site tables by county", () => {
  const line = (topic: string, place?: string) =>
    caveats(topic, place).find((c) => c.startsWith("The site's page also has a by-county table for: "));
  expect(line("safety")).toMatch(/\. Use compare_counties with one of these measures\.$/);
  expect(line("housing", "079")).toContain("Homeownership rate");
  expect(line("faith")).toBeUndefined();
});
test("U.S. Black figures and child poverty are shown", () => {
  expect(brief("housing").envelope.values.some((v) => v.measureId === "own" && v.group === "us")).toBe(true);
  expect(brief("economy").envelope.values.filter((v) => v.measureId === "childpov").map((v) => v.group))
    .toEqual(expect.arrayContaining(["black", "prior"]));
});
test("each refugee year cites its own file", () => {
  const sources = brief("diaspora").envelope.tables!.find((t) => t.title.startsWith("Refugees"))!.sources!;
  expect(sources.map((s) => s.t)).toEqual([2024, 2025, 2026, 2027]
    .map((y) => `State Department, refugee arrivals, fiscal ${y}`));
  expect(new Set(sources.map((s) => s.u)).size).toBe(4);
});
test("what the site calculates is named, not calculated", () => {
  expect(calculated("education").some((c) => c.includes('"Share of all students"'))).toBe(true);
  expect(calculated("families").some((c) => c.includes('"Share"'))).toBe(true);
  expect(calculated("childcare").some((c) => c.includes("median Black household income"))).toBe(true);
  expect(calculated("housing").some((c) => c.includes('"No clear change since 2015-2019"')
    && c.endsWith("use explain_change."))).toBe(true);
  expect(calculated("faith")).toEqual([]);
});
test("born abroad is two stored figures, and the LGBTQ+ footnote is back", () => {
  expect(plain(rows("diaspora", "Black residents born in another country")))
    .toEqual([["2015-2019", "15,443", "±1,468"], ["2020-2024", "19,183", "±1,568"]]);
  const lgbt = brief("lgbtq").envelope.tables!.find((t) => t.title === "LGBT adults in Wisconsin")!;
  expect(lgbt.note).toContain("The same report has a figure for Black adults, but its range is too wide to use.");
});
test("a shortened program list says so", () => {
  const all = ds.bwdp.resources.filter((r) => r.area === "biz").length;
  for (const topic of ["business", "economy"])
    expect(caveats(topic)).toContain(
      `Showing 3 of ${all} listings for this topic. Use find_business_support (or find_help) for the rest.`);
  expect(caveats("housing").some((c) => c.startsWith("Showing "))).toBe(false);
});
