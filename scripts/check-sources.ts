/**
 * `pnpm check:sources`: ask the Census for the tables behind the core measures, compare
 * them with the site's figures, and write the findings and a report. Needs CENSUS_API_KEY.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ChecksFile } from "../src/data/checks-schema.js";
import { loadDataset, type Dataset } from "../src/data/load.js";
import { ACS_CORE_ID } from "../src/data/schema.js";
import { isCompared, YEARS } from "./ingest/acs-recipes.js";
import { createAcsConnector } from "./ingest/acs.js";
import { compare, countLines, report } from "./ingest/compare.js";
import type { NormalizedRecord } from "./ingest/types.js";

type Job = { apiKey?: string; fetcher?: typeof fetch; now: Date; outDir: string; retryPauseMs?: number };

/** An answer with rows left out would read as "the Census publishes none", so it stops the run. */
function assertComplete(ds: Dataset, records: readonly NormalizedRecord[]): void {
  const answered = new Set(records.map((r) => `${r.placeId} ${r.measureId} ${r.year}`));
  const measures = ds.bwdp.measures.filter((m) => m.sourceId === ACS_CORE_ID);
  const missing = ds.bwdp.places.flatMap((place) => measures.flatMap(({ id }) =>
    YEARS.filter(({ group, year }) => isCompared(id, group) && !answered.has(`${place.id} ${id} ${year}`))
      .map(({ year }) => `${place.id} ${id} ${year}`)));
  if (missing.length) throw new Error(`The Census answers are incomplete: ${missing.length} rows missing, first ${missing[0]}`);
}

/** Everything is worked out before anything is written, so a failed run leaves the last results in place. */
export async function run({ apiKey, fetcher, now, outDir, retryPauseMs }: Job): Promise<void> {
  const ds = loadDataset();
  const connector = createAcsConnector({ fetcher, dataset: () => ds, retryPauseMs });
  const artifacts = await connector.fetch({ apiKey, now });
  const records = (await Promise.all(artifacts.map((a) => connector.parse(a)))).flat();
  const { ok, problems } = connector.validate(records);
  if (!ok) throw new Error(`The Census answers failed validation: ${problems.length} problems, first ${problems[0]}`);
  assertComplete(ds, records);

  const findings = compare(ds, records);
  const checks = ChecksFile.parse({ checkedAt: now.toISOString(), source: ACS_CORE_ID, findings });
  const text = report(ds, findings);
  mkdirSync(join(outDir, "candidate"), { recursive: true });
  writeFileSync(join(outDir, "checks.json"), `${JSON.stringify(checks, null, 1)}\n`);
  writeFileSync(join(outDir, "candidate", "acs-core-report.md"), text);
  console.log(countLines(findings).join("\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run({ apiKey: process.env.CENSUS_API_KEY, now: new Date(), outDir: "data" }).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
