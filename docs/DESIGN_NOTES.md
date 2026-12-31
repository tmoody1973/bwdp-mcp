# Design notes: bwdp-mcp

Date: 2026-12-31. Status: approved by Tarik on 2026-12-31.

These notes settle the open points in `docs/PRD.md` and `docs/TECH_SPEC.md`. Where
they disagree with those documents, these notes win until the PRD and spec are
edited to match (the edit list is in section 9). Decision records are in
`docs/decisions/`.

## 1. Intent

Show Jason Fields what becomes possible when the Black Wisconsin Data Project can be
asked questions by an AI assistant. Tarik and Jason are friends. This is an
experiment: the Fields Institute has not adopted or commissioned it.

What Jason should take away: his data is trustworthy enough to hand to an AI, and it
reaches people in tools they already use, with nothing changed on his side.

Scope is the full plan ("the full experience"): 14 tools, 5 in-chat panels, our own
fetching for all 47 tracked sources, then an OpenUI dashboard app.

## 2. The demo this must support

In Claude, about five minutes, available from the moment the server is live:

1. "How has Black homeownership in Wisconsin changed?" 27.3%, up 1.8 points, flagged
   as a real change, Census table linked. (`explain_change`)
2. "Which counties have the lowest Black child poverty, and can I trust those
   numbers?" Dane at 21.9%, a ranking, small or unreliable counties held back with
   the reason. (`compare_counties`)
3. "How many more Black homeowners would it take to match the White rate?" 60,900
   households. (`calculate_gap`)
4. "Where can a Black business owner in Milwaukee get a loan?" Programs from the
   site's directory. (`find_business_support`)
5. "What will poverty be in 2030?" It refuses and says why.

Added as later stages land: the panels for moments 1 to 4, and a sixth moment,
"What trials are recruiting in Milwaukee right now?", answered live.

## 3. Goals, non-goals, anti-goals

**Goals**
- Every value on the site build of 2026-12-31 is answerable, with its source.
- All 14 tools, 5 views, 5 prompts and 7 resource templates in the PRD.
- All 47 tracked sources registered; every source the spec marks live or bulk
  fetched by our own connector; manual sources recorded with a review date.
- Live at `https://bwdp.moodyco.dev/mcp`, demo-ready before source fetching starts.

**Non-goals**
- The intake loop for new figures and a second approver (section 10).
- Changing the website, or asking its maintainer to change anything.
- User accounts, forecasting, a new public website (PRD non-goals stand).
- Listing in a connector directory.

**Anti-goals** (failure even if it runs)
- Any number that is not from the site's data or a live connector. No estimates,
  forecasts or model maths.
- A figure shown without its source and period.
- Passing as an official Fields Institute service.
- The demo breaking because the live website changed that morning.
- A fetched number silently replacing a figure the site publishes.

## 4. Constraints

- Tarik does not control the website's data; someone else maintains it, and we
  cannot see how its figures are calculated. The site is the home of the data.
- Product rules in the PRD and the hard rules in `CLAUDE.md` all apply.
- Hosting is the existing Hetzner box, which runs Coolify and about 40 other
  containers. Disk was 81% full on 2026-12-31 (15 GB free). Ports 80 and 443 belong
  to Coolify's proxy. Nothing is installed or changed there without Tarik's yes.
- The repository is public: `github.com/tmoody1973/bwdp-mcp`. No secrets, server
  addresses or personal contact details in it.
- Three sources are cite-only: Pew, the UCLA Williams Institute and the 2020 U.S.
  Religion Census. PRD section 10 and spec section 12 forbid copying their figures into
  our data or the repository. The Religion Census was added because its publisher's
  FAQ allows using its data but not reposting it.

## 5. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | The spec's structure, trimmed to the data copy, 11 tools and 2 views. | Soonest demo. No live answers, no independence from the site. |
| B | One small server that reads the website live at start-up. | Breaks without warning if the page changes. Nothing carries over. |
| **C (chosen)** | The full spec. | 30 connectors to build and prove against a site whose methods we cannot see. |

