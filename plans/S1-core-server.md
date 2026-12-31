# S1 Core Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working MCP server that answers questions about Black Wisconsin from the copied site data through 13 tools, in plain text that stands alone and in a structured form for later views, over both stdio and HTTP.

**Architecture:** Three layers. `src/data` loads and freezes the three files from S0. `src/core` holds the arithmetic and lookups as pure functions with no MCP in them. `src/server` wraps each core function as a tool that returns a text answer plus an Envelope (the structured twin), and exposes them over stdio or a stateless HTTP endpoint. Nothing in S1 calls the network.

**Tech Stack:** Node 22, TypeScript, zod >= 4.2, `@modelcontextprotocol/server` 2.x, `@modelcontextprotocol/node` 2.x, `@modelcontextprotocol/express` 2.x, `@modelcontextprotocol/client` 2.x (tests only), express, cors, vitest.

**Spec:** `docs/TECH_SPEC.md` sections 5, 7, 8, 10, 11, 12, 13; `docs/PRD.md` sections 8 and 9; `docs/DESIGN_NOTES.md` (wins where they differ). Depends on `plans/S0-data-copy.md` being complete. Linear project `bwdp-mcp` (P-MOO-47), milestone **S1 Core server**, issues MOO-1001 to MOO-1017.

## What S0 delivered that this plan must follow

- [ ] Source record types and schemas (`SourcesFile`, `SourceRecord`, `LibraryEntry`)
  import from `src/data/source-schema.ts`. `Bwdp` and `BuildFile` stay in
  `src/data/schema.ts`.
- [ ] The national figure `us` is not in the group schema. That schema is `SiteGroup` in
  `src/data/site-schema.ts`, which is strict (rejects unknown keys) and describes the
  site's input. Add `us` in the loaded-data type, after validation.
- [ ] Re-export `UNOFFICIAL` from `src/data/schema.ts`. Do not retype the sentence.
- [ ] A published figure's source is the row's `sourceId`. `p:babies-born-at-a-low-weight`
  and `p:infant-deaths-per-1-000-live-births` use different sources for the state row
  and the county rows.
- [ ] 583 of 2,645 place values are `q: low` placeholders (value 0, no margin, all Black
  residents). Withhold them. Say "not published for this place". Never print 0, and do
  not say "too few cases": the data does not say why.
- [ ] Units: the ten measures hold rates as fractions (0.2727 is 27.27%) and income in
  dollars. Published figures hold display numbers (19.5 is 19.5%).
- [ ] Rows under `tables` have no unit. Do not add `%` or `$` without confirming it
  against the site.
- [ ] Cite-only is three sources. A row with no figure reads `See source`.
- [ ] The faith topic's note says "Here are churches..., and national figures...". Both
  sets of figures are now withheld. Do not show that note as if numbers follow.
- [ ] Cite-only records store a `lastIngested` date. Output must read `not copied`.
- [ ] Date fields are `siteBuilt`, `copiedAt`, `lastIngested`.
- [ ] S4 note: the Census Bureau's data service now refuses requests without a key.

## Global Constraints

- Never estimate, extrapolate, or forecast. Numbers come only from data/bwdp.json or live connectors.
- Every tool returns `content[0].text` with the full answer AND `structuredContent` in the Envelope shape, with source, period, and last-ingested date on every value.
- Claude Code does not render MCP Apps. Text output must stand alone.
- SDK line is 2.x only. Never import `@modelcontextprotocol/sdk`. Before first use of any SDK call, look it up with Context7 and say which library id and version was checked.
- Tool `inputSchema` is a `z.object({...})`, not a raw shape.
- No `_meta.ui.resourceUri` on any tool in S1 (views arrive in S3).
- Every tool is annotated `{ readOnlyHint: true, openWorldHint: true, idempotentHint: true }`.
- Tool names and argument names in this plan are frozen once the server is public.
- No network calls anywhere in `src/` in S1. `search_clinical_trials` reads the copied data.
- Date wording: a value's date is "copied from the site on <date>". Never "verified" or "checked".
- The server says, in `instructions`, in `list_catalog` output and in the README: `Unofficial experiment by Tarik Moody. Data from the Black Wisconsin Data Project. Not operated by the Fields Institute.`
- Wording: "Black residents", "Black Wisconsin", "Black-owned businesses". Program results end with "Always confirm details with the program."
- Source-derived free text (program descriptions, notes, library descriptions) is cleaned and prefixed `[source-data] ` in the Envelope.
- `pnpm check` passes at the end of every task. Commits end with the Linear issue id.
- Immutable style. Files under 400 lines. One tool per file.

## Calls made in this plan that differ from the spec (Claude's calls, for Tarik to overrule)

1. **Best county needs `q === "ok"`**, not `q != "low"`. The site's own code uses `ok`, and the looser rule names a different best county on 7 of the 10 measures (measured). CLAUDE.md is updated in Task 9.
2. **A value marked `low` is returned as `value: null`** with display `Not available (too few cases)`. The spec says to return the number; the site says do not show it.
3. **A change with no margin of error in either period is "not tested"** (`significant: null`), not "a real change". This affects home-loan denial and all 501 published figures. The site treats a missing margin as zero.
4. **Envelope `unit` gains `percent`, `usd_millions` and `number`** for published figures, which are stored in display units (19.5 means 19.5%). They are shown exactly as stored, never re-rounded.
5. **`search_clinical_trials` has no `status` argument and returns no distance.** The copied data holds open studies only, with a city per site.
6. **`compare_counties` `limit` caps at 72**, and excluded counties are listed after ranked ones with the reason.
7. **Golden questions run as plain tests** (tool call in, expected values out). No model is involved in S1.

## Review Focus

1. A county typed loosely ("milwaukee", "Milwaukee Co.", "55079"). Expected: resolves to `079`.
2. A measure that exists but has no figure for that place. Expected: a plain "No figure is published for X in Y", not an error and not a blank table.
3. A forecast request reaching a tool ("target 2030"). Expected: no tool accepts a year or a target rate; the gap text says "It is not a forecast."
4. Text from a source that contains markup or instructions. Expected: tags stripped, capped at 2,000 characters, prefixed `[source-data] `.
5. A burst of requests from one address. Expected: request 61 within a minute gets HTTP 429 with `retryAfter`.

Tests: Task 2, Task 7, Task 10, Task 4, Task 16.

## File Structure

| File | Responsibility |
|---|---|
| `src/data/load.ts` | Read, validate, merge nation into state, index, freeze |
| `src/data/catalog.ts` | Turn user wording into place, measure and topic ids |
| `src/core/format.ts` | Number formatting, identical to the site |
| `src/core/types.ts` | `Envelope`, `EnvelopeValue`, `ToolOutput` |
| `src/core/measures.ts` | Build values with their citations |
| `src/core/change.ts`, `compare.ts`, `gap.ts` | The three calculations |
| `src/core/programs.ts`, `sources.ts`, `trials.ts`, `brief.ts` | Lookups |
| `src/server/envelope.ts` | Envelope base, text helpers, error output, text cleaning |
| `src/server/tools/<tool>.ts` | One tool each: `meta`, `inputSchema`, `run(ds, input)` |
| `src/server/tools/index.ts` | `TOOLS` list |
| `src/server/createServer.ts`, `prompts.ts`, `resources.ts` | MCP registration |
| `src/server/http.ts`, `src/main.ts` | HTTP app and entry point |
| `tests/helpers/ds.ts` | `export const ds = loadDataset()` |

Shared types, defined in Task 4 and used by every later task:

```ts
export type Unit = "rate" | "usd" | "count" | "percent" | "usd_millions" | "number";
export type Group = "black" | "prior" | "all" | "hispanic" | "asian" | "white" | "us";
export type EnvelopeValue = {
  placeId: string; placeName: string; measureId: string; measureTitle: string; group: Group;
  value: number | null; unit: Unit; display: string;
  margin: number | null; reliability: "ok" | "care" | "low"; base: number | null;
  source: { id: string; name: string; url: string; table?: string; period: string;
            lastIngested: string; ingestKind: "site-copy" | "connector" };
};
export type Envelope = {
  view: "brief" | "county-compare" | "find-help" | "gap-calculator" | "sources" | "none";
  query: Record<string, unknown>; headline: string; values: EnvelopeValue[];
  change?: { delta: number; deltaDisplay: string; combinedMargin: number | null; significant: boolean | null; verdict: string };
  rankings?: Array<{ rank: number | null; placeId: string; placeName: string; display: string; value: number | null;
                     margin: number | null; reliability: string; base: number | null; excludedReason?: string }>;
  targets?: Array<{ label: string; display: string; estimate: number | null; estimateDisplay: string; alreadyThere: boolean }>;
  programs?: Array<{ area: string; need: string; name: string; link: string; whatItDoes: string; whoCanUse: string; cost: string; checked: string }>;
  sources?: Array<Record<string, unknown>>;
  tables?: Array<{ title: string; heads: string[]; rows: string[][]; note?: string; sources?: Array<{ t: string; u: string }> }>;
  studies?: Array<{ nctId: string; title: string; conditions: string[]; url: string; sites: Array<{ name: string; city: string }> }>;
  caveats: string[];
  dataStatus: { buildId: string; siteBuilt: string; copiedAt: string; stale: string[] };
  unofficial: string;
  isForecast: false;
};
export type ToolOutput = { text: string; envelope: Envelope; isError?: boolean };
```

---

### Task 1: Load and freeze the data

S0 note: import `SourcesFile` from `src/data/source-schema.ts`. A published measure's `sourceId` is not reliable for two ids; use the row's.

**Linear:** MOO-1001

**Files:** Create `src/data/load.ts`, `tests/helpers/ds.ts`. Test `tests/data/load.test.ts`.

**Interfaces:**
- Consumes: `Bwdp`, `SourcesFile`, `BuildFile` from `src/data/schema.ts`.
- Produces: `loadDataset(dir?: string): Dataset` (default `data`), and

```ts
export type PublishedMeasure = { id: string; t: string; area: string; unit: "%" | "" | "$" | "$M"; better: "high" | "low" | ""; sourceId: string };
export type Dataset = Readonly<{
  bwdp: Bwdp; sources: SourcesFile; build: BuildFile;
  placeById: ReadonlyMap<string, Place>; measureById: ReadonlyMap<string, Measure>;
  publishedById: ReadonlyMap<string, readonly PublishedRow[]>;   // "p:slug" -> rows for every place
  publishedMeasures: readonly PublishedMeasure[];                 // 81
  topicById: ReadonlyMap<string, Topic>;
  trackedById: ReadonlyMap<string, SourceRecord>; libraryById: ReadonlyMap<string, LibraryEntry>;
}>;
```

