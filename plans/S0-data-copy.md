# S0 Data Copy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

## Outcome (2026-12-31)

Done. `pnpm check` passes (16 test files, 133 tests). `pnpm audit:sources` passes
(47 tracked, 278 library, 501 published figures linked).

Three defects in this plan were found and fixed:

1. The source-matching rule pointed figures at the wrong source. Fixed with a table
   list on each Census source; an unlisted table stops the copy.
2. The cite-only guard looked at section names. It now follows the source wherever a
   record appears, and the audit runs before any file is written.
3. The 2020 U.S. Religion Census was marked license `unknown`. After its terms were
   read it became the third cite-only source.

Where the task text below disagrees with the code on matching rules, file locations or
the number of cite-only sources (the text says two, there are three), the code wins.

**Goal:** Turn the Black Wisconsin Data Project website's embedded data into three validated, committed files the server can load, with tests proving nothing changed on the way.

**Architecture:** The site ships all its data as one JavaScript constant (`const D = {...}`) inside its HTML page. A script downloads the page, cuts that constant out, strips two tables we may only cite, and saves the result as a test fixture. A second step reshapes it into `data/bwdp.json` (figures), `data/sources.json` (47 tracked sources + 278 library entries) and `data/build.json` (when and from what). A parity test compares the output with the fixture value by value.

**Tech Stack:** Node 22, TypeScript (strict, ESM), pnpm 10, zod >= 4.2, vitest, eslint + typescript-eslint, tsx.

**Spec:** `docs/TECH_SPEC.md` sections 3, 4, 6.5, 6.6, 12, 13 and `docs/DESIGN_NOTES.md` (the notes win where they differ). Linear project `bwdp-mcp` (P-MOO-47), milestone **S0 Data copy**, issues MOO-992 to MOO-1000.

## Global Constraints

- Never estimate, extrapolate, or forecast. Numbers come only from data/bwdp.json or live connectors.
- Never edit `data/bwdp.json`, `data/sources.json`, `data/build.json` or `tests/fixtures/site-D.json` by hand. Regenerate with `pnpm extract`.
- `pnpm check` (`tsc --noEmit && eslint . && vitest run`) must pass at the end of every task. A Stop hook runs it.
- No test may touch the network. Only `scripts/extract-site-data.ts --fetch` downloads anything.
- `fetch` is banned in `src/**` except `src/live/**` (eslint rule, Task 1). `scripts/**` may fetch.
- The site's storage keys are kept as published: `b/pb/all/h/a/w/us`, `v/m/q/n`. Do not rename them.
- Reliability `q` is copied, never recomputed.
- Cite-only sources (Pew, Williams Institute) are never copied: their tables keep title, period, source and link, and lose the value.
- Immutable style: functions return new objects, never mutate inputs.
- Commits: conventional format ending with the Linear issue id, for example `feat(data): site extractor (MOO-993)`. No attribution lines.
- Counts that must hold (measured on the site build of December 31, 2026): topics 21, measures 10, places 73, published 501 (81 distinct titles, 16 areas), diaspora 305, sources 47, resources 36, colleges 16, library 278, trial cities 72, trial studies 890.

## Facts about the site data the spec gets wrong (measured, use these)

- Place values look like `{v, m, q, n?}`. `q` is always `ok`, `care` or `low` there (2,645 groups, none null). A group can be `null` (for example `all` and `h` on home-loan denial).
- `D.nation` has 9 measures (no `denial`). The state record has no `us` field.
- Published rows are flat: `{area, t, place, year, better, b, pb, pyear, all, h, a, w, us, q, unit, note, src, u}`. `b` is a plain number already in display units (19.5 means 19.5%). `unit` is one of `"%"`, `""`, `"$"`, `"$M"`. `better` is `"high"`, `"low"` or `""`. `q` is `ok` or `care`. There are no margins and no base counts. `pb` is null on 425 rows.
- Source rows use spaced keys: `sections`, `source`, `what it gives`, `link`, `data link`, `how it updates`, `updater`, `newest data`, `last updated`, `row` (2 to 48).
- Resource rows: `area`, `need`, `name`, `link`, `what it does`, `who can use it`, `cost`, `checked`, `row`.
- Library rows: `n, p, t, w, u, k, a, c, b`. `p` is empty on 18 rows. `a` is an optional direct-file link (often `""`). One name is duplicated; links are unique.
- Trial studies are 5-item arrays: `[nctId, title, conditions[], sites[[siteName, cityIndex]], dateString]`. `cityIndex` points into `D.trials.cities`. It is not a distance. The site's code never reads item 5, so its meaning is unknown: store it, do not label it.
- Only 52 of 501 published rows name their source exactly as the tracked list does. Task 6 fixes the link.

