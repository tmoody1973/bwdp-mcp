import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadDataset } from "../../src/data/load.js";
import { ds } from "../helpers/ds.js";

test("loads and indexes", () => {
  expect([ds.placeById.size, ds.measureById.size, ds.publishedMeasures.length, ds.trackedById.size, ds.libraryById.size])
    .toEqual([73, 10, 81, 47, 278]);
});

test("merges the national Black figure into the state record", () => {
  expect(ds.placeById.get("state")!.m.poverty!.us).toMatchObject({ v: 0.2117, q: "ok" });
  expect(ds.placeById.get("state")!.m.denial!.us ?? null).toBeNull();
  expect(ds.placeById.get("079")!.m.poverty!.us ?? null).toBeNull();
});

test("a published measure keeps every source its rows use", () => {
  const m = ds.publishedMeasures.find((x) => x.id === "p:infant-deaths-per-1-000-live-births")!;
  expect([...m.sourceIds].sort()).toEqual(["county-health-rankings", "wi-dhs-wish"]);
});

test("is deeply frozen", () => {
  expect(Object.isFrozen(ds.bwdp.places[0]!.m.own!.b)).toBe(true);
});

test("refuses invalid data", () => {
  expect(() => loadDataset("tests/fixtures/bad-data")).toThrow(/bwdp\.json/);
});

test("refuses a bwdp.json that is one byte away from its checksum", () => {
  const dir = mkdtempSync(join(tmpdir(), "bwdp-"));
  try {
    for (const file of ["bwdp.json", "sources.json", "build.json"]) cpSync(join("data", file), join(dir, file));
    expect(loadDataset(dir).build.buildId).toBe(ds.build.buildId);
    const text = readFileSync(join(dir, "bwdp.json"), "utf8");
    const changed = text.replace("0.2727", "0.2728"); // still valid JSON and a valid rate
    expect(changed).not.toBe(text);
    writeFileSync(join(dir, "bwdp.json"), changed);
    expect(() => loadDataset(dir)).toThrow(new Error(
      "data/bwdp.json does not match the checksum in data/build.json; regenerate with pnpm extract"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
