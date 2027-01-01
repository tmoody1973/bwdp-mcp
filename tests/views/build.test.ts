import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { expect, test } from "vitest";

const MAX_GZIP_BYTES = 150 * 1024;

test("the panel builds into one self-contained file under 150 KB gzip", async () => {
  const outDir = mkdtempSync(join(tmpdir(), "bwdp-views-"));
  try {
    const configFile = fileURLToPath(new URL("../../vite.config.ts", import.meta.url));
    await build({ configFile, logLevel: "silent", build: { outDir } });
    expect(readdirSync(outDir)).toEqual(["county-compare.html"]);
    const html = readFileSync(join(outDir, "county-compare.html"), "utf8");
    expect(html).toContain("Loading");
    // The host switches the theme at run time; a build-time rewrite of light-dark() would not follow it.
    expect(html).toContain("--bwdp-accent:light-dark(");
    expect(html).not.toMatch(/<script[^>]+\ssrc=|<link\s/);
    expect(gzipSync(html).byteLength).toBeLessThan(MAX_GZIP_BYTES);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}, 30_000);
