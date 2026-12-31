import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { isMain } from "../../scripts/lib/is-main.js";

test("is true through a symlinked path, false for another file", () => {
  const dir = mkdtempSync(join(tmpdir(), "bwdp-main-"));
  const real = join(dir, "script.ts");
  const other = join(dir, "other.ts");
  writeFileSync(real, "");
  writeFileSync(other, "");
  symlinkSync(real, join(dir, "link.ts"));
  const url = pathToFileURL(real).href;
  expect(isMain(url, join(dir, "link.ts"))).toBe(true);
  expect(isMain(url, real)).toBe(true);
  expect(isMain(url, other)).toBe(false);
  expect(isMain(url, undefined)).toBe(false);
});