Claude recommended A plus one live source. Tarik chose C. Claude set the build order
(section 7) so a live, demonstrable server exists before connector work begins.

## 6. Decisions

Decided by Tarik:
- Full scope (C).
- Host on the existing box through Coolify, at `bwdp.moodyco.dev`.
- Public repo under `tmoody1973`.
- Tarik alone approves data updates, including new Census releases.
- The demo in section 2.
- Generative UI matters: the in-chat panels, then an OpenUI dashboard app.

Recommended by Claude, accepted by Tarik:
- Toolkit generation 2.x: `@modelcontextprotocol/server`, `/node`, `/express` at
  2.x with `@modelcontextprotocol/ext-apps` 2.x, zod 4.2 or newer. No 1.x packages.

Claude's calls (not yet confirmed by Tarik; reject any of them):

*Data*
- The site's value is what gets served. When a connector's result differs, the
  difference goes to `data/candidate/` and a report for Tarik; nothing is replaced
  without his approval.
- The site extract is committed at `tests/fixtures/site-D.json` so the parity test
  runs in CI, with the cite-only tables (`faith`, `lgbtq`) reduced to a description,
  a short quote and a link. Parity covers everything else. `data/raw/` stays ignored.
- Dates are labelled for what they are. Until a connector has fetched a source
  itself, `lastIngested` is the date we copied the value from the site, and text
  output says "copied from the site on <date>", never "verified" or "checked".
  "Checked" may be said only of a figure a connector has fetched and compared, with
  the date of that comparison.
- A nightly job compares the committed extract with the live site and opens a pull
  request showing which figures moved.

*Server*
- The server says what it is: README, server instructions and `list_catalog` state
  "Unofficial experiment by Tarik Moody. Data from the Black Wisconsin Data Project.
  Not operated by the Fields Institute." until Jason says otherwise.
- `PUBLIC_SERVER_URL` is read from the environment at start-up. In production the
  server refuses to start without it. The view domain is computed from it.
- A tool gets `_meta.ui.resourceUri` only once its view exists.
- Every tool is annotated read-only and idempotent.
- Tool names and argument names are frozen once the server is public. A change
  needs a new name; the old one keeps working.
- Free-key APIs come last and stay switched off until Tarik supplies keys.

*Delivery*
- Deploys run tests first: GitHub runs the checks, and only on success tells
  Coolify to build and release. Coolify's own "deploy on every push" stays off.
- Rollback is Coolify's redeploy of the previous build.
- Caddy, `docker-compose.yml`, `deploy.sh`, the SSH deploy workflow and the
  new-server runbook are not used. They were removed from the repo in S2 and remain in its git history.
- Connector ingest runs in GitHub Actions, not on the server, because of the disk.
- CI runs on Node 22, matching the Docker image.
- Linear issues per task are kept, as KICKOFF asks. Tarik must sign in to Linear
  before planning starts; without it, tasks live in the plan files only.

## 7. Stages

| Stage | Scope | Done when |
|---|---|---|
| **S0 Data copy** | `scripts/extract-site-data.ts`, zod schemas, `data/bwdp.json`, `data/sources.json` (47 + 278), `data/build.json`, parity test. | Every non-cite-only value in the committed extract equals the normalized output. `pnpm check` and `pnpm audit:sources` pass. |
| **S1 Core server** | Tools 1 to 11, 13 and 14 from the site's data; text and Envelope output; stdio and HTTP; prompts; resources; `/healthz`; rate limit; golden questions. | The five demo questions pass as tests. PRD Case 7 text check passes. Works in Claude Code and MCP Inspector. |
| **S2 Live** | CI workflow, Coolify app, domain, nightly site-changed check. | `/healthz` green from outside. A claude.ai custom connector runs the five moments. Rollback tried once. **Demo-ready from here.** |
| **S3 Views** | All 5 views, inline and full screen, app tools, light and dark. | Each renders in the basic host at 360 px and 1280 px with no console or CSP errors, and in claude.ai. |
| **S4 Sources** | Connector interface, live allowlist, `query_source`; 9 live then 21 bulk connectors, one issue each; manual-source review records; ingest workflows. | Each connector has recorded fixtures and either reproduces the site's figure or has a written mismatch report. `get_data_status` covers all 47. |
| **S5 Dashboard** | Separate repo: OpenUI dashboard app connected to this server. | Planned in its own design round after S2. |

