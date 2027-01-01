import { expect, test } from "vitest";
import type { ToolOutput } from "../../src/core/types.js";
import type { Dataset } from "../../src/data/load.js";
import { dataLine } from "../../src/server/envelope.js";
import { getNewestFigures } from "../../src/server/tools/get-newest-figures.js";
import { ds } from "../helpers/ds.js";

const run = async (data: Dataset): Promise<ToolOutput> => getNewestFigures.run(data, {});
const out = await run(ds);
const withQuality = (q: "care" | "low"): Dataset => {
  const [first, ...rest] = ds.bwdp.newest.rows;
  const row = { ...first!, c: first!.c.map((c, i) => (i === 0 ? { ...c, q } : c)) };
  return { ...ds, bwdp: { ...ds.bwdp, newest: { ...ds.bwdp.newest, rows: [row, ...rest] } } };
};

test("every figure on the site is there with its margin, by place", () => {
  const { heads, rows } = out.envelope.tables![0]!;
  expect(heads).toEqual(["Measure", "Who is counted", "Wisconsin", "Milwaukee metro area", "Milwaukee County", "City of Milwaukee", "Source"]);
  expect(rows.map((r) => r.slice(2, 6))).toEqual([
    ["$44,802 ±$3,243", "$42,795 ±$3,082", "$42,441 ±$2,988", "$41,233 ±$1,856"],
    ["32.1% ±2.6 points", "29.3% ±2.9 points", "29.8% ±3.0 points", "31.1% ±2.9 points"],
    ["20.7% ±2.0 points", "19.7% ±2.4 points", "18.5% ±2.5 points", "16.8% ±2.4 points"],
    ["24.5% ±4.5 points", "27.1% ±5.0 points", "27.6% ±5.2 points", "29.0% ±5.6 points"],
    ["19.4% ±2.2 points", "15.5% ±2.4 points", "14.8% ±2.5 points", "14.3% ±2.6 points"],
  ]);
  for (const cell of rows.flat()) expect(out.text).toContain(typeof cell === "string" ? cell : cell.u);
});

test("warns against comparing with the five-year figures, and ends with the notice", () => {
  expect(out.text).toContain("Do not compare the 2025 survey figures with this server's five-year survey figures (2020-2024).");
  expect(out.text).toContain("do not add them together");
  expect(out.text.endsWith(dataLine(ds))).toBe(true);
  expect(out.envelope.values).toEqual([]);
});

test("an unreliable figure is withheld, and a cautioned one is marked", async () => {
  const low = (await run(withQuality("low"))).text;
  expect(low).toContain("not reliable enough to publish");
  expect(low).not.toContain("44,802");
  const care = (await run(withQuality("care"))).text;
  expect(care).toContain("$44,802 ±$3,243 (use with caution)");
  expect(care).toContain("carry the site's own reliability flag");
});
