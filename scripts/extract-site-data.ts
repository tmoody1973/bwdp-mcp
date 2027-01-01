/**
 * pnpm extract          read data/raw/index.html, write data/{bwdp,sources,build}.json
 *                       and tests/fixtures/{site-D.json,site-notes.html,site-newest.json}
 * pnpm extract --fetch  download the page first
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { z } from "zod";
import { SiteNewest, type Newest } from "../src/data/newest-schema.js";
import { Bwdp, BuildFile, UNOFFICIAL, type PageNotes } from "../src/data/schema.js";
import { SiteD, type SiteData } from "../src/data/site-schema.js";
import { SourcesFile } from "../src/data/source-schema.js";
import { auditSources } from "./audit-sources.js";
import { reduceCiteOnly } from "./lib/cite-only.js";
import { extractD, extractNewest } from "./lib/extract-d.js";
import { extractNotes } from "./lib/extract-notes.js";
import { isMain } from "./lib/is-main.js";
import { normalizeBwdp } from "./lib/normalize.js";
import { buildSources, makeResolver } from "./lib/sources.js";

const SITE_URL = "https://data.fieldsinstitute.org/";
const path = (relative: string) => fileURLToPath(new URL(`../${relative}`, import.meta.url));
const RAW = path("data/raw/index.html");
const FETCHED_AT = path("data/raw/fetched-at.txt");
const FIXTURE = path("tests/fixtures/site-D.json");

const SHOWN_PROBLEMS = 5;

const serialize = (value: unknown) => JSON.stringify(value, null, 1) + "\n";

function notUpdated(what: string, problems: readonly string[]): Error {
  const more = problems.length - SHOWN_PROBLEMS;
  const lines = [...problems.slice(0, SHOWN_PROBLEMS), ...(more > 0 ? [`and ${more} more`] : [])];
  return new Error(`${what}, so nothing was updated:\n${lines.map((l) => `  ${l}`).join("\n")}`);
}

/** Throws naming the first failing paths. Returns the parsed value. */
function parse<T>(label: string, schema: z.ZodType<T, unknown>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
  throw notUpdated(label, issues);
}

/** Like `parse`, but returns the input itself, so parsing never reorders the output. */
function check<T>(label: string, schema: z.ZodType<T>, value: T): T {
  parse(`${label} does not match its schema`, schema, value);
  return value;
}

/** Everything is built and validated here, before anything is written. */
function buildOutputs(site: SiteData, pageNotes: PageNotes, newest: Newest, copiedAt: string) {
  const reduced = reduceCiteOnly(site);
  const resolve = makeResolver(reduced);
  const figures = normalizeBwdp(reduced, (row) => resolve(row));
  const data = check("bwdp.json", Bwdp, { ...figures, pageNotes, newest });
  const sources = check("sources.json", SourcesFile, buildSources(reduced, copiedAt));
  const problems = auditSources(sources, data);
  if (problems.length > 0) throw notUpdated("The source audit failed", problems);
  const dataText = serialize(data);
  const build = check("build.json", BuildFile, {
    buildId: `${copiedAt.slice(0, 10).replaceAll("-", ".")}-1`,
    siteBuilt: site.meta.built,
    copiedAt,
    checksum: createHash("sha256").update(dataText).digest("hex"),
    counts: {
      places: data.places.length,
      measures: data.measures.length,
      published: data.published.length,
      tracked: sources.tracked.length,
      library: sources.library.length,
    },
    unofficial: UNOFFICIAL,
  });
  const files = { "bwdp.json": dataText, "sources.json": serialize(sources), "build.json": serialize(build) };
  return { build, files, fixtureText: serialize(reduced) };
}

interface ExtractOptions {
  html: string;
  outDir: string;
  fixturePath: string;
  /** ISO time the page was downloaded. */
  copiedAt: string;
}

export function runExtract({ html, outDir, fixturePath, copiedAt }: ExtractOptions): BuildFile {
  // SiteD's output is what gets written: the fixture and data keep its key order.
  const site = parse("the page no longer matches SiteD", SiteD, extractD(html));
  const newest = parse("the page's newest figures no longer match SiteNewest", SiteNewest, extractNewest(html));
  const { notes, slices } = extractNotes(html);
  const { build, files, fixtureText } = buildOutputs(site, notes, newest, copiedAt);
  mkdirSync(outDir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(outDir, name), text);
  mkdirSync(dirname(fixturePath), { recursive: true });
  writeFileSync(fixturePath, fixtureText);
  writeFileSync(join(dirname(fixturePath), "site-newest.json"), serialize(newest));
  // Beside it: the page's lines the notes came from, so tests can read them without the page.
  writeFileSync(join(dirname(fixturePath), "site-notes.html"), slices);
  return build;
}

/** The time `--fetch` recorded; for a page saved without one, when the file was last written. */
export function readCopiedAt(rawPath: string, stampPath: string): string {
  if (existsSync(stampPath)) return readFileSync(stampPath, "utf8").trim();
  return statSync(rawPath).mtime.toISOString();
}

async function download(): Promise<void> {
  let html: string;
  try {
    const response = await fetch(SITE_URL, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
    html = await response.text();
  } catch (cause) {
    throw new Error(`could not download ${SITE_URL}`, { cause });
  }
  mkdirSync(path("data/raw"), { recursive: true });
  writeFileSync(RAW, html);
  writeFileSync(FETCHED_AT, new Date().toISOString() + "\n");
}

async function main(args: string[]): Promise<void> {
  const unknown = args.filter((arg) => arg !== "--fetch");
  if (unknown.length > 0) throw new Error(`unknown argument: ${unknown.join(" ")}`);
  if (args.includes("--fetch")) await download();
  if (!existsSync(RAW)) throw new Error("No downloaded page at data/raw/index.html: run `pnpm extract --fetch` first");
  const build = runExtract({
    html: readFileSync(RAW, "utf8"),
    outDir: path("data"),
    fixturePath: FIXTURE,
    copiedAt: readCopiedAt(RAW, FETCHED_AT),
  });
  console.log(`wrote data/ build ${build.buildId} (site built ${build.siteBuilt})`);
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    console.error(error instanceof Error ? error.message : error, cause);
    process.exitCode = 1;
  });
}
