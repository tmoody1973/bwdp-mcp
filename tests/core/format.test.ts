import { expect, test } from "vitest";
import { NOT_AVAILABLE, formatValue, noFigure, num, pct, points, usd } from "../../src/core/format.js";

test("site formatters", () => {
  expect(pct(0.2727)).toBe("27.3%");
  expect(pct(0.219)).toBe("21.9%");
  expect(num(60899.6)).toBe("60,900");
  expect(usd(43296)).toBe("$43,296");
});

test("points keep the sign and one decimal", () => {
  expect(points(0.018)).toBe("+1.8 points");
  expect(points(-0.04)).toBe("-4.0 points");
});

test("published units are shown as stored", () => {
  expect(formatValue(19.5, "percent")).toBe("19.5%");
  expect(formatValue(51, "percent")).toBe("51%");
  expect(formatValue(2281, "usd_millions")).toBe("$2,281 million");
  expect(formatValue(46.6, "number")).toBe("46.6");
  expect(formatValue(3015, "number")).toBe("3,015");
  expect(formatValue(null, "rate")).toBe("Not published for this place");
});

test("formatValue routes rate, usd and count to the site formatters", () => {
  expect(formatValue(0.2727, "rate")).toBe("27.3%");
  expect(formatValue(43296, "usd")).toBe("$43,296");
  expect(formatValue(60899.6, "count")).toBe("60,900");
});

test("negative dollars put the sign before the dollar sign", () => {
  expect(usd(-5)).toBe("-$5");
  expect(usd(-1234.4)).toBe("-$1,234");
});

test("zero dollars never print a minus sign", () => {
  expect(usd(0)).toBe("$0");
  expect(usd(-0.3)).toBe("$0");
});

test("a zero point change prints without a sign", () => {
  expect(points(0)).toBe("0.0 points");
  expect(points(0.0004)).toBe("0.0 points");
  expect(points(-0.0004)).toBe("0.0 points");
});

test("the no-row sentence", () => {
  expect(NOT_AVAILABLE).toBe("Not published for this place");
  expect(noFigure("Poverty rate", "Adams County")).toBe("No figure is published for Poverty rate in Adams County.");
});
