# S4a Census Check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A scheduled job asks the Census Bureau for the tables behind the nine core measures, compares each result with the site's figure, and answers say whether the figure was checked and when.

**Architecture:** This is the first connector of stage S4, pulled ahead of S3. The Census source is a *bulk* source (TECH_SPEC 6.1): a job fetches it on a schedule; the server never calls the Census while answering. The job runs in GitHub Actions, writes its findings to generated files, and opens a pull request. The server reads those files at start-up, like the rest of `data/`.

**Tech Stack:** TypeScript, zod 4, vitest, tsx, GitHub Actions. No new dependency: Node's built-in `fetch`.

**Spec:** `docs/TECH_SPEC.md` 6.1, 6.2, 6.6 row 1, 7.3; `docs/DESIGN_NOTES.md` (wins where they differ); `plans/S2-S4-outline.md` S4.

## Global Constraints

- Never estimate, extrapolate, or forecast. Numbers come only from data/bwdp.json or live connectors.
- Never edit data/bwdp.json by hand.
- **The site's value wins.** The site's figure is what gets served. A different Census result goes to a report for Tarik; nothing is replaced without his approval.
- Reliability `q` is published by the site; do not recompute it.
- `q: low` values stay withheld; the check does not reveal them.
- The only Census address the job may call is `https://api.census.gov/data/{year}/acs/acs5`, registered in `src/live/registry.ts`. Years: `2024` (2020-2024) and `2019` (2015-2019).
- The Census key lives only in the GitHub secret `CENSUS_API_KEY`. Tarik creates it. It is never logged, never written to a fixture or a file, never sent to the box.
- Tests never use the network: every Census answer the tests need is a recorded fixture with the key removed.
- Tables: B25003B (`own`), B17001B (`poverty`), B17020B (`childpov`), C15002B (`bachelors`, `nodiploma`), C27001B (`uninsured`), B28009B (`nobroadband`), C23002B (`unemployed`), B19013B (`income`).
- Scope: Black current (`b`) and Black prior (`pb`) only, for the state and 72 counties. The site names no table for everyone, Hispanic, Asian or White figures, so those cannot be checked yet.
- Every tool keeps returning both `content[0].text` (the full answer) and `structuredContent` (Envelope).

## Review Focus

- The Census service is unreachable (it was on 2026-12-31, from two networks): the job fails with a clear message, writes nothing, and opens no pull request. Yesterday's check results stay.
- The Census returns a special code instead of a number (`-666666666` and its relatives mean "no estimate"): recorded as "Census publishes no figure", never compared, never shown as a value.
- A margin the Census marks as not applicable (`-555555555`, `-222222222`): recorded as no margin, not as a negative margin.
- The site withholds a place (`q: low`) while the Census has a figure: the report says so; the answer still says "not published for this place".
- A figure matches on value and differs on margin: reported as a margin difference, not as a match.

---

### Task 1: Prove one figure by hand before building anything

**Files:** Create `docs/research/acs-recipes.md`.

**Produces:** for each of the nine measures, the exact cells that make the top and bottom of the rate, and the margin formula, each proven against the site's state figure for both periods.

- [x] **Step 1:** Tarik requests a free key at `https://api.census.gov/data/key_signup.html` and adds it as the repository secret `CENSUS_API_KEY`. He also exports it in his own shell for this task; Claude never sees or types it.
- [x] **Step 2:** Confirm the service answers: one request for `group(B25003B)`, Wisconsin, 2024. **Stop here if it does not answer.**
- [x] **Step 3:** For `own`: owner-occupied ÷ occupied units must give 27.3% and base 134,171 (2020-2024) and 25.5% and 132,136 (2015-2019). Work out which margin formula reproduces the site's 0.9 and 0.8.
- [x] **Step 4:** Repeat for the other eight measures at state level. Write each recipe and its proof into the file.
- [x] **Step 5:** Any measure whose site figure cannot be reproduced gets a line saying so, with both numbers. It is left out of Tasks 3 to 6 and goes in the report for Jason.

**Done when:** the file lists nine measures, each marked reproduced or not, with the numbers side by side.

### Task 2: Connector contract and the allowed address

**Files:** Create `scripts/ingest/types.ts`, `src/live/registry.ts`, `tests/live/registry.test.ts`. Modify `scripts/audit-sources.ts`.