S0 and S1 are spec P0 and P1. S2 is P4 moved earlier. S3 is P3. S4 is P2.
`search_library` and `search_clinical_trials` move into S1 because the site's data
already holds the 278 library entries and 890 studies; only `query_source` needs
connectors.

## 8. Left to the builder

- File layout inside `src/`, following spec section 3.
- How the nightly check and mismatch reports summarise what changed.
- The exact Coolify settings and deploy trigger, looked up in current Coolify docs.
- View internals, within spec section 9 and `.claude/rules/views`.
- The order of connectors inside S4, simplest live sources first.
- Connector names: use the spec section 6.6 table; fix the four name mismatches in
  section 3 of the spec to match it.
- Test names and fixture layout.

## 9. Edits owed to the PRD and spec after approval

| Where | Change |
|---|---|
| PRD 1, 3 | State that this is an unofficial experiment for Jason Fields. |
| PRD 8 | Dane child poverty is 21.9%. U.S. Black bachelor's rate is 25.4% (site value; confirm unrounded). Case 2 must not call `query_source` on a bulk source. Case args use `measures`/`targets`. |
| PRD 12 | Replace P0 to P4 with S0 to S5. |
| PRD 13 | Close questions 2 and 3 (Tarik approves; free-key APIs last). |
| Spec 2 | 2.x package names and imports. |
| Spec 6 | Site-value-wins rule. Library remainder is 194. Reconcile the live allowlist (6 entries) with the 9 live sources; add NAEP; settle DCF directory as bulk. |
| Spec 7.2 | Unofficial-experiment statement. |
| Spec 7.4, 9.1 | `idempotentHint` on every tool. Tool-name freeze rule. |
| Spec 9.5 | `PUBLIC_SERVER_URL` is a start-up check, not a build-time one. |
| Spec 12, 13 | Cite-only tables stripped from the fixture; parity fixture path; honest date labels. |
| Spec 14 | Coolify hosting, test-gated deploy, Coolify rollback, ingest in Actions. Remove Caddy and SSH deploy. |
| Spec 15, `CLAUDE.md` | SDK line, deploy and rollback commands. |
| Spec 16 | Acceptance per stage S0 to S4; S1 lists 13 tools. |
| KICKOFF | Add a note at the top pointing here. |

## 10. What comes next if Fields adopts it

Written down so it is not lost, not built now: the intake loop (suggest a figure,
automatic source check, proposed change, approval, nightly link check across all 278
library entries), a second approver, a move to a Fields Institute address, and a
decision on whether the data's home stays the website or moves to a shared dataset
that feeds both.

## 11. What S0 changed (2026-12-31)

Where the build now differs from the PRD and spec:

- Cite-only is three sources. The guard follows the source (publisher name or web
  address) wherever a record appears, and runs before any file is written.
- The 10 rows of church counts by denomination are not copied. Title, column heads,
  note and link are kept.
- Figures are matched to sources through a table list on each Census source. A table
  no source lists stops the copy.
- Spec 6.6 row 12 left out tables B19301B, B20017B and B22005B. They are added.
- `reportsBlackSeparately` is left out. The site does not publish it.
- There is no review record per source yet. The check that live sources are on an
  approved list of web addresses arrives in S4.
- Date fields are named `siteBuilt`, `copiedAt` and `lastIngested`.
- Update frequency can also be `biennial` or `continuous`. Source records also carry
  `ingestKind` (how the record was loaded) and `siteLastUpdated`.
- The general Census source is `acs-core`.
- Published figures may only be marked `ok` or `care`. A `low` one stops the copy so
  a person decides how to show it.
- 583 place values marked `low` are empty placeholders. S1 must withhold them
  (decision 007).
- The two handoff workflows run only by hand until S2 replaces them.