- [ ] **Step 1: Write the failing tests**

```ts
test("loads and indexes", () => {
  expect([ds.placeById.size, ds.measureById.size, ds.publishedMeasures.length, ds.trackedById.size, ds.libraryById.size])
    .toEqual([73, 10, 81, 47, 278]);
});
test("merges the national Black figure into the state record", () => {
  expect(ds.placeById.get("state")!.m.poverty!.us).toMatchObject({ v: 0.2117, q: "ok" });
  expect(ds.placeById.get("state")!.m.denial!.us ?? null).toBeNull();
  expect(ds.placeById.get("079")!.m.poverty!.us ?? null).toBeNull();
});
test("is deeply frozen", () => {
  expect(Object.isFrozen(ds.bwdp.places[0]!.m.own!.b)).toBe(true);
});
test("refuses invalid data", () => {
  expect(() => loadDataset("tests/fixtures/bad-data")).toThrow(/bwdp\.json/);
});
```

Create `tests/fixtures/bad-data/` with three files holding `{}`.

- [ ] **Step 2: Run** `pnpm vitest run tests/data/load.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Add `us` as nullable-optional to the place group schema. Merging builds new objects before freezing; the parsed input is not mutated.
- [ ] **Step 4: Run** again. Expected: 4 passed.
- [ ] **Step 5: Commit** `feat(data): load, index and freeze the dataset (MOO-1001)`.

---

### Task 2: Understand what the user typed

**Linear:** MOO-1002

**Files:** Create `src/data/catalog.ts`. Test `tests/data/catalog.test.ts`.

**Interfaces:**
- Produces:

```ts
export type Resolved<T> = { ok: true; value: T } | { ok: false; input: string; candidates: string[] };
export type MeasureRef = { kind: "place" | "published"; id: string; title: string; area: string;
                           better: "high" | "low" | ""; unit: Unit; sourceId: string };