**Interfaces:**
- Produces: `SourceConnector`, `RawArtifact`, `NormalizedRecord`, `ValidationReport` exactly as TECH_SPEC 6.2.
- Produces: `LIVE_ENDPOINTS: readonly { id: string; sourceIds: string[]; urlPattern: RegExp; timeoutMs: 10000; maxBytes: 2097152; attribution: string }[]` and `allowedFetch(id: string, url: string, options?): Promise<string>` (the body as text), which throws on an unlisted address, a redirect, a non-200 answer, a slow answer or an oversized one. No error carries the query string.

- [x] **Step 1:** Failing tests: an unlisted address throws; a listed one passes through to a stubbed `fetch`; a body over 2 MB throws; an answer slower than 10 s throws.
- [x] **Step 2:** Implement. `pnpm audit:sources` gains a check that every entry's `sourceIds` exist in `data/sources.json`.
- [x] **Step 3:** `pnpm check && pnpm audit:sources` pass. Commit.

### Task 3: The Census connector

**Files:** Create `scripts/ingest/acs.ts`, `scripts/ingest/acs-recipes.ts`, `tests/ingest/acs.test.ts`, `tests/fixtures/acs/` (one recorded answer per table and year for the state and for counties, plus one error answer).

**Interfaces:**
- Consumes: Task 1's recipes; Task 2's `allowedFetch` and types.
- Produces: `acsConnector: SourceConnector` with `id: "acs-summary-5yr"`, `sourceIds: ["acs-core"]`, `mode: "bulk"`, `schedule: "annual"`.

- [x] **Step 1:** Failing tests from fixtures: `parse` gives `own` for the state as 0.2727 (to four places) with base 134,171 and period `2020-2024`; a `-666666666` estimate gives no value; a `-555555555` margin gives a null margin; a missing key gives an error that does not contain the address's query string.
- [x] **Step 2:** Failing tests for `validate`, one per invariant in TECH_SPEC 6.2.
- [x] **Step 3:** Implement `fetch`, `parse`, `validate`. Record fixtures with a script step that strips `key=` before writing.
- [x] **Step 4:** `pnpm check` passes. Commit.

### Task 4: Compare with the site and write the findings

**Files:** Create `scripts/ingest/compare.ts`, `scripts/check-sources.ts`, `tests/ingest/compare.test.ts`. Modify `package.json` (`"check:sources": "tsx scripts/check-sources.ts"`), `.gitignore` (`data/candidate/`).

**Interfaces:**
- Produces: `compare(site, census): Finding[]` where `Finding = { placeId; measureId; group: "b" | "pb"; period; outcome: "match" | "value-differs" | "margin-differs" | "census-has-none" | "site-withholds" | "not-checked"; site: { v; m }; census: { v; m } | null }`.
- Produces: `data/checks.json` (committed, generated): `{ checkedAt: string; source: "acs-core"; findings: Finding[] }` with only outcome, ids and period for `site-withholds` rows (no Census value).
- Produces: `data/candidate/acs-core-report.md` (not committed; attached to the pull request text).

- [x] **Step 1:** Failing tests, one per outcome, plus: a value is a match when the Census figure, rounded to the precision the site stores (four decimals for a rate and its margin, whole dollars for income), equals the site's stored figure exactly. Never compare displayed text: the site stores 0.0925 where the raw Census ratio may be 0.09246, and the two display differently.
- [x] **Step 2:** Implement. The report groups findings by outcome, differences first, in plain English, with both numbers and the table link.
- [x] **Step 3:** `pnpm check` passes. Commit.

### Task 5: Say it in the answers

**Files:** Modify `src/data/load.ts`, `src/core/types.ts`, `src/server/envelope.ts`, `docs/TECH_SPEC.md` 7.3, tool tests that pin text.

**Interfaces:**
- Consumes: `data/checks.json` (optional file; absent means no value says it was checked).
- Produces: on each Envelope value, `check?: { outcome: Finding["outcome"]; checkedAt: string }`. In text, one line under the sources: `Checked against the Census Bureau's own data on <date>: <n> of <m> figures here match.` and, for any difference, `The Census Bureau's own data gives <x> for <place>; this server shows the site's figure.`

- [x] **Step 1:** Failing tests: with a fixture `checks.json`, `get_measure own/state` text carries the checked line and the value carries `check.outcome: "match"`; with a `value-differs` finding the second sentence appears and the served value is still the site's; without the file the text is byte-identical to today's.
- [x] **Step 2:** Implement. The "copied from the site on" wording stays: it is still true.
- [x] **Step 3:** `pnpm check`, `pnpm audit:sources`, `pnpm smoke` pass. Commit.

