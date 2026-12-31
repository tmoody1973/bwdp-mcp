/** The Census connector: asks for the tables behind the nine core measures (TECH_SPEC 6.2). */
import { loadDataset, type Dataset } from "../../src/data/load.js";
import { ACS_CORE_ID } from "../../src/data/schema.js";
import { allowedFetch } from "../../src/live/registry.js";
import { assertPeriods, isCompared, RECIPES, TABLE_ROWS, YEARS, type Recipe } from "./acs-recipes.js";
import type { FetchCtx, NormalizedRecord, RawArtifact, SourceConnector, ValidationReport, Value } from "./types.js";

const ID = "acs-summary-5yr";
const BASE = "https://api.census.gov/data";
const SCOPES = ["&for=state:55", "&for=county:*&in=state:55"];

type Options = { fetcher?: typeof fetch; dataset?: () => Dataset; retryPauseMs?: number };
/** One answer row, by column name. */
type Cells = ReadonlyMap<string, string | null>;

const address = (year: string): string => `${BASE}/${year}/acs/acs5`;

function query(table: string, scope: string, key: string): string {
  const columns = TABLE_ROWS.get(table)!.flatMap((row) => [`${table}_${row}E`, `${table}_${row}M`]);
  return `?get=NAME,${columns.join()}${scope}&key=${encodeURIComponent(key)}`;
}

const TRIES = 3;
/** Failures worth asking again: no answer, no connection, or the Census saying it is busy. A refusal (4xx) is not. */
const TRY_LATER = /did not answer within|could not reach|answered 5\d\d/;

// ponytail: three tries with a growing pause; one blip in 32 requests otherwise sinks the monthly run.
async function ask(url: string, pauseMs: number, fetcher?: typeof fetch): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await allowedFetch(ID, url, { fetcher });
    } catch (error) {
      if (attempt === TRIES || !(error instanceof Error && TRY_LATER.test(error.message))) throw error;
      await new Promise((resolve) => setTimeout(resolve, pauseMs * attempt));
    }
  }
}

async function fetchAll(ctx: FetchCtx, pauseMs: number, fetcher?: typeof fetch): Promise<RawArtifact[]> {
  const artifacts: RawArtifact[] = [];
  for (const { year } of YEARS) {
    for (const table of TABLE_ROWS.keys()) {
      for (const scope of SCOPES) {
        const url = address(year);
        const body = await ask(url + query(table, scope, ctx.apiKey!), pauseMs, fetcher);
        artifacts.push({ url, body, fetchedAt: ctx.now.toISOString() });
      }
    }
  }
  return artifacts;
}

/** The table name and the rows, read from the answer's own header. */
function readTable(artifact: RawArtifact): { table: string; rows: Cells[] } {
  let answer: unknown;
  try {
    answer = JSON.parse(artifact.body);
  } catch {
    answer = null; // the parser's message would repeat the body
  }
  const [header, ...lines] = Array.isArray(answer) ? (answer as (string | null)[][]) : [];
  const table = header?.[1]?.split("_")[0];
  const wanted = table ? TABLE_ROWS.get(table) : undefined;
  const complete = wanted?.every((row) => header!.includes(`${table}_${row}E`) && header!.includes(`${table}_${row}M`));
  if (!header || !table || !complete) throw new Error(`${artifact.url} sent an answer that is not a Census table we asked for`);
  return { table, rows: lines.map((line) => new Map(header.map((name, i) => [name!, line[i] ?? null]))) };
}

