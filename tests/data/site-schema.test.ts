import { expect, test } from "vitest";
import {
  SiteD,
  SitePlace,
  SitePublished,
  SiteStudy,
  SiteValue,
} from "../../src/data/site-schema.js";

const published = {
  area: "education",
  t: "T",
  place: "state",
  year: "2025-26",
  better: "high",
  b: 19.5,
  pb: 19,
  pyear: "2023-24",
  all: 51,
  h: 32.5,
  a: 41.5,
  w: 61.2,
  us: null,
  q: "ok",
  unit: "%",
  note: "n",
  src: "s",
  u: "https://dpi.wi.gov/x",
};

test("accepts a place value", () => {
  expect(SiteValue.parse({ v: 0.2727, m: 0.009, q: "ok", n: 100 })).toBeTruthy();
});

test("rejects an unknown reliability", () => {
  expect(() => SiteValue.parse({ v: 1, m: 0, q: "great" })).toThrow();
});

test("accepts a published row", () => {
  expect(SitePublished.parse(published)).toBeTruthy();
});

test("rejects a new unit", () => {
  const result = SitePublished.safeParse({ ...published, unit: "per 1,000" });
  expect(result.error?.issues.map((i) => i.path)).toEqual([["unit"]]);
});

test("rejects an unknown top-level key", () => {
  const result = SiteD.safeParse({ surprise: 1 });
  expect(result.error?.issues).toContainEqual(
    expect.objectContaining({ code: "unrecognized_keys", keys: ["surprise"] }),
  );
});

test("rejects a renamed measure key on a place", () => {
  const result = SitePlace.safeParse({
    id: "state",
    name: "Wisconsin",
    pop: 1,
    black: 1,
    m: { homeowning: null },
  });
  expect(result.error?.issues).toContainEqual(
    expect.objectContaining({ code: "unrecognized_keys", keys: ["homeowning"] }),
  );
});

test("a study is a 5-item tuple", () => {
  expect(
    SiteStudy.parse(["NCT01", "Title", ["Cond"], [["Site", 0]], "2026-12-29"]),
  ).toHaveLength(5);
});
