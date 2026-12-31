import { expect, test } from "vitest";
import { getTopicBrief } from "../../src/server/tools/get-topic-brief.js";
import { TOOLS } from "../../src/server/tools/index.js";
import { ds } from "../helpers/ds.js";

const brief = (topic: string, place?: string) => getTopicBrief.run(ds, { topic, place });
const rows = (topic: string, title: string) => brief(topic).envelope.tables!.find((t) => t.title === title)!.rows;
const topics = [...ds.topicById.keys()];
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
  expect(rows("education", "Technical colleges")[0]).toEqual(["Milwaukee Area", "9,843"]);
  expect(rows("jobs", "Most common professions")[0]).toEqual(["Personal Care Aides", "9,696", "28.0%"]);
  expect(rows("families", "Who Black children live with")[0]).toEqual(["Two parents", "41,274"]);
});
test("diaspora tables", () => {
  expect(rows("diaspora", "How people identified in 2020")[0]).toEqual(["African American", "265,380", ""]);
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
test("an empty topic says one thing", () => {
  expect(brief("faith").envelope.headline).toBe("No figure is published for Faith in Wisconsin.");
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
    "Historically Black denominations in Wisconsin", "LGBT adults in Wisconsin", "Religion of Black adults nationwide",
  ]);
  for (const t of tables) expect(t.rows.flatMap((r) => r.slice(1)).every((c) => c === "See source")).toBe(true);
  for (const r of CITE_ONLY) {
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
