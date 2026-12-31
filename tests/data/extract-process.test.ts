/** Runs the real CLIs in a throwaway copy of the repo, so exit codes and messages are the real ones. */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import type { SiteData } from "../../src/data/site-schema.js";
import { pageWith } from "../helpers/page.js";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const fixture = JSON.parse(readFileSync(join(repo, "tests/fixtures/site-D.json"), "utf8")) as SiteData;

function copyRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "bwdp-cli-"));
  for (const name of ["scripts", "src", "package.json"]) cpSync(join(repo, name), join(dir, name), { recursive: true });
  symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"));
  return dir;
}

const run = (dir: string, script: string) =>
  spawnSync(join(repo, "node_modules/.bin/tsx"), [join(dir, script)], { encoding: "utf8" });

test("a missing downloaded page says what to run", () => {
  const out = run(copyRepo(), "scripts/extract-site-data.ts");
  expect(out.status).toBe(1);
  expect(out.stderr).toContain("run `pnpm extract --fetch` first");
});

test("a page that fails the audit writes nothing and exits non-zero", () => {
  const dir = copyRepo();
  mkdirSync(join(dir, "data/raw"), { recursive: true });
  const altered = { ...fixture, library: fixture.library.slice(1) };
  writeFileSync(join(dir, "data/raw/index.html"), pageWith(altered));
  const out = run(dir, "scripts/extract-site-data.ts");
  expect(out.status).toBe(1);
  expect(out.stderr).toContain("nothing was updated");
  expect(out.stderr).toContain("expected 278 library entries, found 277");
  expect(existsSync(join(dir, "data/bwdp.json"))).toBe(false);
  expect(existsSync(join(dir, "tests"))).toBe(false);
});

test("the audit CLI runs when called through a symlink", () => {
  const dir = copyRepo();
  cpSync(join(repo, "data"), join(dir, "data"), { recursive: true });
  const link = `${dir}-link`;
  symlinkSync(dir, link);
  expect(run(link, "scripts/audit-sources.ts").stdout).toContain("audit:sources OK");
});
