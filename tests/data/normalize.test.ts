import { expect, test } from "vitest";
import { normalizeBwdp, slug } from "../../scripts/lib/normalize.js";
import { Bwdp } from "../../src/data/schema.js";
import { SiteD } from "../../src/data/site-schema.js";
import raw from "../fixtures/site-D.json" with { type: "json" };
import { ds } from "../helpers/ds.js";

const fixture = SiteD.parse(raw);

test("slug", () => {
  expect(slug("Third graders who read at grade level")).toBe("third-graders-who-read-at-grade-level");
  expect(slug("Sales of Black-owned businesses (2024)")).toBe("sales-of-black-owned-businesses-2024");
});

test("adds kind, unit and sourceId to the 10 measures", () => {
  const out = normalizeBwdp(fixture, () => "x");
  expect(out.measures).toHaveLength(10);
  expect(out.measures.find((m) => m.id === "income")).toMatchObject({ kind: "acs", unit: "usd", sourceId: "acs-core" });
  expect(out.measures.find((m) => m.id === "denial")).toMatchObject({ kind: "hmda", unit: "rate", sourceId: "hmda" });
});

test("gives the 501 published rows 81 distinct ids", () => {
  const out = normalizeBwdp(fixture, () => "x");
  expect(out.published).toHaveLength(501);
  expect(new Set(out.published.map((r) => r.id)).size).toBe(81);
  expect(out.published[0]!.id).toBe("p:third-graders-who-read-at-grade-level");
});

test("fails when two titles share a slug", () => {
  const clash = { ...fixture, published: [{ ...fixture.published[0]!, t: "A b" }, { ...fixture.published[0]!, t: "A-b" }] };
  expect(() => normalizeBwdp(clash, () => "x")).toThrow(/A b.*A-b|A-b.*A b/);
});

test("drops sources and library, keeps everything else unchanged", () => {
  const before = structuredClone(fixture);
  const out = normalizeBwdp(fixture, (row) => row.u);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- these two are dropped on purpose
  const { sources, library, measures, published, ...rest } = before;
  expect(out).toEqual({
    ...rest,
    measures: measures.map((m) => expect.objectContaining(m)),
    published: published.map((r) => ({ ...r, id: `p:${slug(r.t)}`, sourceId: r.u })),
  });
  expect(fixture).toEqual(before);
});

test("output passes its own schema", () => {
  // pageNotes and newest come from the page, not from `const D`; the extract adds them.
  const data = { ...normalizeBwdp(fixture, () => "acs-core"), pageNotes: ds.bwdp.pageNotes, newest: ds.bwdp.newest };
  expect(() => Bwdp.parse(data)).not.toThrow();
});