export function resolvePlace(ds: Dataset, input: string): Resolved<Place>;
export function resolvePlaces(ds: Dataset, inputs: string[]): Resolved<Place[]>;  // expands "all_counties" to the 72 counties
export function resolveMeasure(ds: Dataset, input: string): Resolved<MeasureRef>;
export function resolveTopic(ds: Dataset, input: string): Resolved<Topic>;
export function allMeasures(ds: Dataset): MeasureRef[];   // 91
```

Rules, in order: exact id; case-insensitive exact name or title; place only: `wisconsin`, `wi`, `statewide` mean `state`, a 5-digit code starting `55` drops the `55`, a trailing `county`, `co.` or `co` is optional; then a unique case-insensitive substring. No match, or more than one substring match: `ok: false` with up to 5 candidates (substring matches first, then names sharing the first three letters). Unit mapping for published: `%` to `percent`, `$` to `usd`, `$M` to `usd_millions`, `""` to `number`.

- [ ] **Step 1: Write the failing tests**

```ts
test.each(["079", "Milwaukee County", "milwaukee", "Milwaukee Co.", "55079"])("%s is Milwaukee County", (s) => {
  const r = resolvePlace(ds, s); expect(r.ok && r.value.id).toBe("079");
});
test.each(["state", "Wisconsin", "WI", "statewide"])("%s is the state", (s) => {
  const r = resolvePlace(ds, s); expect(r.ok && r.value.id).toBe("state");
});
test("unknown place offers candidates", () => {
  const r = resolvePlace(ds, "Milwakee");
  expect(r.ok).toBe(false); if (!r.ok) expect(r.candidates).toContain("Milwaukee County");
});
test("all_counties expands to 72", () => {
  const r = resolvePlaces(ds, ["all_counties"]); expect(r.ok && r.value.length).toBe(72);
});
test("measure by id and by title", () => {
  const a = resolveMeasure(ds, "own"); const b = resolveMeasure(ds, "homeownership rate");
  expect(a.ok && a.value).toMatchObject({ kind: "place", id: "own", unit: "rate", sourceId: "acs-core" });
  expect(b.ok && b.value.id).toBe("own");
});
test("published measure by title", () => {
  const r = resolveMeasure(ds, "Third graders who read at grade level");
  expect(r.ok && r.value).toMatchObject({ kind: "published", id: "p:third-graders-who-read-at-grade-level", unit: "percent" });
});
test("ambiguous wording is not guessed", () => {
  const r = resolveMeasure(ds, "poverty");            // exact id wins
  expect(r.ok && r.value.id).toBe("poverty");
  expect(resolveMeasure(ds, "rate").ok).toBe(false);  // many titles contain "rate"
});
test("91 measures in all", () => { expect(allMeasures(ds)).toHaveLength(91); });
test("topic by id or title", () => {
  expect(resolveTopic(ds, "Housing").ok).toBe(true); expect(resolveTopic(ds, "nope").ok).toBe(false);
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/data/catalog.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** again. Expected: all pass.
- [ ] **Step 5: Commit** `feat(data): resolve places, measures and topics from user wording (MOO-1002)`.

---

### Task 3: Number formatting

S0 note: `NOT_AVAILABLE` must read "Not published for this place", not "too few cases".

**Linear:** MOO-1003

**Files:** Create `src/core/format.ts`. Test `tests/core/format.test.ts`.

**Interfaces:** `pct(v: number): string`, `num(n: number): string`, `usd(n: number): string`, `points(delta: number): string`, `formatValue(v: number | null, unit: Unit): string`, `NOT_AVAILABLE = "Not available (too few cases)"`, `NO_FIGURE = "No figure published"`.

The site's own code: `num = n => Math.round(n).toLocaleString('en-US')`, `pct = n => (n*100).toFixed(1)+'%'`.

- [ ] **Step 1: Write the failing tests**

```ts
test("site formatters", () => {
  expect(pct(0.2727)).toBe("27.3%"); expect(pct(0.219)).toBe("21.9%");
  expect(num(60899.6)).toBe("60,900"); expect(usd(43296)).toBe("$43,296");
});
test("points keep the sign and one decimal", () => {
  expect(points(0.018)).toBe("+1.8 points"); expect(points(-0.04)).toBe("-4.0 points");
});
test("published units are shown as stored", () => {
  expect(formatValue(19.5, "percent")).toBe("19.5%"); expect(formatValue(51, "percent")).toBe("51%");
  expect(formatValue(2281, "usd_millions")).toBe("$2,281 million"); expect(formatValue(46.6, "number")).toBe("46.6");
  expect(formatValue(3015, "number")).toBe("3,015"); expect(formatValue(null, "rate")).toBe(NO_FIGURE);
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/core/format.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** For `number`, `percent`: `toLocaleString("en-US", { maximumFractionDigits: 20 })`. `points` takes a rate difference (0.018) and multiplies by 100.
- [ ] **Step 4: Run** again. Expected: 3 passed.
- [ ] **Step 5: Commit** `feat(core): number formatting that matches the site (MOO-1003)`.

---

### Task 4: Envelope and text helpers

S0 note: re-export `UNOFFICIAL` from `src/data/schema.ts` instead of declaring it again.

**Linear:** MOO-1004

**Files:** Create `src/core/types.ts` (the block above, verbatim), `src/server/envelope.ts`. Test `tests/server/envelope.test.ts`. Modify `docs/TECH_SPEC.md` section 7.3 to match `types.ts`.

**Interfaces:**

```ts
export const UNOFFICIAL: string;                                  // the exact sentence
export function baseEnvelope(ds: Dataset, view: Envelope["view"], query: Record<string, unknown>): Envelope;
export function cleanSourceText(s: string): string;
export function sourceLines(values: EnvelopeValue[]): string[];   // one line per distinct source+period
export function dataLine(ds: Dataset): string;
export function mdTable(heads: string[], rows: string[][]): string;
export function errorOutput(ds: Dataset, query: Record<string, unknown>, message: string, candidates?: string[]): ToolOutput;
export function toToolResult(out: ToolOutput): { content: [{ type: "text"; text: string }]; structuredContent: Envelope; isError?: boolean };
```

- `baseEnvelope` returns `values: []`, `caveats: []`, `headline: ""`, `isForecast: false`, `unofficial: UNOFFICIAL`, `dataStatus` from `ds.build` with `stale: []`.
- `sourceLines` format: `Source: <name>, <period>[, table <table>]. <url> (copied from the site on <YYYY-MM-DD>)`.
- `dataLine`: `Data: site build <siteBuilt>, copied from the site on <YYYY-MM-DD>. <UNOFFICIAL>`
- `errorOutput` text: the message, then `Did you mean: a, b, c?` when candidates exist, then `Call list_catalog to see valid ids.`; `isError: true`; `envelope.headline` is the message.

- [ ] **Step 1: Write the failing tests**

```ts
test("cleanSourceText strips markup and control characters, caps length, adds the prefix", () => {
  expect(cleanSourceText("Loans <b>now</b>\u0007 <script>x()</script>ok")).toBe("[source-data] Loans now ok");
  expect(cleanSourceText("a".repeat(3000)).length).toBe("[source-data] ".length + 2000);
});
test("base envelope is never a forecast and says it is unofficial", () => {
  const e = baseEnvelope(ds, "none", { a: 1 });
  expect(e.isForecast).toBe(false); expect(e.unofficial).toMatch(/^Unofficial experiment by Tarik Moody\./);
  expect(e.dataStatus.buildId).toBe(ds.build.buildId);
});
test("error output offers candidates and points at list_catalog", () => {
  const o = errorOutput(ds, {}, 'Unknown place "Milwakee".', ["Milwaukee County"]);
  expect(o.isError).toBe(true);
  expect(o.text).toBe('Unknown place "Milwakee".\nDid you mean: Milwaukee County?\nCall list_catalog to see valid ids.');
});
test("data line uses honest wording", () => {
  expect(dataLine(ds)).toMatch(/copied from the site on \d{4}-\d{2}-\d{2}/);
  expect(dataLine(ds)).not.toMatch(/verified|checked/i);
});
test("mdTable", () => {
  expect(mdTable(["A", "B"], [["1", "2"]])).toBe("| A | B |\n|---|---|\n| 1 | 2 |");
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/server/envelope.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `cleanSourceText` removes `<script>...</script>` and `<style>...</style>` with their contents, then any remaining tags, then characters below U+0020 except newline, collapses runs of spaces, trims, cuts to 2,000.
- [ ] **Step 4: Run** again. Expected: 5 passed.
- [ ] **Step 5: Commit** `feat(server): envelope base and text helpers (MOO-1004)`.

---

### Task 5: Values with their citations

S0 note: take a published figure's `source.id` from the row's `sourceId`, not from the measure ref.

**Linear:** MOO-1005

**Files:** Create `src/core/measures.ts`. Test `tests/core/measures.test.ts`.

**Interfaces:**

```ts
export const ALL_GROUPS: Group[];   // black, prior, all, hispanic, asian, white, us
export function valuesFor(ds: Dataset, place: Place, m: MeasureRef, groups?: Group[]): EnvelopeValue[];
```

Group to storage key: black `b`, prior `pb`, all `all`, hispanic `h`, asian `a`, white `w`, us `us`. A group with no stored figure is skipped (no entry), so an empty result means nothing is published.

Place measures (`kind: "place"`): `unit` from the measure; `margin` is `m`; `base` is `n ?? null`; `reliability` is `q`; when `q === "low"` or `v === null`: `value: null`, `display: NOT_AVAILABLE`. Citation:
- ACS: `name` from `ds.trackedById.get("acs-core").name`; `table` from the measure; `period` is `meta.period`, or `meta.prior` for group `prior`; `url` is `https://data.census.gov/table/ACSDT5Y<year>.<table>?g=<geo>` with `year` = `meta.year` (minus 5 for `prior`) and `geo` = `040XX00US55` for the state, `050XX00US55<fips>` for a county. For group `us` the geo is `010XX00US`.
- HMDA: `name` from tracked `hmda`; `url` `https://ffiec.cfpb.gov/data-browser/`; `period` `String(meta.loans)`, or `String(meta.loans_prior)` for `prior`; no `table`.

Published (`kind: "published"`): find the row for this place in `ds.publishedById`; none means `[]`. `value` is the stored number; `unit` from the ref; `margin` and `base` null; `reliability` is the row's `q`; `period` is `year`, or `pyear` for `prior`; **`source.name` is the row's `src` and `source.url` is the row's `u`** (the registry id is `sourceId`). 

Every `source.lastIngested` is `ds.build.copiedAt` and `ingestKind` is `site-copy`.

- [ ] **Step 1: Write the failing tests**

```ts
const state = ds.placeById.get("state")!, mke = ds.placeById.get("079")!;
const ref = (s: string) => { const r = resolveMeasure(ds, s); if (!r.ok) throw new Error(s); return r.value; };

test("homeownership, state, Black residents", () => {
  const v = valuesFor(ds, state, ref("own"), ["black"])[0]!;
  expect(v).toMatchObject({ value: 0.2727, display: "27.3%", unit: "rate", reliability: "ok", group: "black" });
  expect(v.source).toMatchObject({ id: "acs-core", table: "B25003B", period: "2020-2024",
    url: "https://data.census.gov/table/ACSDT5Y2024.B25003B?g=040XX00US55", ingestKind: "site-copy" });
});
test("prior period cites the prior table year", () => {
  const v = valuesFor(ds, state, ref("own"), ["prior"])[0]!;
  expect(v.display).toBe("25.5%"); expect(v.source.period).toBe("2015-2019"); expect(v.source.url).toContain("ACSDT5Y2019.B25003B");
});
test("county geography in the link", () => {
  expect(valuesFor(ds, mke, ref("own"), ["black"])[0]!.source.url).toContain("g=050XX00US55079");
});
test("income is dollars", () => {
  expect(valuesFor(ds, state, ref("income"), ["black"])[0]!.display).toBe("$43,296");
});
test("home-loan denial cites HMDA with no margin", () => {
  const [now, prior] = valuesFor(ds, state, ref("denial"), ["black", "prior"]);
  expect([now!.display, prior!.display]).toEqual(["36.8%", "28.5%"]);
  expect(now!).toMatchObject({ margin: null, base: 6209 }); expect(now!.source).toMatchObject({ id: "hmda", period: "2025" });
  expect(prior!.source.period).toBe("2020");
});
test("groups with no figure are skipped", () => {
  expect(valuesFor(ds, state, ref("denial"), ["all", "hispanic"])).toEqual([]);
});
test("a low-reliability value is withheld", () => {
  const place = ds.bwdp.places.find((p) => Object.values(p.m).some((g) => g.b.q === "low"))!;
  const mid = Object.entries(place.m).find(([, g]) => g.b.q === "low")![0];
  const v = valuesFor(ds, place, ref(mid), ["black"])[0]!;
  expect(v).toMatchObject({ value: null, display: NOT_AVAILABLE, reliability: "low" });
});
test("published figure cites the row's own source", () => {
  const v = valuesFor(ds, mke, ref("p:third-graders-who-read-at-grade-level"), ["black", "white"]);
  expect(v.map((x) => x.display)).toEqual(["17.8%", "67.4%"]);
  expect(v[0]!.source).toMatchObject({ name: "Wisconsin Department of Public Instruction, WISEdash data files",
    url: "https://dpi.wi.gov/wisedash/public/download-files/year", period: "2025-26", id: "dpi-wisedash" });
});
test("published figure for a place without one", () => {
  expect(valuesFor(ds, ds.placeById.get("001")!, ref("p:third-graders-who-read-at-grade-level"))).toEqual([]);
});
```

If no place has a `low` value in the data, that test must fail loudly (`expect(place).toBeDefined()`), not pass silently; then replace it with a hand-built place object.

- [ ] **Step 2: Run** `pnpm vitest run tests/core/measures.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** again. Expected: 9 passed. If `001` has a reading figure, pick any county id absent from that measure's rows.
- [ ] **Step 5: Commit** `feat(core): values with citations for Census, home-loan and published figures (MOO-1005)`.

---

### Task 6: Server skeleton and `list_catalog`

**Linear:** MOO-1006

**Files:** Create `src/server/tools/list-catalog.ts`, `src/server/tools/index.ts`, `src/server/createServer.ts`. Test `tests/tools/list-catalog.test.ts`, `tests/server/create-server.test.ts`. Modify `package.json`.

**Interfaces:**

```ts
export type ToolDef<S extends z.ZodObject> = {
  name: string; title: string; description: string; inputSchema: S;
  run: (ds: Dataset, input: z.infer<S>) => ToolOutput;
};
export const TOOLS: ToolDef<any>[];                        // grows by one per tool task
export const ANNOTATIONS = { readOnlyHint: true, openWorldHint: true, idempotentHint: true } as const;
export function createServer(ds: Dataset): McpServer;
export const INSTRUCTIONS: string;
```

`createServer` registers every entry of `TOOLS` with `registerTool(name, { title, description, inputSchema, annotations: ANNOTATIONS }, handler)`, where the handler is `(input) => toToolResult(run(ds, input))` wrapped so that a thrown error becomes `errorOutput(...)` with the message `Something went wrong inside the server. Try list_catalog.` and the real error goes to `console.error`. Server identity per TECH_SPEC 7.2 (`name: "bwdp"`, `title: "Black Wisconsin Data"`, `version` from `package.json`); omit `icons` (S3). `INSTRUCTIONS` is the TECH_SPEC 7.2 paragraph followed by a space and `UNOFFICIAL`.

`list_catalog`: title `List topics, measures and places`. Description first sentence: `Lists every topic, measure and place this server can answer about, with the ids the other tools accept.` Input `{ topics?: string[] }`. Output envelope `view: "none"`, plus `tables` with three tables (Topics: id, title, measures; Measures: id, title, topic, unit, higher or lower is better, source id; Places: id, name, Black residents) and `query.counts = { topics: 21, measures: 91, places: 73, trackedSources: 47, library: 278 }`. With `topics`, measures are filtered to those topics; an unknown topic is an `errorOutput`. Text: headline `21 topics, 91 measures, 73 places (Wisconsin and its 72 counties).`, the three tables, then `dataLine`.

- [ ] **Step 1: Look up** with Context7: `McpServer` constructor options and `registerTool` signature in `@modelcontextprotocol/server` 2.x. Record library id and version in the commit body.
- [ ] **Step 2: Install** with `pnpm add -E @modelcontextprotocol/server @modelcontextprotocol/node @modelcontextprotocol/express express cors` and `pnpm add -DE @modelcontextprotocol/client @types/express @types/cors`. Confirm `pnpm ls --depth 0 | grep modelcontextprotocol` shows only 2.x and no `sdk` package.
- [ ] **Step 3: Write the failing tests**

```ts
test("catalog counts and the unofficial line", () => {
  const o = listCatalog.run(ds, {});
  expect(o.text.split("\n")[0]).toBe("21 topics, 91 measures, 73 places (Wisconsin and its 72 counties).");
  expect(o.text).toContain("Unofficial experiment by Tarik Moody.");
  expect(o.envelope.query.counts).toEqual({ topics: 21, measures: 91, places: 73, trackedSources: 47, library: 278 });
  expect(o.text).toContain("| own | Homeownership rate |");
});
test("filter by topic", () => {
  const o = listCatalog.run(ds, { topics: ["housing"] });
  expect(o.envelope.tables![1]!.rows.every((r) => r[2] === "housing")).toBe(true);
});
test("unknown topic is an error with a hint", () => {
  expect(listCatalog.run(ds, { topics: ["nope"] })).toMatchObject({ isError: true });
});
test("createServer builds", () => { expect(() => createServer(ds)).not.toThrow(); });
test("every tool is well formed", () => {
  for (const t of TOOLS) {
    expect(t.name).toMatch(/^[a-z_]+$/); expect(t.title.length).toBeGreaterThan(3);
    expect(t.description.split(". ")[0]!.length).toBeGreaterThan(20);
  }
});
```

- [ ] **Step 4: Run** `pnpm vitest run tests/tools/list-catalog.test.ts tests/server/create-server.test.ts`. Expected: FAIL.
- [ ] **Step 5: Implement.**
- [ ] **Step 6: Run** again, then `pnpm check`. Expected: pass.
- [ ] **Step 7: Commit** `feat(server): server skeleton and list_catalog tool (MOO-1006)`.

---

### Task 7: `get_measure`

S0 note: the Reliability column says `not published` for withheld values.

**Linear:** MOO-1007

**Files:** Create `src/server/tools/get-measure.ts`; add to `TOOLS`. Test `tests/tools/get-measure.test.ts`.

**Interfaces:** Input `z.object({ measures: z.array(z.string()).min(1).max(5), places: z.array(z.string()).min(1).max(5), groups: z.array(z.enum([...])).optional() })`. Title `Get a measure`. Description first sentence: `Returns the published figure for up to five measures in up to five places, for Black residents and comparison groups, with margin of error, reliability and source.` The description also says `places` accepts `"all_counties"`.

Output: `view: "brief"`; `values` from `valuesFor` for each place and measure; unresolved name returns `errorOutput`. `headline` describes the first Black-resident value: `<measureTitle> for Black residents in <placeName>: <display> (<period>).` Text: headline; a table `Place | Measure | Group | Figure | Margin | Base | Reliability | Period`; a line `No figure is published for <measure> in <place>.` for each pair with no values; `sourceLines`; caveats; `dataLine`. Margin column: `pct(margin)` for rates, `usd` for dollars, `not published` when null. Reliability column: `ok`, `use with caution`, `not available`. Caveat added when any value is `care`: `Figures marked "use with caution" have wide margins of error.`

- [ ] **Step 1: Write the failing tests**

```ts
test("homeownership statewide and Milwaukee", () => {
  const o = getMeasure.run(ds, { measures: ["own"], places: ["state", "079"] });
  expect(o.text.split("\n")[0]).toBe("Homeownership rate for Black residents in Wisconsin: 27.3% (2020-2024).");
  const pick = (p: string, g: string) => o.envelope.values.find((v) => v.placeId === p && v.group === g)!.display;
  expect([pick("state", "black"), pick("state", "prior"), pick("state", "white"), pick("079", "black")])
    .toEqual(["27.3%", "25.5%", "72.7%", "27.9%"]);
  expect(o.text).toContain("Source: Census Bureau, American Community Survey, 2020-2024, table B25003B.");
});
test("every value carries source, period and copy date", () => {
  const o = getMeasure.run(ds, { measures: ["own", "denial", "p:third-graders-who-read-at-grade-level"], places: ["state"] });
  for (const v of o.envelope.values) {
    expect(v.source.url).toMatch(/^https?:\/\//); expect(v.source.period).not.toBe(""); expect(v.source.lastIngested).toBe(ds.build.copiedAt);
  }
});
test("no figure for this place is said plainly", () => {
  const o = getMeasure.run(ds, { measures: ["p:third-graders-who-read-at-grade-level"], places: ["001"] });
  expect(o.isError).toBeUndefined(); expect(o.text).toContain("No figure is published for Third graders who read at grade level in");
});
test("unknown measure", () => {
  expect(getMeasure.run(ds, { measures: ["homeownershp"], places: ["state"] }).isError).toBe(true);
});
test("groups filter", () => {
  const o = getMeasure.run(ds, { measures: ["own"], places: ["state"], groups: ["black"] });
  expect(o.envelope.values).toHaveLength(1);
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/tools/get-measure.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** again. Expected: 5 passed.
- [ ] **Step 5: Commit** `feat(server): get_measure tool (MOO-1007)`.

---

### Task 8: `explain_change`

S0 note: for a withheld value, say "The figure is not published for this place, so no change can be shown."

**Linear:** MOO-1008

**Files:** Create `src/core/change.ts`, `src/server/tools/explain-change.ts`. Test `tests/core/change.test.ts`, `tests/tools/explain-change.test.ts`.

**Interfaces:**

```ts
export function testChange(now: { v: number; m: number | null }, prior: { v: number; m: number | null }):
  { delta: number; combinedMargin: number | null; significant: boolean | null };
```

`delta = now.v - prior.v`. Both margins null: `combinedMargin: null`, `significant: null`. Otherwise `combinedMargin = Math.hypot(now.m ?? 0, prior.m ?? 0)` and `significant = Math.abs(delta) > combinedMargin`.

Tool input `{ measure: string, place: string }`. Title `Explain a change over time`. First sentence: `Compares the current and prior published figure for one measure in one place and says whether the difference is larger than the margin of error.` Output `view: "brief"`, `values` (prior then current, Black residents), `change`. Verdicts, exact: significant true `a real change`; false `within the margin of error, so not a reliable change`; null `not tested, because the source gives no margin of error`. `deltaDisplay`: `points(delta)` for rates; for `percent` `<signed one-decimal> points`; `usd` signed dollars; otherwise the signed number. Headline: `<measureTitle> for Black residents in <place> went from <prior> (<priorPeriod>) to <now> (<period>): <deltaDisplay>, <verdict>.` No prior figure: not an error; headline `<measureTitle> for Black residents in <place> is <now> (<period>). No earlier figure is published, so no change can be shown.` and no `change`. Either value withheld (`low`): same pattern with `The figure is not reliable enough to show, so no change can be shown.`

- [ ] **Step 1: Write the failing tests**

```ts
test("poverty fell and the change is real", () => {
  const s = ds.placeById.get("state")!.m.poverty!;
  const c = testChange(s.b, s.pb!);
  expect(c.delta).toBeCloseTo(-0.040, 3); expect(c.combinedMargin!).toBeCloseTo(0.0144, 3); expect(c.significant).toBe(true);
});
test("unemployment change is inside the margin", () => {
  const s = ds.placeById.get("state")!.m.unemployed!;
  const c = testChange(s.b, s.pb!);
  expect(c.delta).toBeCloseTo(-0.0077, 3); expect(c.combinedMargin!).toBeCloseTo(0.0085, 3); expect(c.significant).toBe(false);
});
test("no margins means not tested", () => {
  expect(testChange({ v: 0.3682, m: null }, { v: 0.2848, m: null })).toMatchObject({ combinedMargin: null, significant: null });
});
test("homeownership headline", () => {
  const o = explainChange.run(ds, { measure: "own", place: "state" });
  expect(o.text.split("\n")[0]).toBe("Homeownership rate for Black residents in Wisconsin went from 25.5% (2015-2019) to 27.3% (2020-2024): +1.8 points, a real change.");
  expect(o.envelope.change).toMatchObject({ significant: true, deltaDisplay: "+1.8 points" });
  expect(o.envelope.change!.combinedMargin!).toBeCloseTo(0.0121, 3);
});
test("home-loan denial is reported but not tested", () => {
  const o = explainChange.run(ds, { measure: "denial", place: "state" });
  expect(o.text.split("\n")[0]).toContain("from 28.5% (2020) to 36.8% (2025): +8.3 points, not tested, because the source gives no margin of error.");
});
test("published figure with a prior year", () => {
  const o = explainChange.run(ds, { measure: "p:third-graders-who-read-at-grade-level", place: "079" });
  expect(o.text.split("\n")[0]).toContain("from 17.1% (2023-24) to 17.8% (2025-26): +0.7 points, not tested");
});
test("no prior figure", () => {
  const row = ds.bwdp.published.find((r) => r.pb === null)!;
  const o = explainChange.run(ds, { measure: row.id, place: row.place });
  expect(o.isError).toBeUndefined(); expect(o.envelope.change).toBeUndefined();
  expect(o.text).toContain("No earlier figure is published, so no change can be shown.");
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/core/change.test.ts tests/tools/explain-change.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Text after the headline: the two-row table, `Combined margin of error: <display>` or `Combined margin of error: not published`, `sourceLines`, `dataLine`.
- [ ] **Step 4: Run** again. Expected: 7 passed.
- [ ] **Step 5: Commit** `feat(server): explain_change tool (MOO-1008)`.

---

### Task 9: `compare_counties`

S0 note: the reason for a `low` row is `not published for this place`, not "too unreliable".

**Linear:** MOO-1009

**Files:** Create `src/core/compare.ts`, `src/server/tools/compare-counties.ts`. Test `tests/core/compare.test.ts`, `tests/tools/compare-counties.test.ts`. Modify `CLAUDE.md` (small-county rule line becomes `best county needs black >= 1000 and q == "ok" (the site's rule)`).

**Interfaces:**

```ts
export function isBetter(a: number, b: number, better: "high" | "low" | ""): boolean;
export function rankCounties(ds: Dataset, m: MeasureRef, opts: { sort?: "asc" | "desc"; minBlack: number; onlyReliable: boolean }): Envelope["rankings"];
export function bestCounty(ds: Dataset, m: MeasureRef): { place: Place; value: EnvelopeValue } | null;
```

`rankCounties` covers the 72 counties. Ranked rows (rank 1..k): Black-resident value exists, is not `low`, `black >= minBlack`, and with `onlyReliable` also `q === "ok"`. Default order is best first using the measure's `better` (`high` means descending); `sort` overrides. Excluded rows follow with `rank: null` and one `excludedReason`, checked in this order: `no figure published`, `estimate too unreliable to show`, `fewer than <minBlack> Black residents` (the number written without a comma), `marked use with caution`. Excluded rows sort by county name. A `low` row has `value: null`.

`bestCounty`: among counties with `black >= 1000` and `q === "ok"`, the best by `better`. Returns null when `better` is `""` or nothing qualifies.

Tool input `{ measure: string, sort?: "asc"|"desc", minBlack?: number (int, min 0, default 1000), onlyReliable?: boolean (default false), limit?: number (int 1..72, default 15), flagUnreliable?: boolean (default true) }`. Title `Compare counties`. First sentence: `Ranks Wisconsin counties on one measure for Black residents, leaving out counties with fewer than 1,000 Black residents unless told otherwise.` Output `view: "county-compare"`; `rankings` cut to `limit` (ranked first); `values` holds the state's Black-resident value. Headline: `<title> for Black residents is <state display> statewide; the <lowest|highest> reliable county figure is <county> at <display>.` using `bestCounty` (omit the second clause when null). Text table: `Rank | County | Figure | Margin | Base | Flag | Note`; flag `*` for `care` when `flagUnreliable`; note is the excluded reason. Then `Source page for each county: <url pattern with the county code>` for Census measures or the row source for published ones, `sourceLines`, caveats (always `Counties with fewer than 1,000 Black residents are not ranked.` when `minBlack >= 1000`; `* Use with caution: wide margin of error.` when any flag is shown), `dataLine`.

- [ ] **Step 1: Write the failing tests**

```ts
const ref = (s: string) => { const r = resolveMeasure(ds, s); if (!r.ok) throw new Error(s); return r.value; };

test("child poverty: Dane is lowest, then Brown (use with caution)", () => {
  const r = rankCounties(ds, ref("childpov"), { minBlack: 1000, onlyReliable: false })!;
  expect(r.slice(0, 2).map((x) => [x.rank, x.placeName, x.display, x.reliability]))
    .toEqual([[1, "Dane County", "21.9%", "ok"], [2, "Brown County", "24.5%", "care"]]);
});
test("only-reliable drops Brown: Dane, then Waukesha", () => {
  const r = rankCounties(ds, ref("childpov"), { minBlack: 1000, onlyReliable: true })!;
  expect(r.slice(0, 2).map((x) => [x.placeName, x.display])).toEqual([["Dane County", "21.9%"], ["Waukesha County", "36.9%"]]);
  expect(r.find((x) => x.placeName === "Brown County")).toMatchObject({ rank: null, excludedReason: "marked use with caution" });
});
test("all 72 counties are accounted for, 17 of them with at least 1,000 Black residents", () => {
  const r = rankCounties(ds, ref("own"), { minBlack: 1000, onlyReliable: false })!;
  expect(r).toHaveLength(72);
  expect(r.filter((x) => x.excludedReason?.startsWith("fewer than 1000")).length).toBeGreaterThanOrEqual(72 - 17);
  expect(ds.bwdp.places.filter((p) => p.id !== "state" && p.black >= 1000)).toHaveLength(17);
});
test("best county uses ok-only estimates, as the site does", () => {
  expect(bestCounty(ds, ref("childpov"))!.place.name).toBe("Dane County");
  expect(bestCounty(ds, ref("bachelors"))!.place.name).toBe("Dane County");     // Ozaukee is higher but marked care
  expect(bestCounty(ds, ref("income"))!.place.name).toBe("Waukesha County");    // La Crosse is higher but marked care
});
test("headline", () => {
  const o = compareCounties.run(ds, { measure: "childpov" });
  expect(o.text.split("\n")[0]).toBe("Child poverty rate for Black residents is 34.5% statewide; the lowest reliable county figure is Dane County at 21.9%.");
  expect(o.text).toContain("Counties with fewer than 1,000 Black residents are not ranked.");
});
test("PRD Case 7: all 72 counties in text, with rate and margin", () => {
  const o = compareCounties.run(ds, { measure: "poverty", limit: 72, minBlack: 0 });
  const rows = o.text.split("\n").filter((l) => /^\| (\d+|-) \| .* County \|/.test(l));
  expect(rows).toHaveLength(72); expect(o.envelope.rankings).toHaveLength(72);
  expect(rows.find((l) => l.includes("Milwaukee County"))).toMatch(/\d+\.\d% \| \d+\.\d% \| [\d,]+ \|/);
  expect(o.text).toContain("https://data.census.gov/table/ACSDT5Y2024.B17001B");
});
test("limit is capped by the schema", () => {
  expect(compareCounties.inputSchema.safeParse({ measure: "own", limit: 73 }).success).toBe(false);
});
```

Use the measure's real title from the data in the headline test (`ds.measureById.get("childpov")!.t`) if it is not "Child poverty rate". Use the real table id for poverty from the data if it is not `B17001B`.

- [ ] **Step 2: Run** `pnpm vitest run tests/core/compare.test.ts tests/tools/compare-counties.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** again. Expected: 7 passed.
- [ ] **Step 5: Show the Case 7 output.** Add `scripts/case7.ts` that loads the dataset, runs the Case 7 call and prints `text`. Run `pnpm tsx scripts/case7.ts | head -20` and paste the output into the Linear issue.
- [ ] **Step 6: Commit** `feat(server): compare_counties tool (MOO-1009)`.

---

### Task 10: `calculate_gap`

**Linear:** MOO-1010

**Files:** Create `src/core/gap.ts`, `src/server/tools/calculate-gap.ts`. Test `tests/core/gap.test.ts`, `tests/tools/calculate-gap.test.ts`.

**Interfaces:**

```ts
export type TargetKey = "best_county" | "state" | "us" | "everyone" | "white";
export function gapTargets(ds: Dataset, place: Place, m: MeasureRef, targets?: TargetKey[]): NonNullable<Envelope["targets"]>;
export const GAP_NOTE = "This shows counts at a point in time. It is not a forecast.";
```

Only place measures with a `better` direction are supported; a published measure returns `errorOutput` saying `calculate_gap works for the 10 Census and home-loan measures. Use get_measure for this one.` Current value is the place's Black-resident figure; if withheld or missing, `errorOutput` with `There is not enough data here for a reliable estimate.` (the site's wording), `isError` unset. Targets in this order: `best_county` (label `Best county: <name>`), `state` (`Black residents statewide`, skipped when the place is the state), `us` (`Black residents nationwide`, from the state record's `us`), `everyone` (`Everyone in <place>`), `white` (`White residents in <place>`). A target with no figure is skipped. `alreadyThere` when the target is not better than the current value. `estimate = Math.round(base * Math.abs(target - current))` where `base` is the Black-resident `n`; when `n` is missing `estimate: null` and `estimateDisplay: "Rate only: no base count is published"`. `estimateDisplay` otherwise `num(estimate)`, or `Already there`. For `income` (unit `usd`) `estimate` is null with `estimateDisplay` = the dollar difference, labelled `gap in median income`.

Tool input `{ measure: string, place: string (default "state"), targets?: TargetKey[] }`. No year, no target rate, no growth argument: the schema is `z.strictObject`. Title `What would it take`. First sentence: `Counts how many more Black residents or households would need to reach a target group's current rate, as a point-in-time figure, never a forecast.` Output `view: "gap-calculator"`, `targets`, `values` (current plus each target figure), caveats `[GAP_NOTE, "Counties with fewer than 1,000 Black residents are not used as the best county."]`. Headline uses the first requested target that is not already there: `<estimateDisplay> more Black <of> in <place> would need <goal wording> for the Black rate (<current>) to match <label lowercased> (<target>).` with `<of>` from the measure's `of` (default `residents`). When every target is already there: `Black residents in <place> are already at or past every comparison rate for <title>.`

- [ ] **Step 1: Write the failing tests**

```ts
const state = ds.placeById.get("state")!;
const ref = (s: string) => { const r = resolveMeasure(ds, s); if (!r.ok) throw new Error(s); return r.value; };
const t = (m: string, k: TargetKey) => gapTargets(ds, state, ref(m), [k])[0]!;

test("homeownership gap to white households is 60,900", () => {
  expect(t("own", "white")).toMatchObject({ estimate: 60900, estimateDisplay: "60,900", alreadyThere: false, display: "72.7%" });
});
test("bachelor's gap to white residents is 38,621", () => {
  expect(t("bachelors", "white")).toMatchObject({ estimate: 38621, display: "34.9%" });
});
test("state target is skipped for the state", () => {
  expect(gapTargets(ds, state, ref("own")).map((x) => x.label)).not.toContain("Black residents statewide");
});
test("a target that is worse is already there", () => {
  const all = gapTargets(ds, ds.placeById.get("025")!, ref("childpov"));
  expect(all.find((x) => x.label.startsWith("Best county"))).toMatchObject({ alreadyThere: true, estimateDisplay: "Already there" });
});
test("tool refuses a forecast-shaped argument", () => {
  expect(calculateGap.inputSchema.safeParse({ measure: "own", place: "state", year: 2030 }).success).toBe(false);
  expect(calculateGap.inputSchema.safeParse({ measure: "own", targetRate: 0.5 }).success).toBe(false);
});
test("text carries the not-a-forecast note and the flag", () => {
  const o = calculateGap.run(ds, { measure: "own", place: "state", targets: ["white"] });
  expect(o.text.split("\n")[0]).toContain("60,900 more Black households in Wisconsin");
  expect(o.text).toContain(GAP_NOTE); expect(o.envelope.isForecast).toBe(false);
});
test("published measure is declined with a pointer", () => {
  const o = calculateGap.run(ds, { measure: "p:third-graders-who-read-at-grade-level", place: "state" });
  expect(o.isError).toBe(true); expect(o.text).toContain("Use get_measure");
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/core/gap.test.ts tests/tools/calculate-gap.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Text: headline, table `Target | Their rate | More Black <of> needed`, `sourceLines`, the two caveats, `dataLine`.
- [ ] **Step 4: Run** again. Expected: 7 passed.
- [ ] **Step 5: Commit** `feat(server): calculate_gap tool (MOO-1010)`.

---

### Task 11: `find_help` and `find_business_support`

**Linear:** MOO-1011

**Files:** Create `src/core/programs.ts`, `src/server/tools/find-help.ts`, `src/server/tools/find-business-support.ts`. Test `tests/tools/programs.test.ts`.

**Interfaces:**

```ts
export function findPrograms(ds: Dataset, f: { area?: string; need?: string }): NonNullable<Envelope["programs"]>;
export const CONFIRM = "Always confirm details with the program.";
```

`findPrograms` maps site keys to camelCase, runs `cleanSourceText` on `whatItDoes`, `whoCanUse` and `cost`, and filters: `area` equals (case-insensitive) the row's `area`; `need` is a case-insensitive substring of the row's `need`. Order as on the site (`row`).

`find_help` input `{ need?: string, area?: string, place?: string }`. Title `Find help`. First sentence: `Lists programs the Black Wisconsin Data Project links to for a need such as health insurance, finding work or buying a home.` `place` is resolved and echoed in `query`; the site's programs are statewide, so it does not filter, and the caveat `These programs are listed statewide. The site does not list programs by county.` is added when `place` is given. With neither `need` nor `area`: return every program except area `data` and area `biz`, grouped by need. No match: not an error; headline `No listed program matches "<need>".` followed by `Needs listed: <the 19 need names, comma separated>.` Output `view: "find-help"`.

`find_business_support` input `{ need?: z.enum(["loans","contracts","advice","networks"]), place?: string }`. Title `Find business support`. First sentence: `Lists lenders, advisers, contract programs and networks for Black-owned businesses in Wisconsin, with the site's business figures.` Need mapping to site wording: loans `Loans and money`, contracts `Contracts`, advice `Advice`, networks `Networks`. Programs: area `biz`. `tables`: `Home loans to Black applicants by year` from `more.loans` (heads `Year | Applications | Loans made | Dollars loaned | Denied`, values formatted with `num`, `usd`, and the stored percentage plus `%`, with `sources` from tracked `hmda`), and `Black-owned employer businesses by industry` from `more.industry` (first element name; second `[count, flag]` shown as `num(count)` with `*` when the flag is true; third is shown the same way under the heading it has on the site). Read the site's renderer in `data/raw/index.html` (search `D.more.industry`) for the third column's heading and the meaning of the flag before writing these two tables; copy its headings and footnote text exactly and cite `more.industryLink`, `more.industryYear`.

Both tools' text: headline `<n> program(s) for <need or "Black-owned businesses">.`; per program a block `**<name>** - <whatItDoes>` / `Who can use it: ...` / `Cost: ...` / `Link: <link> (link checked <checked>)`; tables; `CONFIRM`; `dataLine`. The word "checked" here is the site's own field about the link and is allowed.

- [ ] **Step 1: Write the failing tests**

```ts
test("7 business programs, WWBIC first", () => {
  const o = findBusinessSupport.run(ds, {});
  expect(o.envelope.programs).toHaveLength(7); expect(o.envelope.programs![0]!.name).toBe("WWBIC");
  expect(o.text).toContain(CONFIRM);
});
test("loans filter", () => {
  const o = findBusinessSupport.run(ds, { need: "loans" });
  expect(o.envelope.programs!.every((p) => p.need === "Loans and money")).toBe(true);
  expect(o.envelope.programs![0]).toMatchObject({ link: "https://www.wwbic.com", checked: "2026-12-30" });
  expect(o.envelope.programs![0]!.whatItDoes).toBe("[source-data] Small business loans, including for startups, plus coaching.");
});
test("business figures table includes 2020 with 28.5% denied", () => {
  const t = findBusinessSupport.run(ds, {}).envelope.tables!.find((x) => x.title.startsWith("Home loans"))!;
  expect(t.rows.find((r) => r[0] === "2020")).toEqual(["2020", "6,123", "4,147", "$658,865,000", "28.5%"]);
});
test("find_help by need", () => {
  const o = findHelp.run(ds, { need: "health insurance" });
  expect(o.envelope.programs!.length).toBeGreaterThan(0);
  expect(o.envelope.programs!.every((p) => /health insurance/i.test(p.need))).toBe(true);
});
test("find_help with no match lists the needs", () => {
  const o = findHelp.run(ds, { need: "yacht repair" });
  expect(o.isError).toBeUndefined(); expect(o.envelope.programs).toEqual([]); expect(o.text).toContain("Needs listed: ");
});
test("find_help with a county says programs are statewide", () => {
  expect(findHelp.run(ds, { need: "finding work", place: "Milwaukee" }).envelope.caveats).toContain("These programs are listed statewide. The site does not list programs by county.");
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/tools/programs.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** again. Expected: 6 passed.
- [ ] **Step 5: Commit** `feat(server): find_help and find_business_support tools (MOO-1011)`.

---

### Task 12: `search_sources`, `get_source`, `get_data_status`, `search_library`

S0 note: three sources are cite-only. Show `not copied` where their copy date would appear, including the `Copied on` column.

**Linear:** MOO-1012

**Files:** Create `src/core/sources.ts`, four files in `src/server/tools/`. Test `tests/tools/sources.test.ts`.

**Interfaces:**

```ts
export function searchTracked(ds: Dataset, f: { query?: string; topics?: string[]; accessMode?: string[] }): SourceRecord[];
export function searchLibrary(ds: Dataset, f: { query?: string; topic?: string; kind?: string; publisher?: string }): LibraryEntry[];
export function measuresFedBy(ds: Dataset, sourceId: string): MeasureRef[];
export const NOT_FETCHED = "This server has not fetched this source itself yet. Dates are the site's.";
```

Text search: every whitespace-separated word of `query` must appear (case-insensitive) in name + what-it-gives (tracked) or name + description + publisher (library). Results keep site order.

- `search_sources` input `{ query?, topics?: string[], accessMode?: ("live"|"bulk"|"manual"|"registry")[], trackedOnly?: boolean (default false), limit?: int 1..50 (default 20) }`. Title `Search data sources`. First sentence: `Searches the 47 sources behind the site's figures, and optionally the 278-entry research library, by words, topic or how the data is obtained.` Tracked results first, then library unless `trackedOnly`. `sources[]` records carry `id, name, publisher?, topics, whatItGives, pageUrl, dataUrl, accessMode, newestData, license, tracked`. Free text goes through `cleanSourceText`.
- `get_source` input `{ sourceId: string }`. Title `Get one source`. First sentence: `Returns the full record for one source: what it gives, where it lives, how fresh it is, and which measures it feeds.` Accepts a tracked id or a `lib:` id; unknown id is `errorOutput` with up to 5 ids sharing a word. For cite-only sources the text adds `This source may be cited but not copied. Read the figures at the link.` Tracked records list `measuresFedBy` (count plus first 10 titles).
- `get_data_status` input `{ staleOnly?: boolean (default false) }`. Title `Data freshness`. First sentence: `Shows, for each of the 47 tracked sources, the newest data period the site holds and when this server copied it.` One table row per tracked source: `Source | Newest data | Site last updated | Copied on | Fetched by this server`; the last column is `no` for every source in S1. `dataStatus.stale` is `[]` and the caveat `NOT_FETCHED` is always present. With `staleOnly: true` in S1 the headline is `No source can be marked stale yet: this server has not fetched any source itself.` and the table is empty.
- `search_library` input `{ query?, topic?, kind?, publisher?, limit?: int 1..50 (default 20) }`. Title `Search the research library`. First sentence: `Searches 278 reports, dashboards and datasets about Black Wisconsin that the site links to but does not turn into figures.` `topic` and `kind` match case-insensitively on the entry's `t` and `k`; `publisher` is a substring of `p`.

All four: `view: "sources"`; text is headline (`<n> source(s) match.` with `Showing the first <limit>.` when cut), a block per source, `dataLine`.

- [ ] **Step 1: Write the failing tests**

```ts
test("search by word and mode", () => {
  const o = searchSources.run(ds, { query: "home loan", trackedOnly: true });
  expect(o.envelope.sources!.map((s) => s.id)).toEqual(["hmda", "hmda-loans"]);
  expect(searchSources.run(ds, { accessMode: ["live"], trackedOnly: true, limit: 50 }).envelope.sources).toHaveLength(9);
});
test("library follows tracked results", () => {
  const o = searchSources.run(ds, { query: "asthma", limit: 50 });
  const flags = o.envelope.sources!.map((s) => s.tracked);
  expect(flags).toEqual([...flags].sort((a, b) => Number(b) - Number(a)));
});
test("get_source lists what it feeds", () => {
  const o = getSource.run(ds, { sourceId: "dpi-wisedash" });
  expect(o.text).toContain("Wisconsin Department of Public Instruction, WISEdash"); expect(o.text).toMatch(/Feeds \d+ measures?/);
});
test("cite-only source is labelled", () => {
  expect(getSource.run(ds, { sourceId: "pew-religious-landscape" }).text).toContain("may be cited but not copied");
});
test("unknown source id", () => { expect(getSource.run(ds, { sourceId: "hdma" }).isError).toBe(true); });
test("status covers all 47 and claims no fetch", () => {
  const o = getDataStatus.run(ds, {});
  expect(o.envelope.tables![0]!.rows).toHaveLength(47);
  expect(o.envelope.tables![0]!.rows.every((r) => r[4] === "no")).toBe(true);
  expect(o.envelope.caveats).toContain(NOT_FETCHED); expect(o.text).not.toMatch(/verified/i);
});
test("library search by kind", () => {
  const o = searchLibrary.run(ds, { kind: "API, free key", limit: 50 });
  expect(o.envelope.sources).toHaveLength(8);
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/tools/sources.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** again. Expected: 7 passed.
- [ ] **Step 5: Commit** `feat(server): source search, source detail, data status and library search tools (MOO-1012)`.

---

### Task 13: `search_clinical_trials`

**Linear:** MOO-1013

**Files:** Create `src/core/trials.ts`, `src/server/tools/search-clinical-trials.ts`. Test `tests/tools/trials.test.ts`.

**Interfaces:** `searchTrials(ds, f: { condition?: string; city?: string }): NonNullable<Envelope["studies"]>`.

Matching copies the site: `condition` is a case-insensitive substring of title plus conditions joined by a space; `city` must equal (case-insensitive) one of the 72 city names, else `errorOutput` with candidates. With a city, a study's `sites` lists only that city's sites. `url` is `https://clinicaltrials.gov/study/<nctId>`. The fifth item of each stored study is not exposed.

Tool input `{ condition?: string, city?: string, limit?: int 1..50 (default 20) }`. Title `Search clinical trials in Wisconsin`. First sentence: `Lists health studies open to volunteers at Wisconsin sites, from the site's copy of ClinicalTrials.gov, by condition and city.` Output `view: "find-help"`, `studies`, and `tables` with the site's `Who joined studies held only in Wisconsin` table and its note (from `lists.sections.trials`). Headline `<matched> of 890 studies match` plus the filters. Text ends with the site's words: `Open to everyone who qualifies. Copied from ClinicalTrials.gov by the site on <trials.checked>. Studies open and close often, so confirm on the study page.` then `Source: ClinicalTrials.gov. https://clinicaltrials.gov/` and `dataLine`. Use the count from the data, not the literal 890.

- [ ] **Step 1: Write the failing tests**

```ts
test("sickle cell in Milwaukee", () => {
  const o = searchClinicalTrials.run(ds, { condition: "sickle cell", city: "Milwaukee" });
  expect(o.envelope.studies!.length).toBeGreaterThan(0);
  for (const s of o.envelope.studies!) {
    expect(s.url).toBe(`https://clinicaltrials.gov/study/${s.nctId}`);
    expect(s.sites.every((x) => x.city === "Milwaukee")).toBe(true);
    expect((s.title + " " + s.conditions.join(" ")).toLowerCase()).toContain("sickle cell");
  }
  expect(o.text).toContain("confirm on the study page");
});
test("no filters returns the first 20 of all", () => {
  const o = searchClinicalTrials.run(ds, {});
  expect(o.envelope.studies).toHaveLength(20); expect(o.text.split("\n")[0]).toContain(`${ds.bwdp.trials.studies.length.toLocaleString("en-US")}`);
});
test("unknown city offers candidates", () => {
  const o = searchClinicalTrials.run(ds, { city: "Milwakee" });
  expect(o.isError).toBe(true); expect(o.text).toContain("Milwaukee");
});
test("no status argument exists", () => {
  expect(Object.keys(searchClinicalTrials.inputSchema.shape)).toEqual(["condition", "city", "limit"]);
});
```

If "sickle cell" matches nothing in Milwaukee in the data, use the first condition of the first study that has a Milwaukee site, and say so in the commit body.

- [ ] **Step 2: Run** `pnpm vitest run tests/tools/trials.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** again. Expected: 4 passed.
- [ ] **Step 5: Commit** `feat(server): search_clinical_trials tool (MOO-1013)`.

---

### Task 14: `get_topic_brief`

S0 note: `tables` rows carry no unit. Any row with no figure reads `See source`, as do the empty faith list rows. For faith, do not show the topic note as a caveat.

**Linear:** MOO-1014

**Files:** Create `src/core/brief.ts`, `src/server/tools/get-topic-brief.ts`. Test `tests/tools/topic-brief.test.ts`.

**Interfaces:** `topicBrief(ds: Dataset, topic: Topic, place: Place): Pick<Envelope, "values" | "tables" | "programs" | "caveats">`.

Contents, in this order:
1. `values`: when the topic has a `table` list (only `economy` does), exactly those measure ids; otherwise each of the 10 place measures whose `area` is the topic id. Ids in the topic's `skip` list are left out. For each: `valuesFor(place, measure, ["black", "prior", "all", "white"])`. Then for each published measure whose area is the topic id (or, for `economy`, one of its `parts`) with a row for this place: `valuesFor(..., ["black", "prior", "all", "white"])`.
2. `tables`: every `lists.sections[topicId]` entry as is (title, heads, rows, note, sources), and each `tables.<key>` whose key is the topic's own data (`deaths` for `diseases`, `infant` for `babies`, `childcare` for `childcare`, `homeless` for `homelessness`, `faith` for `faith`, `lgbtq` for `lgbtq`) as a table `Item | Figure | Period | Source`. Confirm that mapping against the site's renderer in `data/raw/index.html` before coding; where the site differs, the site wins. For the cite-only tables the Figure column reads `See source` and the caveat `Figures from <source> may be cited but not copied here. Follow the link.` is added.
3. `programs`: `findPrograms(ds, { area: topic.id })`, first 3.
4. The topic's `note`, when present, as a caveat through `cleanSourceText`.

Tool input `{ topic: string, place?: string (default "state") }`. Title `Topic brief`. First sentence: `Gives a sourced summary of one topic for the state or a county: the headline figures, change since the prior period, supporting tables and where to get help.` Output `view: "brief"`. Headline: `<topic title> in <place>: <first value's measure title> for Black residents is <display> (<period>).`; when no value exists: `<topic title> in <place>: no figures are published for this place. Statewide figures are available.` Text: headline; figure table as in `get_measure`; each table with its title, note and source links; programs with `CONFIRM`; `sourceLines`; caveats; `dataLine`.

- [ ] **Step 1: Write the failing tests**

```ts
test("housing statewide leads with homeownership", () => {
  const o = getTopicBrief.run(ds, { topic: "housing" });
  expect(o.text.split("\n")[0]).toBe("Housing in Wisconsin: Homeownership rate for Black residents is 27.3% (2020-2024).");
  expect(o.envelope.values.some((v) => v.measureId === "own" && v.group === "white" && v.display === "72.7%")).toBe(true);
});
test("education in Milwaukee County includes third-grade reading", () => {
  const o = getTopicBrief.run(ds, { topic: "education", place: "079" });
  expect(o.envelope.values.find((v) => v.measureId === "p:third-graders-who-read-at-grade-level" && v.group === "black")!.display).toBe("17.8%");
});
test("economy pulls in its parts and skips what the site skips", () => {
  const ids = new Set(getTopicBrief.run(ds, { topic: "economy" }).envelope.values.map((v) => v.measureId));
  expect(ids.has("income")).toBe(true); expect(ids.has("nobroadband")).toBe(false);
});
test("faith shows citations, not copied values", () => {
  const o = getTopicBrief.run(ds, { topic: "faith" });
  expect(o.text).toContain("See source"); expect(o.text).toContain("pewresearch.org");
  expect(o.envelope.caveats.some((c) => c.includes("may be cited but not copied"))).toBe(true);
});
test("every value is cited", () => {
  for (const id of ds.topicById.keys())
    for (const v of getTopicBrief.run(ds, { topic: id }).envelope.values) expect(v.source.url).toMatch(/^https?:\/\//);
});
test("unknown topic", () => { expect(getTopicBrief.run(ds, { topic: "astronomy" }).isError).toBe(true); });
```

- [ ] **Step 2: Run** `pnpm vitest run tests/tools/topic-brief.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** again. Expected: 6 passed.
- [ ] **Step 5: Commit** `feat(server): get_topic_brief tool (MOO-1014)`.

---

### Task 15: Prompts and resources

**Linear:** MOO-1015

**Files:** Create `src/server/prompts.ts`, `src/server/resources.ts`; call both from `createServer`. Test `tests/server/prompts-resources.test.ts`.

**Interfaces:**

```ts
export const PROMPTS: Array<{ name: string; title: string; description: string; argsSchema: z.ZodObject; build: (args: any) => string }>;
export function readResource(ds: Dataset, uri: string): { uri: string; mimeType: "application/json" | "text/markdown"; text: string }[] | null;
export const RESOURCE_TEMPLATES: string[];
```

Prompts (five): `brief(topic, place)` with the text in TECH_SPEC section 10; `explain(measure, place)`: `Explain <measure> for <place> using bwdp tools only. Call get_measure, then explain_change. Say whether the change is larger than the margin of error. Cite each number with its source link and data period. Do not estimate.`; `next-steps(need, place)`: `Find next steps for <need> in <place> using bwdp tools only. Call find_help, and find_business_support if it is about a business. List each program with its link. Do not give legal, financial or medical advice.`; `compare(measure, counties)`: `Compare <counties> on <measure> using bwdp tools only. Call compare_counties, then get_measure for those places. Keep the small-county caveat. Cite each number. Do not estimate.`; `sources-for(topic)`: `List the sources behind <topic> using bwdp tools only. Call search_sources with that topic, then get_data_status. Say for each how the data is obtained and how new it is.` Every prompt text ends with ` Do not forecast.`

Resources: `bwdp://catalog` (the `list_catalog` output), `bwdp://topics/{id}` (`get_topic_brief` statewide), `bwdp://places/{fips}` (name, population, Black residents, and `valuesFor` on all 10 place measures, Black residents), `bwdp://measures/{id}` (`get_measure` for the state), `bwdp://sources/{id}` (`get_source`), `bwdp://sources/status` (`get_data_status`), `bwdp://about` (name, `UNOFFICIAL`, build, counts, link to `https://data.fieldsinstitute.org/`). Each returns two contents: the Envelope as `application/json` and the tool text as `text/markdown`. Unknown uri or id: `null` (the server answers with the SDK's resource-not-found error).

- [ ] **Step 1: Look up** `registerPrompt` and `registerResource` with `ResourceTemplate` in `@modelcontextprotocol/server` 2.x via Context7.
- [ ] **Step 2: Write the failing tests**

```ts
test("five prompts, each forbids estimating and forecasting", () => {
  expect(PROMPTS.map((p) => p.name)).toEqual(["brief", "explain", "next-steps", "compare", "sources-for"]);
  for (const p of PROMPTS) expect(p.build({ topic: "housing", place: "state", measure: "own", need: "loans", counties: "Dane, Brown" })).toMatch(/Do not forecast\.$/);
});
test("seven resource templates", () => { expect(RESOURCE_TEMPLATES).toHaveLength(7); });
test("catalog resource has JSON and Markdown", () => {
  const r = readResource(ds, "bwdp://catalog")!;
  expect(r.map((c) => c.mimeType)).toEqual(["application/json", "text/markdown"]);
  expect(JSON.parse(r[0]!.text).isForecast).toBe(false);
});
test("place resource", () => {
  expect(readResource(ds, "bwdp://places/079")![1]!.text).toContain("Milwaukee County");
});
test("unknown ids", () => {
  expect(readResource(ds, "bwdp://places/999")).toBeNull(); expect(readResource(ds, "bwdp://nope")).toBeNull();
});
test("about says unofficial", () => { expect(readResource(ds, "bwdp://about")![1]!.text).toContain(UNOFFICIAL); });
```

- [ ] **Step 3: Run** `pnpm vitest run tests/server/prompts-resources.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run** again. Expected: 6 passed.
- [ ] **Step 6: Commit** `feat(server): prompts and resources (MOO-1015)`.

---

### Task 16: stdio, HTTP, health check, rate limit

**Linear:** MOO-1016

**Files:** Create `src/server/http.ts`, `src/main.ts`, `tests/helpers/http.ts`. Test `tests/server/http.test.ts`, `tests/contract.test.ts`. Modify `package.json` (scripts `dev`: `tsx watch src/main.ts`, `start`: `tsx src/main.ts`, `build`: `tsc -p tsconfig.json`).

**Interfaces:**

```ts
export function createHttpApp(ds: Dataset, opts?: { limitPerMinute?: number; now?: () => number }): Express;
export function readConfig(env: NodeJS.ProcessEnv): { port: number; publicServerUrl: string | null };
// tests/helpers/http.ts
export function startTestServer(opts?): Promise<{ url: string; close: () => Promise<void> }>;   // listens on port 0
```

- `readConfig`: `PORT` default 3001. When `NODE_ENV === "production"` and `PUBLIC_SERVER_URL` is missing or not an `https:` URL, throw `PUBLIC_SERVER_URL is required in production (for example https://bwdp.moodyco.dev/mcp)`.
- `createHttpApp`: `createMcpExpressApp({ host: "0.0.0.0" })`; `app.set("trust proxy", 1)` (one proxy, Coolify's, sits in front); CORS as in TECH_SPEC 7.1; `GET /healthz` returns `{ ok: true, buildId, siteBuilt, tools: TOOLS.length }`; `/mcp` handled statelessly: a new `createServer(ds)` and a new `NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined })` per request, both closed when the response closes.
- Rate limit, in this file, no new dependency: a `Map<ip, { windowStart, count }>` with a 60-second fixed window, applied to `/mcp` only. Over the limit: HTTP 429, header `Retry-After: <seconds>`, body `{ "jsonrpc": "2.0", "error": { "code": -32000, "message": "Rate limit exceeded. Try again shortly.", "data": { "retryAfter": <seconds> } }, "id": null }`. Entries older than a window are dropped on each request. Comment: `// ponytail: in-memory fixed window, one process. Move to a shared store if this ever runs as more than one instance.`
- `main.ts`: `--stdio` connects `StdioServerTransport` and writes nothing to stdout itself; otherwise `readConfig`, `createHttpApp`, listen, log one line to stderr. A dataset that fails to load exits 1 with the validation message.
- Request log line to stderr per `/mcp` call: method, tool name when present, status, milliseconds, response bytes. Never the arguments.

- [ ] **Step 1: Look up** with Context7: `createMcpExpressApp`, `NodeStreamableHTTPServerTransport` stateless usage, and the 2.x client (`Client`, its streamable HTTP transport, `listTools`, `callTool`, `listPrompts`, `listResourceTemplates`).
- [ ] **Step 2: Write the failing tests**

```ts
test("production refuses to start without a public URL", () => {
  expect(() => readConfig({ NODE_ENV: "production" })).toThrow("PUBLIC_SERVER_URL is required in production");
  expect(readConfig({ NODE_ENV: "production", PUBLIC_SERVER_URL: "https://bwdp.moodyco.dev/mcp" }).publicServerUrl).toBe("https://bwdp.moodyco.dev/mcp");
  expect(readConfig({}).port).toBe(3001);
});
test("health check", async () => {
  const s = await startTestServer();
  expect(await (await fetch(s.url + "/healthz")).json()).toMatchObject({ ok: true, tools: 13 });
  await s.close();
});
test("request 4 of 3 in a minute is refused, and the window resets", async () => {
  let t = 0; const s = await startTestServer({ limitPerMinute: 3, now: () => t });
  const hit = () => fetch(s.url + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) });
  for (let i = 0; i < 3; i++) expect((await hit()).status).not.toBe(429);
  const r = await hit(); expect(r.status).toBe(429);
  expect((await r.json()).error.data.retryAfter).toBeGreaterThan(0);
  t = 61_000; expect((await hit()).status).not.toBe(429);
  await s.close();
});
```

`tests/contract.test.ts` connects the SDK client to `startTestServer()`:

```ts
test("13 tools, each with title, description, schema and read-only annotations", async () => {
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual(["calculate_gap", "compare_counties", "explain_change", "find_business_support",
    "find_help", "get_data_status", "get_measure", "get_source", "get_topic_brief", "list_catalog", "search_clinical_trials",
    "search_library", "search_sources"]);
  for (const t of tools) {
    expect(t.title).toBeTruthy(); expect(t.inputSchema.type).toBe("object");
    expect(t.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: true, idempotentHint: true });
    expect(t._meta?.ui).toBeUndefined();
  }
  expect(tools).toMatchSnapshot();
});
test("a tool call returns text and an envelope over the wire", async () => {
  const r = await client.callTool({ name: "get_measure", arguments: { measures: ["own"], places: ["state"] } });
  expect(r.content[0].text).toContain("27.3%"); expect(r.structuredContent.isForecast).toBe(false);
});
test("bad arguments come back as a tool error, not a crash", async () => {
  const r = await client.callTool({ name: "get_measure", arguments: { measures: [], places: ["state"] } });
  expect(r.isError).toBe(true);
});
test("5 prompts and 7 resource templates are listed", async () => {
  expect((await client.listPrompts()).prompts).toHaveLength(5);
  const direct = (await client.listResources()).resources.length, templ = (await client.listResourceTemplates()).resourceTemplates.length;
  expect(direct + templ).toBe(7);
});
test("instructions carry the unofficial line", async () => {
  expect(client.getInstructions()).toContain("Not operated by the Fields Institute.");
});
```

If the SDK reports schema-validation failures as a protocol error instead of `isError: true`, assert that instead and note it in the commit body; do not change server behavior to fit the test.

- [ ] **Step 3: Run** `pnpm vitest run tests/server/http.test.ts tests/contract.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run** again, then `pnpm check`. Expected: pass.
- [ ] **Step 6: Try it for real.** Run `pnpm start -- --stdio` under the MCP Inspector (`npx @modelcontextprotocol/inspector pnpm start -- --stdio`), list tools, call `get_measure` with `{"measures":["own"],"places":["state"]}`. Then `pnpm dev` and `curl -s localhost:3001/healthz`. Paste both outputs into the Linear issue.
- [ ] **Step 7: Commit** `feat(server): stdio and HTTP transports, health check and rate limit (MOO-1016)`.

---

### Task 17: Golden questions, demo moments, README

**Linear:** MOO-1017

**Files:** Create `tests/golden-questions.yaml`, `tests/golden.test.ts`, `tests/demo.test.ts`, `README.md`. Modify `package.json` (dev dependency `yaml`, exact pin).

**Interfaces:** each yaml entry: `id`, `q` (the question, for readers), `tool`, `args`, and `expect` with any of `headlineIncludes: string`, `textIncludes: string[]`, `values: [{ measure, place, group, display }]`, `change: { significant, deltaDisplay }`, `target: { label, estimateDisplay }`, `isError: boolean`. The test runs `tool.run(ds, args)` and checks each key given.

40 entries. These 18 are fixed (figures already checked against the live site on December 31, 2026):

| id | tool and args | expect |
|---|---|---|
| gq-01 | get_measure own, state | black 27.3%, prior 25.5%, white 72.7% |
| gq-02 | get_measure own, 079 | black 27.9% |
| gq-03 | explain_change own, state | +1.8 points, significant true |
| gq-04 | explain_change poverty, state | -4.0 points, significant true; values 31.3% and 27.3% |
| gq-05 | explain_change unemployed, state | -0.8 points, significant false |
| gq-06 | get_measure bachelors, state | black 16.7%, white 34.9%, us 25.4% |
| gq-07 | calculate_gap bachelors, state, white | 38,621 |
| gq-08 | calculate_gap own, state, white | 60,900 |
| gq-09 | get_measure childpov, state | black 34.5%, prior 41.0% |
| gq-10 | get_measure childpov, 079 | black 37.3%, base 73,160 in text |
| gq-11 | compare_counties childpov | first Dane County 21.9%, second Brown County 24.5% flagged use with caution |
| gq-12 | get_measure denial, state | black 36.8%, prior 28.5% |
| gq-13 | explain_change denial, state | +8.3 points, significant null |
| gq-14 | get_measure reading, 079 | black 17.8%, white 67.4%, period 2025-26 |
| gq-15 | get_measure income, state | black $43,296 |
| gq-16 | find_business_support loans | first program WWBIC |
| gq-17 | list_catalog | headline `21 topics, 91 measures, 73 places` |
| gq-18 | get_measure own, "Milwakee" | isError true, text includes `Milwaukee County` |

The other 22: at least one per remaining tool and one per topic not covered above. Read each expected figure from `tests/fixtures/site-D.json` (never from the tool's own output), and give the fixture path of the figure in a yaml comment beside it.

`tests/demo.test.ts` holds the five demo moments from DESIGN_NOTES as tests: (1) `explain_change` homeownership: 27.3%, `+1.8 points`, `a real change`; (2) `compare_counties` child poverty: Dane County 21.9% first and the small-county caveat; (3) `calculate_gap` own to white: `60,900` and `It is not a forecast.`; (4) `find_business_support`: at least one program with a link, and `Always confirm details with the program.`; (5) the forecast refusal: no tool's input schema has a property whose name matches `/year|forecast|project|target_?rate|growth|by_?20/i`, `INSTRUCTIONS` contains `Never estimate, extrapolate, or forecast`, and every tool's output for its gq entry has `isForecast: false`.

README: what this is (two sentences plus `UNOFFICIAL`), the 13 tools in a table, how to run (`pnpm install`, `pnpm check`, `pnpm start -- --stdio`, `pnpm dev`), how to add it to Claude Code (`claude mcp add bwdp -- pnpm --dir <path> start -- --stdio`), where the data comes from and how to refresh it (`pnpm extract --fetch`), and the rule that figures are copied, never computed beyond the three documented calculations. No install instructions for the hosted URL yet (S2).

- [ ] **Step 1: Write** the yaml (18 fixed entries first) and both test files.
- [ ] **Step 2: Run** `pnpm vitest run tests/golden.test.ts tests/demo.test.ts`. Expected: the 18 fixed entries and 5 demo tests pass (the tools exist). Any failure here is a real disagreement between this plan's figures and the data: stop and report it, do not edit the expected value to match.
- [ ] **Step 3: Add** the other 22 entries. Run again. Expected: 40 golden entries pass (100%), 5 demo tests pass.
- [ ] **Step 4: PRD Case 7.** Run `pnpm tsx scripts/case7.ts` and show the full output: 72 county rows with rate and margin, source line, caveats.
- [ ] **Step 5: Reviews.** Run `superpowers:requesting-code-review` on the stage diff, then the `spec-reviewer` subagent against TECH_SPEC sections 5, 7, 8, 10, 11, then the `source-verifier` subagent on the 18 fixed golden figures. Fix what they find; paste the three verdicts into the Linear issue.
- [ ] **Step 6: Run** `pnpm check && pnpm audit:sources`. Expected: both exit 0.
- [ ] **Step 7: Commit** `test: golden questions and demo moments; docs: README (MOO-1017)`.

## Stage exit

Show, with output: `pnpm check`; `pnpm audit:sources`; `pnpm tsx scripts/case7.ts`; the Inspector tool list; `curl -s localhost:3001/healthz`. Then use `superpowers:finishing-a-development-branch`.

## Not in S1, on purpose

- `query_source` (tool 12) and any network call: S4.
- Views, `_meta.ui`, the server icon: S3.
- Dockerfile, CI workflow, the Coolify app: S2.
- The site's per-measure footnotes kept in its page code: MOO-1018.
