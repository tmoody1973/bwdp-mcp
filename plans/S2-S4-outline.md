# S2 to S4 Outline

These are outlines, not build plans. Each stage gets a full plan (same format as S0 and S1) at the start of its own session, because each depends on what the stage before it actually produced. S5 (the dashboard) lives in a separate repo and gets its own design round after S2.

## S2 Live

**Goal:** `https://bwdp.moodyco.dev/mcp` answers the five demo questions from claude.ai, and a push to `main` can only reach the server after the tests pass.

**Order matters: nothing touches the server until Tarik says go.**

| # | Task | Done when |
|--:|---|---|
| 1 | `Dockerfile` (multi-stage, `node:22-slim`, non-root, `HEALTHCHECK` on `/healthz`) and `.dockerignore` | `docker build` succeeds locally; `docker run` answers `/healthz`; image under 200 MB |
| 2 | `.github/workflows/ci.yml`: `pnpm check` and `pnpm audit:sources` on every PR and push to `main`, Node 22 | Break one test on a branch, watch the check go red, revert |
| 3 | Create the public GitHub repo `tmoody1973/bwdp-mcp` and push. **Needs Tarik's yes: publishing is not undoable in practice** | Repo is public; CI is green on `main` |
| 4 | Branch protection on `main` requiring the CI check (manual GitHub setting, handed to Tarik) | A PR with a red check cannot merge |
| 5 | Coolify app from the public repo, domain `bwdp.moodyco.dev`, `PUBLIC_SERVER_URL` and `NODE_ENV=production` set, auto-deploy off. **Needs Tarik's yes: this changes the production box.** Look up the current Coolify docs first (deploy webhook, API token, health checks) | `/healthz` is green from outside the box |
| 6 | `.github/workflows/deploy.yml`: after CI passes on `main`, call the Coolify deploy webhook. Tarik adds the two secrets himself | A merged PR deploys; a failing one does not |
| 7 | Roll back once on purpose (redeploy the previous build in Coolify) | The earlier build answers `/healthz` with the earlier `buildId` |
| 8 | Nightly site-changed check: a scheduled workflow runs `pnpm extract --fetch`; if any committed file changes, it opens a PR with the diff | A forced change in a fork produces a PR |
| 9 | Connect claude.ai as a custom connector and run the five demo moments; add install steps to the README | Screenshots or transcripts of all five |

Risks to settle in the full plan: disk on the box is 81% full (image size and build cache matter); Coolify's webhook and token model must be read from current docs, not memory; the rate limiter needs the real client address from Coolify's proxy.

## S3 Views

**Goal:** the five views (`brief`, `county-compare`, `find-help`, `gap-calculator`, `sources`) render inline and full screen, in light and dark, at 360 px and 1280 px.

Before planning: install the `mcp-apps` plugin and read the `create-mcp-app` skill; hunt for design files; look up ext-apps 2.x with Context7.

| # | Task |
|--:|---|
| 1 | Shared view runtime (`src/views/shared`): app setup with handlers and app tools registered before `connect()`, host tokens only, stat tile, bar chart, badge |
| 2 | Vite single-file build per view; server reads the HTML at boot; `registerAppResource` with `ui.csp: {}` and the computed `ui.domain` on the returned content item |
| 3 to 7 | One task per view, each adding `_meta.ui.resourceUri` to its tools and a Playwright screenshot set (2 themes x 2 widths) |
| 8 | App tools `set_place` and `set_measure` |
| 9 | Visual QA with the `view-reviewer` subagent; bundle budget check (under 150 KB gzip each) |

The Envelope from S1 is the views' only input. If a view needs a field the Envelope lacks, the Envelope changes first, with its tool tests.

## S4 Sources

**Goal:** the server fetches the tracked sources itself, compares each result with the site's figure, and reports differences instead of hiding them.

| # | Task |
|--:|---|
| 1 | `SourceConnector` interface, `data/candidate/` writer and the mismatch report format (TECH_SPEC 6.2) |
| 2 | `src/live/registry.ts` allowlist, 15-minute cache, 10-second timeout, 2 MB cap, the hourly `query_source` rate limit |
| 3 | `query_source` tool (the 14th) and the live-allowlist check in `pnpm audit:sources` |
| 4 to 12 | The 9 live connectors, one issue each, using the `add-source-connector` skill, each with recorded fixtures (200 and error responses) so CI never calls out |
| 13 to 33 | The 21 bulk connectors, one issue each, largest first (American Community Survey feeds 143 published rows and all 10 core measures; County Health Rankings 128; WISEdash 84) |
| 34 | Review records for the 17 by-hand sources |
| 35 | Ingest workflows in GitHub Actions; `get_data_status` starts reporting real fetch dates and staleness |
| last | Free-key sources, switched off until Tarik supplies keys |

Rule carried from the design: the site's figure is what gets served. A connector that disagrees writes a report for Tarik; it never replaces the figure on its own. Bar proposed for calling S4 done: at least 40 of 47 sources reproduce the site's figures or have a written explanation of the difference.
