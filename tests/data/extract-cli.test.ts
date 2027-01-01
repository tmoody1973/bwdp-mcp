import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, test } from "vitest";
import { readCopiedAt, runExtract } from "../../scripts/extract-site-data.js";
import { Bwdp, BuildFile } from "../../src/data/schema.js";
import { SourcesFile } from "../../src/data/source-schema.js";
import { pageWith } from "../helpers/page.js";

const FILES = ["bwdp.json", "sources.json", "build.json"];
const fixture = readFileSync(new URL("../fixtures/site-D.json", import.meta.url), "utf8");
const html = pageWith(JSON.parse(fixture));
const tempDir = () => mkdtempSync(join(tmpdir(), "bwdp-extract-"));

let outDir: string;
let opts: Parameters<typeof runExtract>[0];
beforeEach(() => {
  outDir = tempDir();
  const fixturePath = join(tempDir(), "site-D.json");
  opts = { html, outDir, fixturePath, copiedAt: "2026-12-31T12:00:00.000Z" };
});

const read = (name: string) => readFileSync(join(outDir, name), "utf8");
const readJson = (name: string): unknown => JSON.parse(read(name));

describe("runExtract", () => {
  test("writes three valid files", () => {
    const build = runExtract(opts);
    expect(() => Bwdp.parse(readJson("bwdp.json"))).not.toThrow();
    expect(() => SourcesFile.parse(readJson("sources.json"))).not.toThrow();
    expect(BuildFile.parse(readJson("build.json"))).toEqual(build);
    expect(build.buildId).toBe("2026.12.31-1");
    expect(build.counts).toEqual({ places: 73, measures: 10, published: 501, tracked: 47, library: 278 });
    expect(build.unofficial).toBe(
      "Unofficial experiment by Tarik Moody. Data from the Black Wisconsin Data Project. Not operated by the Fields Institute.",
    );
  });

  test("checksum is the sha256 of the written bwdp.json", () => {
    const build = runExtract(opts);
    const bytes = readFileSync(join(outDir, "bwdp.json"));
    expect(build.checksum).toBe(createHash("sha256").update(bytes).digest("hex"));
  });

  test("leaves cite-only values out", () => {
    runExtract(opts);
    const data = Bwdp.parse(readJson("bwdp.json"));
    expect([...data.tables.faith, ...data.tables.lgbtq].filter((r) => "v" in r)).toEqual([]);
    expect((data.lists.sections.faith ?? []).flatMap((block) => block.rows)).toEqual([]);
  });

  test("running twice gives identical bytes", () => {
    runExtract(opts);
    const first = FILES.map(read);
    runExtract(opts);
    expect(FILES.map(read)).toEqual(first);
    expect(readFileSync(opts.fixturePath, "utf8")).toBe(fixture);
  });

  test("a bad page writes nothing", () => {
    expect(() => runExtract({ ...opts, html: "<html></html>" })).toThrow("const D not found");
    expect(readdirSync(outDir)).toEqual([]);
  });

  test("an output that fails its schema writes nothing", () => {
    expect(() => runExtract({ ...opts, copiedAt: "yesterday" })).toThrow("sources.json");
    expect(readdirSync(outDir)).toEqual([]);
    expect(() => readFileSync(opts.fixturePath)).toThrow("ENOENT");
  });
});

describe("readCopiedAt", () => {
  test("prefers the recorded time, else the raw page's modification time", () => {
    const raw = join(outDir, "index.html");
    const stamp = join(outDir, "fetched-at.txt");
    writeFileSync(raw, html);
    utimesSync(raw, new Date("2026-01-02T03:04:05Z"), new Date("2026-01-02T03:04:05Z"));
    expect(readCopiedAt(raw, stamp)).toBe("2026-01-02T03:04:05.000Z");
    writeFileSync(stamp, "2026-12-31T12:00:00.000Z\n");
    expect(readCopiedAt(raw, stamp)).toBe("2026-12-31T12:00:00.000Z");
  });
});
