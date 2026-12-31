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
