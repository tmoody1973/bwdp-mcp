import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { runExtract } from "../../scripts/extract-site-data.js";
import { pageWith } from "../helpers/page.js";
import { extractD } from "../../scripts/lib/extract-d.js";
import type { SiteData } from "../../src/data/site-schema.js";

const read = (relative: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../${relative}`, import.meta.url), "utf8"));
const fixture = read("tests/fixtures/site-D.json") as SiteData;
const CHANGED = "The site's page changed shape, so nothing was updated.";

test.each(["<html></html>", '<script>const D={"a":{</script>', "<script>const D={a:1};</script>"])(
  "an unreadable page says so: %s",
  (html) => {
    expect(() => extractD(html)).toThrow(CHANGED);
  },
);

test("a schema failure names the first failing paths and says nothing was updated", () => {
  const broken = { ...fixture, meta: {}, featured: 1 };
  const dir = mkdtempSync(join(tmpdir(), "bwdp-msg-"));
  const run = () =>
    runExtract({
      html: pageWith(broken),
      outDir: dir,
      fixturePath: join(dir, "f.json"),
      copiedAt: "2026-12-31T12:00:00.000Z",
    });
  expect(run).toThrow(/nothing was updated[\s\S]*meta\.year[\s\S]*and \d+ more/);
});
