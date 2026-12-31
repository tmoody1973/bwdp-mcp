import { expect, test } from "vitest";
import { formatDelta, testChange } from "../../src/core/change.js";
import { ds } from "../helpers/ds.js";

const stateChange = (id: string) => {
  const s = ds.placeById.get("state")!.m[id]!;
  return testChange(s.b, s.pb!);
};

test("poverty fell and the change is real", () => {
  const c = stateChange("poverty");
  expect(c.delta).toBeCloseTo(-0.040, 3);
  expect(c.combinedMargin!).toBeCloseTo(0.0144, 3);
  expect(c.significant).toBe(true);
});

test("unemployment change is inside the margin", () => {
  const c = stateChange("unemployed");
  expect(c.delta).toBeCloseTo(-0.0077, 3);
  expect(c.combinedMargin!).toBeCloseTo(0.0085, 3);
  expect(c.significant).toBe(false);
});

test("no margins means not tested", () => {
  expect(testChange({ v: 0.3682, m: null }, { v: 0.2848, m: null }))
    .toMatchObject({ combinedMargin: null, significant: null });
});

test("one missing margin also means not tested", () => {
  const untested = { combinedMargin: null, significant: null };
  expect(testChange({ v: 0.5, m: 0.01 }, { v: 0.2, m: null })).toMatchObject(untested);
  expect(testChange({ v: 0.5, m: null }, { v: 0.2, m: 0.01 })).toMatchObject(untested);
});

test.each([
  [0.018, "rate", "+1.8 points"],
  [-0.0004, "rate", "0.0 points"],
  [0.7000000000000028, "percent", "+0.7 points"],
  [-4, "percent", "-4.0 points"],
  [1234.4, "usd", "+$1,234"],
  [-1234.4, "usd", "-$1,234"],
  [0.2, "usd", "$0"],
  [2.34, "usd_millions", "+$2.3 million"],
  [-2, "usd_millions", "-$2 million"],
  [1.25001, "number", "+1.3"],
  [-0.01, "number", "0"],
  [1500.4, "count", "+1,500"],
] as const)("delta %s %s is shown as %s", (delta, unit, shown) => {
  expect(formatDelta(delta, unit)).toBe(shown);
});

test.each([
  ["prior", { v: 0.7, m: 0.0995 }, { v: 1, m: 0 }],
  ["current", { v: 0.7, m: 0 }, { v: 1, m: 0.0995 }],
  ["both", { v: 1, m: 0 }, { v: 1, m: 0 }],
])("a zero %s margin means not tested", (_which, now, prior) => {
  expect(testChange(now, prior))
    .toMatchObject({ combinedMargin: null, significant: null, untested: "zero-margin" });
});

test("a missing margin outranks a zero one", () => {
  expect(testChange({ v: 0.7, m: 0 }, { v: 1, m: null }).untested).toBe("no-margin");
});