### Task 6: Run it on a schedule

**Files:** Create `.github/workflows/source-check.yml`. Modify `README.md`, `CLAUDE.md`.

- [x] **Step 1:** Workflow: monthly and by hand; `CENSUS_API_KEY` from secrets; runs `pnpm check:sources`; if `data/checks.json` changed apart from `checkedAt`, opens a pull request whose text is the report. If the Census does not answer, the run fails and opens nothing.
- [x] **Step 2:** Rehearse by hand. Close the rehearsal pull request unmerged.
- [x] **Step 3:** Commit through a pull request.

### Task 7: The first real run

- [x] **Step 1:** Run for real. Tarik reads the report and merges the pull request.
- [x] **Step 2:** Confirm on the live server that `get_measure own/state` carries the checked line.
- [x] **Step 3:** Add any differences to the note for Jason. Write the decision entry and a learning-log entry. Close the Linear issues with evidence.

---

## Changes after independent review (2026-12-31)

An independent reviewer read this plan against the spec and the code. Each point below was checked against the code and is binding on the task named.

**Task 3 (connector)**
- `RawArtifact.url` and `source.url` never hold the query string. Links to tables are built the way `censusUrl` in `src/core/measures.ts` builds them.
- Stop with a clear message if `meta.period` is not `2020-2024` or `meta.prior` is not `2015-2019`: the years `2024` and `2019` are fixed to those periods.
- TECH_SPEC 6.2's "if `n < 100`, `q` is at least `care`" is not applied: connectors do not compute `q`. A value more than 5 times the margin away from the site's is flagged in the report; it does not stop the run.
- Add a county parsing test (72 rows, three-digit place ids, no state row).

**Task 4 (compare and report)**
- Outcomes for missing site figures: a rate whose site value is `null` or `q: low` is `site-withholds`; `income` prior is `not-checked`. In both cases no Census value is written, to `checks.json` or to the report. Test that the report text for such a row contains no number.
- Each finding stores the site's value, margin and period it was compared with.
- The `Finding` type and its zod schema live in `src/data/checks-schema.ts`, not in `scripts/` (the build only compiles `src/`).
- A test runs the whole job with a fake key and asserts that no file written and no line printed contains it.

**Task 5 (answers)**
- `data/checks.json` is added to `.dockerignore` and to the `Dockerfile` `COPY` line, and an empty valid one (`findings: []`) is committed in this task so the image builds before the first real run.
- At load, a finding is dropped when its stored site value, margin or period no longer equals the current figure. The nightly site check can change a figure; an old "match" must not survive that.
- A missing file means no value says it was checked. A malformed file stops start-up, like the other data files.
- The sentence counts only figures that were compared and says what they are: `Checked against the Census Bureau's own data on <date>: the <n> Black-resident figures here match.` A difference names the measure, place and period.
- Tests use a fixture checks file, never the real `data/checks.json`, so a data pull request cannot break them. Re-run the 40,000-character limit tests with checks present.
- Update TECH_SPEC 7.3 and 12 and `docs/DESIGN_NOTES.md`: "checked" may be said only of a figure a connector has fetched and compared, with the date.

**Task 6 (schedule)**
- The key is set only on the step that fetches. The pull request text is the report, which is built without the key; cap it at 60,000 characters with a line saying it was cut.
- Reuse one branch (`source-check/acs-core`) so unmerged pull requests do not pile up.

---

## Decisions for Tarik

1. **When the Census and the site disagree, what does an answer show?** Recommended, and what the design already says: the site's figure, with a plain line giving the Census figure beside it.
2. **First slice is Black figures only** (current and prior). The comparison groups wait until we know which tables the site used.

## Linear issues to create on approval

| Title | Plan task | Acceptance check |
|---|---|---|
| S4a.1 Reproduce the nine core figures by hand | 1 | Nine measures marked reproduced or not, numbers side by side |
| S4a.2 Connector contract and allowed address | 2 | An unlisted address is refused in a test |
| S4a.3 Census connector | 3 | State homeownership parses to 27.3% from a recorded answer |
| S4a.4 Compare and report | 4 | One test per outcome; a report in plain English |
| S4a.5 Answers say what was checked | 5 | Live answer carries the checked line; site's figure still served |
| S4a.6 Scheduled check | 6 | A rehearsal run opens a pull request |
| S4a.7 First real run | 7 | Report read by Tarik; differences added to the note for Jason |