/** Negative numbers are the Census's codes for "no estimate" and "no margin". */
function cell(cells: Cells, column: string): number | null {
  const text = cells.get(column);
  const value = text === null || text === undefined || text === "" ? NaN : Number(text);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

const sum = (numbers: number[]): number => numbers.reduce((total, n) => total + n, 0);
const rootOfSquares = (margins: number[]): number => Math.sqrt(sum(margins.map((m) => m * m)));
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const allPresent = (values: (number | null)[]): values is number[] => values.every((v) => v !== null);

/** The figure one recipe gives for one place, or nothing when the Census publishes none. */
function figure(cells: Cells, { table, top, bottom }: Recipe): Value | undefined {
  const read = (rows: readonly string[], kind: "E" | "M") => rows.map((row) => cell(cells, `${table}_${row}${kind}`));
  const tops = read(top, "E");
  const bottoms = read(bottom, "E");
  if (!allPresent(tops) || !allPresent(bottoms)) return undefined;
  const topMargins = read(top, "M");
  const bottomMargins = read(bottom, "M");
  if (bottom.length === 0) return { v: Math.round(tops[0]!), m: topMargins[0] === null ? null : Math.round(topMargins[0]!) };

  const n = sum(bottoms);
  if (n === 0) return undefined;
  const rate = sum(tops) / n;
  if (!allPresent(topMargins) || !allPresent(bottomMargins)) return { v: round4(rate), m: null, n };
  const own = rootOfSquares(topMargins) ** 2;
  const shared = (rate * rootOfSquares(bottomMargins)) ** 2;
  // The Census rule for a proportion: subtract, or add when subtracting would go below zero.
  const under = own >= shared ? own - shared : own + shared;
  return { v: round4(rate), m: round4(Math.sqrt(under) / n), n };
}

function parseArtifact(artifact: RawArtifact): NormalizedRecord[] {
  const survey = YEARS.find((y) => artifact.url === address(y.year));
  if (!survey) throw new Error("an answer from an address this connector did not ask");
  const { year, group, period } = survey;
  const { table, rows } = readTable(artifact);
  const recipes = RECIPES.filter((r) => r.table === table && isCompared(r.measureId, group));
  return rows.flatMap((cells) => {
    const placeId = cells.get("county") ?? (cells.get("state") === "55" ? "state" : "");
    return recipes.map((r) => {
      const value = figure(cells, r);
      return {
        placeId, measureId: r.measureId, values: value ? { [group]: value } : {}, period, year,
        source: { id: ACS_CORE_ID, table, url: artifact.url },
      };
    });
  });
}

function problemsIn(ds: Dataset, record: NormalizedRecord): string[] {
  const { placeId, measureId, values, period, source } = record;
  const measure = ds.measureById.get(measureId);
  const problems: string[] = [];
  if (!ds.placeById.has(placeId)) problems.push("unknown place");
  if (measure?.sourceId !== ACS_CORE_ID) problems.push(`unknown measure for ${ACS_CORE_ID}`);
  if (!period) problems.push("no period");
  if (!source.url || source.url.includes("?")) problems.push("source url is missing or holds a query");
  for (const { v, m, n } of Object.values(values)) {
    if (measure?.unit === "usd" ? !(v > 0) : !(v >= 0 && v <= 1)) {
      problems.push(measure?.unit === "usd" ? `income ${v} is not above 0` : `rate ${v} is not between 0 and 1`);
    }
    if (m !== null && !(m >= 0)) problems.push(`margin ${m} is below 0`);
    if (n !== undefined && !(n >= 0)) problems.push(`base ${n} is below 0`);
  }
  return problems.map((problem) => `${placeId} ${measureId} ${record.year}: ${problem}`);
}

export function createAcsConnector({ fetcher, dataset, retryPauseMs = 5_000 }: Options = {}): SourceConnector {
  let loaded: Dataset | undefined;
  const data = dataset ?? (() => (loaded ??= loadDataset()));
  return {
    id: ID,
    sourceIds: [ACS_CORE_ID],
    mode: "bulk",
    schedule: "annual",
    async fetch(ctx) {
      if (!ctx.apiKey) throw new Error("The Census key is missing: set CENSUS_API_KEY.");
      assertPeriods(data().bwdp.meta);
      return fetchAll(ctx, retryPauseMs, fetcher);
    },
    async parse(artifact) {
      return parseArtifact(artifact);
    },
    validate(records): ValidationReport {
      const problems = records.flatMap((record) => problemsIn(data(), record));
      return { ok: problems.length === 0, problems };
    },
  };
}

export const acsConnector: SourceConnector = createAcsConnector();
