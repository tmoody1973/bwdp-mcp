import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { runExtract } from "../../scripts/extract-site-data.js";
import { extractNewest } from "../../scripts/lib/extract-d.js";
import { SiteNewest } from "../../src/data/newest-schema.js";
import { ds } from "../helpers/ds.js";
import { NEWEST, pageWith } from "../helpers/page.js";

type Site = { pop: Record<string, unknown>; rows: { c: { v: number }[] }[] };
const edited = (change: (site: Site) => void): unknown => {
  const copy = structuredClone(NEWEST) as unknown as Site;
  change(copy);
  return copy;
};

describe("the page's newest figures", () => {
  test("are read from const NEW, and const D is still read beside it", () => {
    expect(SiteNewest.parse(extractNewest(pageWith({ a: 1 })))).toEqual(ds.bwdp.newest);
  });

  test("the site's own Sources rows are left out", () => {
    const parsed = SiteNewest.parse({ ...NEWEST, sources: [{ source: "Census Bureau", row: 49 }] });
    expect(parsed).not.toHaveProperty("sources");
  });

  test.each([
    ["a figure missing for one place", (s: Site) => s.rows[0]!.c.pop()],
    ["a percentage over 100", (s: Site) => (s.rows[1]!.c[0]!.v = 321)],
    ["a new key", (s: Site) => (s.pop.extra = 1)],
    ["a link that is not https", (s: Site) => (s.pop.link = "javascript:alert(1)")],
  ])("%s is refused and nothing is written", (_name, change) => {
    const outDir = mkdtempSync(join(tmpdir(), "bwdp-newest-"));
    const fixture: unknown = JSON.parse(readFileSync(new URL("../fixtures/site-D.json", import.meta.url), "utf8"));
    const html = pageWith(fixture, edited(change));
    const run = () => runExtract({ html, outDir, fixturePath: join(outDir, "f.json"), copiedAt: "2026-12-31T12:00:00.000Z" });
    expect(run).toThrow("newest figures no longer match SiteNewest, so nothing was updated");
    expect(readdirSync(outDir)).toEqual([]);
  });

  test("a page without them says so", () => {
    expect(() => extractNewest("<script>const D={};</script>")).toThrow("const NEW not found");
  });
});
