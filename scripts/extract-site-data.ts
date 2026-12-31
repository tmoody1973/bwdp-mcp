/**
 * pnpm extract          read data/raw/index.html, write tests/fixtures/site-D.json
 * pnpm extract --fetch  download the page first
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { SiteD } from "../src/data/site-schema.js";
import { reduceCiteOnly } from "./lib/cite-only.js";
import { extractD } from "./lib/extract-d.js";

const SITE_URL = "https://data.fieldsinstitute.org/";
const path = (relative: string) => fileURLToPath(new URL(`../${relative}`, import.meta.url));
const RAW = path("data/raw/index.html");
const FIXTURE = path("tests/fixtures/site-D.json");

async function download(): Promise<void> {
  let html: string;
  try {
    const response = await fetch(SITE_URL, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
    html = await response.text();
  } catch (cause) {
    throw new Error(`could not download ${SITE_URL}`, { cause });
  }
  await mkdir(path("data/raw"), { recursive: true });
  await writeFile(RAW, html);
}

async function main(args: string[]): Promise<void> {
  const unknown = args.filter((arg) => arg !== "--fetch");
  if (unknown.length > 0) throw new Error(`unknown argument: ${unknown.join(" ")}`);
  if (args.includes("--fetch")) await download();
  const parsed = SiteD.safeParse(extractD(await readFile(RAW, "utf8")));
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new Error(`the page no longer matches SiteD:\n${issues.join("\n")}`);
  }
  await mkdir(path("tests/fixtures"), { recursive: true });
  await writeFile(FIXTURE, JSON.stringify(reduceCiteOnly(parsed.data), null, 1) + "\n");
  console.log(`wrote ${FIXTURE} (site built ${parsed.data.meta.built})`);
}

main(process.argv.slice(2)).catch((error: unknown) => {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
  console.error(error instanceof Error ? error.message : error, cause);
  process.exitCode = 1;
});