## Review Focus

1. The site changes shape (a key renamed, a new unit). Expected: `pnpm extract` fails with the path of the offending field, writes nothing.
2. A published row names a source the alias rules do not know. Expected: extract fails and lists the unmatched names.
3. Two published titles slug to the same id. Expected: extract fails naming both titles.
4. A cite-only value leaks into a committed file. Expected: a test fails.
5. Extract is run twice on the same page. Expected: byte-identical files (so the nightly check only reports real changes).

Each has a test in the task that owns the code (Tasks 3, 6, 5, 4, 7).

## File Structure

| File | Responsibility |
|---|---|
| `package.json`, `tsconfig.json`, `eslint.config.js`, `vitest.config.ts` | Tooling |
| `scripts/lib/extract-d.ts` | Cut `const D` out of an HTML string |
| `scripts/lib/cite-only.ts` | Strip values from cite-only tables |
| `src/data/site-schema.ts` | zod shape of the raw site data (the input contract) |
| `src/data/schema.ts` | zod shape of the three output files (the server's contract) |
| `scripts/lib/normalize.ts` | Site data to `bwdp.json` shape |
| `scripts/lib/tracked-sources.ts` | The 47 ids, modes, connectors, cadences, licenses |
| `scripts/lib/sources.ts` | Site data to `sources.json` shape, and source-id resolution |
| `scripts/extract-site-data.ts` | CLI that wires the above and writes files |
| `scripts/audit-sources.ts` | `pnpm audit:sources` |
| `tests/fixtures/site-D.json` | Committed copy of the site data, cite-only values removed |
| `tests/data/*.test.ts` | One test file per module above, plus `parity.test.ts` |

---

### Task 1: Project tooling

**Linear:** MOO-992

**Files:**
- Create: `package.json`, `tsconfig.json`, `eslint.config.js`, `vitest.config.ts`, `tests/smoke.test.ts`
- Modify: `.gitignore` (confirm `data/raw/`, `dist/`, `node_modules/` are listed)

**Interfaces:**
- Produces: scripts `check`, `extract`, `audit:sources`, `test`. Later tasks add `dev`, `start`, `build`.

- [ ] **Step 1: Look up current versions.** Use Context7 for `vitest`, `typescript-eslint` and `zod` config syntax. Say which library ids and versions were checked.
- [ ] **Step 2: Write `package.json`** with `"type": "module"`, `"engines": {"node": ">=22"}`, `"packageManager": "pnpm@10.x"` (the installed 10.x), and scripts:

```json
{
  "check": "tsc --noEmit && eslint . && vitest run",
  "test": "vitest run",
  "extract": "tsx scripts/extract-site-data.ts",
  "audit:sources": "tsx scripts/audit-sources.ts"
}
```

Install with exact pins (`pnpm add -E`): `zod`. Dev: `typescript`, `tsx`, `vitest`, `eslint`, `typescript-eslint`, `@types/node`. Do not install MCP packages yet (S1 Task 6).

- [ ] **Step 3: Write `tsconfig.json`**: `strict`, `noUncheckedIndexedAccess`, `module` and `moduleResolution` `NodeNext`, `target` `ES2023`, `resolveJsonModule`, `noEmit` off with `outDir: dist`, `include: ["src", "scripts", "tests"]`.
- [ ] **Step 4: Write `eslint.config.js`** (flat config, typescript-eslint recommended) plus one rule block: for files `src/**/*.ts` excluding `src/live/**`, `no-restricted-globals` on `fetch` with message `Network calls only in src/live/**`. Ignore `dist`, `data`, `infra`, `tests/fixtures`.
- [ ] **Step 5: Write the failing test** `tests/smoke.test.ts`:

```ts
import { expect, test } from "vitest";
import pkg from "../package.json" with { type: "json" };

test("check script runs typecheck, lint and tests", () => {
  expect(pkg.scripts.check).toBe("tsc --noEmit && eslint . && vitest run");
});
```

- [ ] **Step 6: Prove the fetch ban.** Create `src/tmp-ban.ts` containing `export const x = () => fetch("https://example.com");`. Run `pnpm eslint src/tmp-ban.ts`. Expected: error `Network calls only in src/live/**`. Delete the file.
- [ ] **Step 7: Run** `pnpm check`. Expected: exit 0, 1 test passed.
- [ ] **Step 8: Commit** `chore: project tooling (MOO-992)`.

---

### Task 2: Cut the data out of the page

**Linear:** MOO-993

**Files:**
- Create: `scripts/lib/extract-d.ts`
- Test: `tests/data/extract-d.test.ts`

**Interfaces:**
- Produces: `extractD(html: string): unknown`. Throws `Error("const D not found")` or `Error("const D is not balanced")`.

- [ ] **Step 1: Write the failing tests**

```ts
import { expect, test } from "vitest";
import { extractD } from "../../scripts/lib/extract-d.js";

const wrap = (js: string) => `<html><script>const X=1;const D=${js};const pct=1;</script></html>`;

test("returns the object", () => {
  expect(extractD(wrap('{"a":{"b":[1,2]}}'))).toEqual({ a: { b: [1, 2] } });
});
test("ignores braces and quotes inside strings", () => {
  expect(extractD(wrap('{"a":"} \\" {","b":1}'))).toEqual({ a: '} " {', b: 1 });
});
test("accepts spaces around the equals sign", () => {
  expect(extractD('<script>const D = {"a":1};</script>')).toEqual({ a: 1 });
});
test("throws when the marker is missing", () => {
  expect(() => extractD("<html></html>")).toThrow("const D not found");
});
test("throws when braces never close", () => {
  expect(() => extractD('<script>const D={"a":{</script>')).toThrow("const D is not balanced");
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/data/extract-d.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `extractD`.** Find `/const D\s*=\s*\{/`, walk characters counting braces while tracking double-quoted strings and backslash escapes, `JSON.parse` the slice. The site's blob is valid JSON (double-quoted). Never `eval` it and never use `vm`: the page is untrusted input.
- [ ] **Step 4: Run** the same command. Expected: 5 passed.
- [ ] **Step 5: Commit** `feat(data): cut const D out of the site page (MOO-993)`.

---

### Task 3: Raw site shape

**Linear:** MOO-994

**Files:**
- Create: `src/data/site-schema.ts`
- Test: `tests/data/site-schema.test.ts`

**Interfaces:**
- Produces: `SiteD` (zod object) and `type SiteData = z.infer<typeof SiteD>`. Sub-schemas exported by name: `SiteValue`, `SitePlace`, `SiteMeasure`, `SitePublished`, `SiteSource`, `SiteResource`, `SiteLibrary`, `SiteStudy`.

- [ ] **Step 1: Write the failing tests** against small inline samples (the fixture arrives in Task 4):

```ts
test("accepts a place value", () => {
  expect(SiteValue.parse({ v: 0.2727, m: 0.009, q: "ok", n: 100 })).toBeTruthy();
});
test("rejects an unknown reliability", () => {
  expect(() => SiteValue.parse({ v: 1, m: 0, q: "great" })).toThrow();
});
test("accepts a published row", () => {
  expect(SitePublished.parse({ area: "education", t: "T", place: "state", year: "2025-26",
    better: "high", b: 19.5, pb: 19, pyear: "2023-24", all: 51, h: 32.5, a: 41.5, w: 61.2,
    us: null, q: "ok", unit: "%", note: "n", src: "s", u: "https://dpi.wi.gov/x" })).toBeTruthy();
});
test("rejects a new unit", () => {
  expect(() => SitePublished.parse({ /* same row */ unit: "per 1,000" })).toThrow();
});
test("rejects an unknown top-level key", () => {
  expect(() => SiteD.parse({ surprise: 1 })).toThrow();
});
test("a study is a 5-item tuple", () => {
  expect(SiteStudy.parse(["NCT01", "Title", ["Cond"], [["Site", 0]], "2026-12-29"])).toHaveLength(5);
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/data/site-schema.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the schemas** from "Facts about the site data" above. Use `z.strictObject` for `SiteD`, `SiteValue`, `SitePublished`, `SiteSource`, `SiteResource`, `SiteLibrary`, `SiteMeasure` and place groups, so a renamed or added key fails loudly. `SiteValue`: `v` number, `m` number or null, `q` enum `ok|care|low`, `n` optional non-negative integer. Place group object: `b` required, `pb/all/h/a/w` nullable. `SiteD.tables`, `SiteD.lists`, `SiteD.more`, `SiteD.people`, `SiteD.diaspora`, `SiteD.colleges`, `SiteD.topics` are typed from the shapes printed by `scripts/lib/extract-d.ts` on the real page in Task 4; until then type them `z.unknown()` and tighten in Task 4 Step 5.
- [ ] **Step 4: Run** the same command. Expected: 6 passed.
- [ ] **Step 5: Commit** `feat(data): schema for the raw site data (MOO-994)`.

---

### Task 4: Download, strip cite-only values, commit the fixture

**Linear:** MOO-995

**Files:**
- Create: `scripts/lib/cite-only.ts`, `scripts/extract-site-data.ts`, `tests/fixtures/site-D.json`
- Modify: `src/data/site-schema.ts` (tighten the `z.unknown()` parts)
- Test: `tests/data/cite-only.test.ts`, `tests/data/fixture.test.ts`

**Interfaces:**
- Consumes: `extractD`, `SiteD`.
- Produces: `reduceCiteOnly(d: SiteData): SiteData`; constants `CITE_ONLY_TABLES = ["faith", "lgbtq"]` and `CITE_ONLY_LISTS = ["faith"]`; CLI flags `--fetch` (download `https://data.fieldsinstitute.org/` to `data/raw/index.html`) and default (read `data/raw/index.html`). The CLI writes `tests/fixtures/site-D.json` with `JSON.stringify(value, null, 1) + "\n"`.

`CITE_ONLY_LISTS` is Claude's call: the faith list quotes the 2020 U.S. Religion Census, whose reuse terms we have not read. Delete that one entry to restore it.

- [ ] **Step 1: Write the failing tests** `tests/data/cite-only.test.ts`:

```ts
const d = { tables: { faith: [{ t: "A", v: 44, y: "2023-2024", s: "Pew", u: "https://pew" }],
  lgbtq: [{ t: "B", v: 6.4, y: "2021-2023", s: "Williams", u: "https://w" }],
  deaths: [{ t: "C", v: 227.5, y: "2024", s: "DHS", u: "https://d" }] },
  lists: { sections: { faith: [{ title: "L", heads: ["h"], rows: [["x", "1"]], sources: [] }],
    jobs: [{ title: "J", heads: ["h"], rows: [["y", "2"]], sources: [] }] }, infant: [68, "2024"] } };

test("drops values from cite-only tables, keeps the citation", () => {
  const out = reduceCiteOnly(d as never);
  expect(out.tables.faith).toEqual([{ t: "A", y: "2023-2024", s: "Pew", u: "https://pew" }]);
  expect(out.tables.lgbtq[0]).not.toHaveProperty("v");
});
test("leaves other tables alone", () => {
  expect(reduceCiteOnly(d as never).tables.deaths[0].v).toBe(227.5);
});
test("empties rows of cite-only lists", () => {
  const out = reduceCiteOnly(d as never);
  expect(out.lists.sections.faith[0].rows).toEqual([]);
  expect(out.lists.sections.jobs[0].rows).toEqual([["y", "2"]]);
});
test("does not mutate its input", () => {
  reduceCiteOnly(d as never);
  expect(d.tables.faith[0].v).toBe(44);
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/data/cite-only.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `reduceCiteOnly`** and make table-row `v` optional in `SiteD`.
- [ ] **Step 4: Implement the CLI's first half:** read or fetch the page, `extractD`, `SiteD.parse` (on failure print each zod issue path and exit 1 without writing), `reduceCiteOnly`, write the fixture.
- [ ] **Step 5: Run** `pnpm extract --fetch`. Then tighten every `z.unknown()` left in `SiteD` to the real shape until `pnpm extract` still exits 0. No `z.unknown()` or `z.any()` may remain: `grep -n "z.unknown\|z.any" src/data/site-schema.ts` prints nothing.
- [ ] **Step 6: Write the fixture tests** `tests/data/fixture.test.ts`:

```ts
import raw from "../fixtures/site-D.json" with { type: "json" };
const d = SiteD.parse(raw);

test("counts match the site build", () => {
  expect([d.topics.length, d.measures.length, d.places.length, d.published.length,
    d.diaspora.length, d.sources.length, d.resources.length, d.colleges.length,
    d.library.length, d.trials.cities.length, d.trials.studies.length])
    .toEqual([21, 10, 73, 501, 305, 47, 36, 16, 278, 72, 890]);
});
test("no cite-only value is committed", () => {
  for (const k of ["faith", "lgbtq"] as const)
    for (const row of d.tables[k]) expect(row).not.toHaveProperty("v");
  expect(d.lists.sections.faith.every((s) => s.rows.length === 0)).toBe(true);
});
test("known figures survive the copy", () => {
  const state = d.places.find((p) => p.id === "state")!;
  expect(state.m.own!.b.v).toBe(0.2727);
  expect(d.places.find((p) => p.id === "025")!.m.childpov!.b.v).toBe(0.219);
});
```

If the first test fails because the site has since been rebuilt, update the counts in this plan's Global Constraints and in the test in the same commit, and say so in the commit body.

- [ ] **Step 7: Run** `pnpm check`. Expected: exit 0.
- [ ] **Step 8: Check nothing private is in the fixture:** `grep -c "pewresearch" tests/fixtures/site-D.json` may be non-zero (links are fine); `node -e 'const d=require("./tests/fixtures/site-D.json");console.log(d.tables.faith.some(r=>"v" in r))'` prints `false`.
- [ ] **Step 9: Commit** `feat(data): site fixture with cite-only values removed (MOO-995)`.

---

### Task 5: Output shape and the figures file

**Linear:** MOO-996

**Files:**
- Create: `src/data/schema.ts`, `scripts/lib/normalize.ts`
- Test: `tests/data/normalize.test.ts`

**Interfaces:**
- Consumes: `SiteData`.
- Produces:
  - `slug(title: string): string` (lowercase, non-alphanumerics to single `-`, trimmed).
  - `normalizeBwdp(d: SiteData, resolveSourceId: (row: {src: string; u: string; area: string}) => string): Bwdp`
  - `Bwdp` zod schema and type in `src/data/schema.ts`: every top-level key of the site data except `sources` and `library`, unchanged, plus these added fields only:
    - each `measures[i]`: `kind: "acs" | "hmda"` (`hmda` when the row has no `table`), `unit: "rate" | "usd"` (`usd` for id `income`), `sourceId: string` (`acs-core`, or `hmda` for kind `hmda`).
    - each `published[i]`: `id: "p:" + slug(t)`, `sourceId: string`.
  - `ACS_CORE_ID = "acs-core"`, `HMDA_ID = "hmda"`.

- [ ] **Step 1: Write the failing tests**

```ts
test("slug", () => {
  expect(slug("Third graders who read at grade level")).toBe("third-graders-who-read-at-grade-level");
  expect(slug("Sales of Black-owned businesses (2024)")).toBe("sales-of-black-owned-businesses-2024");
});
test("adds kind, unit and sourceId to the 10 measures", () => {
  const out = normalizeBwdp(fixture, () => "x");
  expect(out.measures.find((m) => m.id === "income")).toMatchObject({ kind: "acs", unit: "usd", sourceId: "acs-core" });
  expect(out.measures.find((m) => m.id === "denial")).toMatchObject({ kind: "hmda", unit: "rate", sourceId: "hmda" });
});
test("gives the 501 published rows 81 distinct ids", () => {
  const out = normalizeBwdp(fixture, () => "x");
  expect(new Set(out.published.map((r) => r.id)).size).toBe(81);
  expect(out.published[0]!.id).toBe("p:third-graders-who-read-at-grade-level");
});
test("fails when two titles share a slug", () => {
  const clash = { ...fixture, published: [{ ...fixture.published[0]!, t: "A b" }, { ...fixture.published[0]!, t: "A-b" }] };
  expect(() => normalizeBwdp(clash, () => "x")).toThrow(/A b.*A-b|A-b.*A b/);
});
test("drops sources and library, keeps everything else", () => {
  const out = normalizeBwdp(fixture, () => "x");
  expect(Object.keys(out).sort()).toEqual(Object.keys(fixture).filter((k) => k !== "sources" && k !== "library").sort());
});
test("output passes its own schema", () => {
  expect(() => Bwdp.parse(normalizeBwdp(fixture, () => "acs-core"))).not.toThrow();
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/data/normalize.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `slug`, `Bwdp` and `normalizeBwdp`. `Bwdp` reuses the `Site*` sub-schemas with `.extend` for the added fields.
- [ ] **Step 4: Run** the same command. Expected: 6 passed.
- [ ] **Step 5: Commit** `feat(data): normalize figures into bwdp.json shape (MOO-996)`.

---

### Task 6: The source registry

**Linear:** MOO-997

**Files:**
- Create: `scripts/lib/tracked-sources.ts`, `scripts/lib/sources.ts`
- Modify: `src/data/schema.ts` (add `SourceRecord`, `LibraryEntry`, `SourcesFile`)
- Test: `tests/data/sources.test.ts`

**Interfaces:**
- Produces:
  - `TRACKED: ReadonlyArray<{ n: number; id: string; accessMode: "live"|"bulk"|"manual"; connector: string; cadence: Cadence; license: License }>` with 47 entries, `n` = 1 to 47 (site `row` minus 1).
  - `buildSources(d: SiteData, copiedAt: string): SourcesFile` where `SourcesFile = { tracked: SourceRecord[]; library: LibraryEntry[] }`.
  - `makeResolver(d: SiteData): (row: {src: string; u: string; area: string}) => string` (returns a tracked id, throws on no match).
  - `SourceRecord` per TECH_SPEC section 4 with these changes: `cadence` adds `"biennial"` and `"continuous"`; `topics` comes from splitting `sections` on commas; `lastIngested` is `copiedAt`; add `ingestKind: "site-copy" | "connector"` (always `site-copy` in S0); add `siteLastUpdated: string` (the site's `last updated`); `reportsBlackSeparately` is dropped (the site does not publish it; do not guess).
  - `LibraryEntry`: the site keys `n, p, t, w, u, k, a, c, b` unchanged, plus `id: "lib:" + slug(n)` (append `-2` to the second of the duplicated name) and `accessMode` per TECH_SPEC 6.5.

The 47 ids, in site order. Mode, connector and cadence are transcribed from the TECH_SPEC 6.6 table, row for row. License: `cite-only` for 29 and 30; `unknown` for 45 and 47; `open` for Wisconsin state agencies, County Health Rankings, Wisconsin Technical College System and National Center for Homeless Education; `public-domain` for the federal sources.

```
 1 acs-core                     17 naep                          33 nche-homeless-education
 2 acs-diaspora                 18 wi-dhs-state-health-assessment 34 eeoc-eeo1
 3 census-2020-dhc-a            19 wi-dhs-hiv-sti                35 pums-jobs
 4 census-business-nesd         20 nci-state-cancer-profiles     36 pums-families
 5 census-qwi                   21 dcf-childcare-reports         37 pums-diaspora
 6 hmda                         22 state-dept-refugee-arrivals   38 pums-childcare
 7 dpi-wisedash                 23 homeland-security-green-cards 39 dcf-licensed-directory
 8 wtcs                         24 cdc-sickle-cell               40 wi-dhs-birth-tables
 9 county-health-rankings       25 wi-dhs-wic                    41 cdc-heart-disease
10 wi-dhs-wish                  26 acs-families                  42 wi-dhs-health-tracking
11 wi-doc                       27 pums-jobs-families            43 clinicaltrials-gov-results
12 acs-more                     28 hud-homeless-count-2025       44 hud-ahar
13 pums-diaspora-economy        29 pew-religious-landscape       45 us-religion-census-2020
14 census-business-abs          30 williams-institute            46 cdc-brfss-orientation
15 hmda-loans                   31 clinicaltrials-gov            47 state-federal-reports
16 cdc-brfss                    32 acf-child-care
```

These ids are public once the server is live. Do not change them afterwards.

Resolution order for a published row (first rule that yields candidates wins; among candidates prefer one whose `topics` include the row's `area`, else the lowest `n`):
1. the row's `u` equals a tracked `link` or `data link`;
2. the row's `src` equals a tracked name;
3. alias: `/^Census Bureau, table /` means the American Community Survey rows; `Federal home loan data (HMDA)` means the HMDA rows; `Wisconsin Department of Health Services, HIV report` and `..., STI report` mean `wi-dhs-hiv-sti`;
4. one name is a prefix of the other.

Measured on the December 31 build: 277 rows resolve by rule 1, 8 by rule 2, 172 by rule 3, 44 by rule 4, 0 unresolved.

The registry id is only a pointer. The citation a user sees for a published figure is always the row's own `src` and `u` (S1 enforces this).

- [ ] **Step 1: Write the failing tests**

```ts
test("47 tracked ids, unique, kebab-case, in site order", () => {
  expect(TRACKED.map((t) => t.n)).toEqual(Array.from({ length: 47 }, (_, i) => i + 1));
  expect(new Set(TRACKED.map((t) => t.id)).size).toBe(47);
  expect(TRACKED.every((t) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.id))).toBe(true);
});
test("mode counts match the spec", () => {
  const c = (m: string) => TRACKED.filter((t) => t.accessMode === m).length;
  expect([c("live"), c("bulk"), c("manual")]).toEqual([9, 21, 17]);
});
test("cite-only licenses", () => {
  expect(TRACKED.filter((t) => t.license === "cite-only").map((t) => t.id)).toEqual(["pew-religious-landscape", "williams-institute"]);
});
test("tracked records carry the site's own words", () => {
  const s = buildSources(fixture, "2026-12-31T00:00:00.000Z");
  const hmda = s.tracked.find((r) => r.id === "hmda")!;
  expect(hmda).toMatchObject({ name: "Consumer Financial Protection Bureau, home loan data (HMDA)",
    whatItGives: "Home loan applications approved and denied", newestData: "2025",
    accessMode: "live", connector: "hmda-aggregations", tracked: true, ingestKind: "site-copy",
    lastIngested: "2026-12-31T00:00:00.000Z" });
  expect(hmda.dataUrl).toContain("ffiec.cfpb.gov/v2/data-browser-api");
});
test("278 library entries with unique ids", () => {
  const s = buildSources(fixture, "2026-12-31T00:00:00.000Z");
  expect(s.library).toHaveLength(278);
  expect(new Set(s.library.map((l) => l.id)).size).toBe(278);
});
test("library access modes follow the kind", () => {
  const s = buildSources(fixture, "x");
  const count = (m: string) => s.library.filter((l) => l.accessMode === m).length;
  expect([count("live"), count("bulk"), count("registry")]).toEqual([21, 63, 194]);
});
test("every published row resolves to a tracked source", () => {
  const resolve = makeResolver(fixture);
  const ids = new Set(TRACKED.map((t) => t.id));
  for (const r of fixture.published) expect(ids.has(resolve(r))).toBe(true);
});
test("an unknown source name fails loudly", () => {
  expect(() => makeResolver(fixture)({ src: "Nobody Institute", u: "https://nobody.example", area: "health" }))
    .toThrow("Nobody Institute");
});
test("picks the row whose topics include the area", () => {
  expect(makeResolver(fixture)({ src: "Census Bureau, table B17010B", u: "https://x.example", area: "families" })).toBe("acs-families");
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/data/sources.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `TRACKED`, the schemas, `buildSources`, `makeResolver`. `buildSources` must throw if `TRACKED[i]` and `d.sources[i].row - 1` disagree, or if the site has other than 47 rows.
- [ ] **Step 4: Run** the same command. Expected: 9 passed. If the library mode counts differ, print the kind histogram, fix the mapping (not the test) unless the site's kinds changed, and record the real counts here.
- [ ] **Step 5: Commit** `feat(data): source registry with 47 tracked and 278 library records (MOO-997)`.

---

### Task 7: Write the three files

**Linear:** MOO-998

**Files:**
- Modify: `scripts/extract-site-data.ts`, `src/data/schema.ts` (add `BuildFile`)
- Create: `data/bwdp.json`, `data/sources.json`, `data/build.json`
- Test: `tests/data/extract-cli.test.ts`

**Interfaces:**
- Produces: `runExtract(opts: { html: string; outDir: string; fixturePath: string; copiedAt: string }): BuildFile` (pure apart from writing files; the CLI's `main` calls it).
  - `BuildFile = { buildId: string; siteBuilt: string; copiedAt: string; checksum: string; counts: Record<string, number>; unofficial: string }`.
  - `siteBuilt` is `D.meta.built` verbatim. `copiedAt` is the download time as ISO. `buildId` is `copiedAt`'s date as `YYYY.MM.DD` plus `-1`. `checksum` is the sha256 hex of the written `bwdp.json` bytes. `unofficial` is exactly `Unofficial experiment by Tarik Moody. Data from the Black Wisconsin Data Project. Not operated by the Fields Institute.`
  - `copiedAt` is stored in `data/raw/fetched-at.txt` by `--fetch` and read back on later runs, so re-running without `--fetch` changes nothing.

- [ ] **Step 1: Write the failing tests** (write to a temp dir from `node:fs` `mkdtempSync`):

```ts
const html = `<script>const D=${JSON.stringify(fixtureBeforeReduce)};</script>`;

test("writes three valid files", () => {
  const build = runExtract({ html, outDir, fixturePath, copiedAt: "2026-12-31T12:00:00.000Z" });
  expect(Bwdp.parse(readJson("bwdp.json"))).toBeTruthy();
  expect(SourcesFile.parse(readJson("sources.json"))).toBeTruthy();
  expect(build.buildId).toBe("2026.12.31-1");
  expect(build.counts).toMatchObject({ places: 73, measures: 10, published: 501, tracked: 47, library: 278 });
});
test("running twice gives identical bytes", () => {
  runExtract(opts); const a = readBytes(); runExtract(opts); expect(readBytes()).toEqual(a);
});
test("a bad page writes nothing", () => {
  expect(() => runExtract({ ...opts, html: "<html></html>", outDir: emptyDir })).toThrow("const D not found");
  expect(readdirSync(emptyDir)).toEqual([]);
});
```

`fixtureBeforeReduce` is the committed fixture (already reduced; reducing twice is a no-op, which the second test also proves).

- [ ] **Step 2: Run** `pnpm vitest run tests/data/extract-cli.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `runExtract`.** Build everything in memory, validate all three with their schemas, then write. Stable output: `JSON.stringify(value, null, 1) + "\n"`.
- [ ] **Step 4: Run** `pnpm extract` then `git status --short data/`. Expected: three new files. Run `pnpm extract` again and `git status --short data/` shows no further change.
- [ ] **Step 5: Run** `pnpm check`. Expected: exit 0.
- [ ] **Step 6: Commit** `feat(data): generate bwdp.json, sources.json and build.json (MOO-998)`.

---

### Task 8: Parity test

**Linear:** MOO-999

**Files:**
- Test: `tests/parity.test.ts`

**Interfaces:**
- Consumes: the three data files and the fixture.

- [ ] **Step 1: Write the test.** A helper `expectSubset(expected, actual, path)` walks `expected` and asserts every leaf exists in `actual` with a strictly equal value, reporting the JSON path on failure.

```ts
test("every figure in the site copy is in bwdp.json unchanged", () => {
  const { sources, library, ...rest } = fixture;
  expectSubset(rest, bwdp, "$");
});
test("every tracked source keeps the site's name, links and dates", () => {
  fixture.sources.forEach((s, i) => expect(sourcesFile.tracked[i]).toMatchObject({
    name: s.source, whatItGives: s["what it gives"], pageUrl: s.link,
    newestData: s["newest data"], siteLastUpdated: s["last updated"] }));
});
test("every library entry is unchanged", () => {
  fixture.library.forEach((l, i) => expectSubset(l, sourcesFile.library[i], `$.library[${i}]`));
});
test("build.json checksum matches the file on disk", () => {
  expect(sha256(readFileSync("data/bwdp.json"))).toBe(build.checksum);
});
```

- [ ] **Step 2: Prove it can fail.** Temporarily change one digit in `data/bwdp.json` (for example `0.2727` to `0.2728`). Run `pnpm vitest run tests/parity.test.ts`. Expected: FAIL naming `$.places[0].m.own.b.v` and the checksum test. Restore with `git checkout data/bwdp.json`. Run again. Expected: 4 passed.
- [ ] **Step 3: Commit** `test(data): parity between site copy and generated files (MOO-999)`.

---

### Task 9: Source audit

**Linear:** MOO-1000

**Files:**
- Create: `scripts/audit-sources.ts`
- Test: `tests/data/audit.test.ts`

**Interfaces:**
- Produces: `auditSources(s: SourcesFile, bwdp: Bwdp): string[]` (list of problems, empty when clean). CLI prints `audit:sources OK: 47 tracked, 278 library, 501 published rows linked` and exits 0, or prints each problem and exits 1.

Checks: exactly 47 tracked and 278 library; ids unique across both lists; every record has non-empty `name` (library: `n`), `pageUrl`/`u` that parses as an `https:` or `http:` URL; every tracked record has a `connector`; mode counts 9/21/17; every `published[i].sourceId` and `measures[i].sourceId` names a tracked id; no cite-only source is the `sourceId` of any published row or measure. The live-allowlist check from TECH_SPEC 6.6 is added in S4 with `src/live/registry.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
test("clean data has no problems", () => {
  expect(auditSources(sourcesFile, bwdp)).toEqual([]);
});
test("reports a missing tracked source", () => {
  expect(auditSources({ ...sourcesFile, tracked: sourcesFile.tracked.slice(1) }, bwdp)).toContain("expected 47 tracked sources, found 46");
});
test("reports a figure pointing at an unknown source", () => {
  const bad = { ...bwdp, published: [{ ...bwdp.published[0]!, sourceId: "nope" }] };
  expect(auditSources(sourcesFile, bad)[0]).toMatch(/published.*nope/);
});
test("reports a figure pointing at a cite-only source", () => {
  const bad = { ...bwdp, published: [{ ...bwdp.published[0]!, sourceId: "pew-religious-landscape" }] };
  expect(auditSources(sourcesFile, bad)[0]).toMatch(/cite-only/);
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/data/audit.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `auditSources` and the CLI.
- [ ] **Step 4: Run** `pnpm audit:sources`. Expected: `audit:sources OK: 47 tracked, 278 library, 501 published rows linked`, exit 0. Then `pnpm check`. Expected: exit 0.
- [ ] **Step 5: Run the `source-verifier` subagent** on the stage's diff with this instruction: pick 12 figures from `data/bwdp.json` (4 Census, 4 published, 2 home-loan, 2 from tables), open each cited link, report mismatches only. Paste its report into the Linear issue.
- [ ] **Step 6: Commit** `feat(data): source audit script (MOO-1000)`.

## Stage exit

`pnpm check` and `pnpm audit:sources` both exit 0 on a clean checkout with the network off. Show both commands and their output.

## Known gaps, on purpose

- The site keeps a few per-measure footnotes in its page code (`const NOTE = {...}`), not in its data. They are JavaScript, not JSON, so copying them safely needs its own parser. Not copied in S0; follow-up issue MOO-1018.
- `reportsBlackSeparately` from the spec is not populated: the site does not publish it.
