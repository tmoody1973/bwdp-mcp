# Tech Spec: `bwdp-mcp`

**Black Wisconsin Data MCP server with MCP Apps (SEP-1865)**
**Version:** 0.1 (draft for build) · **Date:** December 31, 2026
**Companion:** [PRD.md](PRD.md) · **Source catalog:** [sources_catalog.md](sources_catalog.md)

---

## 1. What we are building

A TypeScript MCP server that serves the Black Wisconsin Data Project to any MCP host. The server exposes 14 model tools, 5 MCP App views, 5 prompts, and 7 resource templates. It covers the 47 tracked data sources (live API, bulk ingest, or manual review) and the 278-entry source library (registry records).

The codebase also contains the ingest pipeline that keeps the data current: a set of source connectors that run on a schedule, validate every record, and write a versioned dataset with provenance. The whole project is built in Claude Code, with a written context system (`CLAUDE.md`, `.claude/rules/`, `.claude/agents/`), Linear for task tracking, and plan mode for each phase.

![Architecture](architecture.png)

### Key decisions

| Decision | Choice | Why |
|---|---|---|
| UI standard | MCP Apps (`_meta.ui.resourceUri`, MIME `text/html;profile=mcp-app`) | It is the official, vendor-neutral extension. Claude, ChatGPT, VS Code, and Goose support it. The older OpenAI Apps SDK names are aliases now. |
| SDK | Pin the 2.x split packages (`@modelcontextprotocol/server`, `/node`, `/express`) with `@modelcontextprotocol/ext-apps` 2.x | Mixing 1.x and 2.x packages causes subtle capability bugs. Do not mix 1.x packages in; record the line in `CLAUDE.md`. |
| Server language | TypeScript, Node 22 | Same SDK as the official examples; the site's data is already JavaScript; types catch schema drift. |
| Data storage | Normalized JSON snapshot (`data/bwdp.json`, `data/sources.json`) plus a live connector layer | Data fits in memory (< 2 MB). No database to run. Live queries only for sources with stable APIs. |
| Transports | Streamable HTTP at `/mcp` (stateless) + stdio (`--stdio`) | Claude Desktop local testing uses stdio; claude.ai and ChatGPT need remote HTTPS. |
| Views | One bundle per view, React 19 + a small SVG chart component, Vite + `vite-plugin-singlefile` | Each `ui://` resource must be a single HTML file. Recharts adds ~120 KB gzip; custom SVG bars keep views under 100 KB. |
| Styling | Host CSS variables (`--color-background-primary`, `--font-text-md-size`, …) with the site's serif accent | Native look in Claude and ChatGPT, light and dark for free, no hard-coded colors. |
| Non-UI hosts | Every tool returns a full `content[0].text` answer | Claude Code does not render MCP Apps. It reads the text or the `structuredContent` JSON. |

## 2. Stack and versions

| Layer | Package / tool | Version rule |
|---|---|---|
| Runtime | Node.js | 22 LTS |
| Language | TypeScript | 5.7+, `strict: true` |
| MCP SDK | `@modelcontextprotocol/server`, `@modelcontextprotocol/node`, `@modelcontextprotocol/express` | 2.x; pin exact |
| MCP Apps | `@modelcontextprotocol/ext-apps` | 2.x; pin exact |
| Schemas | `zod` | ≥ 4.2 (ext-apps 2.x requires Standard JSON Schema output) |
| HTTP | `express` + `cors` (via `createMcpExpressApp` from `@modelcontextprotocol/express`) | latest |
| Views | `react`, `react-dom`, Vite, `vite-plugin-singlefile` | latest stable |
| Tests | `vitest`, `@playwright/test`, `tsx` | latest |
| Lint/format | `eslint`, `prettier` | latest |
| Ingest | `tsx` scripts, GitHub Actions, `xlsx`, `csv-parse`, `pdf-parse` (manual review only) | pinned |
| Hosting | Docker image run by Coolify on the existing Hetzner box (§14) | — |

Do not mix 1.x packages (`@modelcontextprotocol/sdk`) with the 2.x line. Verify exact versions and APIs with Context7 before coding.

| Symbol | 2.x import |
|---|---|
| `McpServer` | `@modelcontextprotocol/server` |
| `StdioServerTransport` | `@modelcontextprotocol/server/stdio` |
| `NodeStreamableHTTPServerTransport` (was `StreamableHTTPServerTransport`) | `@modelcontextprotocol/node` |
| `createMcpExpressApp` | `@modelcontextprotocol/express` |
| `registerAppTool`, `registerAppResource`, `RESOURCE_MIME_TYPE` | `@modelcontextprotocol/ext-apps/server` (2.x) |

Tool `inputSchema` is a `z.object({...})`, not a raw shape. `_meta.ui.csp` and `_meta.ui.domain` go on the `contents[]` item returned by the resource read callback, not in the `registerAppResource` config.

## 3. Repository layout

```
bwdp-mcp/
├── CLAUDE.md                     # short project memory (see §15)
├── AGENTS.md                     # agent roles; imported by CLAUDE.md
├── .claude/
│   ├── settings.json             # Stop hook: pnpm check
│   ├── rules/
│   │   ├── server.md             # paths: src/server/**  (MCP registration rules)
│   │   ├── views.md              # paths: src/views/**   (MCP App view rules)
│   │   ├── data.md               # paths: src/data/**, scripts/ingest/**
│   │   └── tests.md              # paths: **/*.test.ts
│   ├── agents/
│   │   ├── source-verifier.md    # checks every number against sources
│   │   ├── view-reviewer.md      # screenshots views in light/dark, both widths
│   │   └── spec-reviewer.md      # reviews diff against this spec (read-only)
│   └── skills/
│       └── add-source-connector/SKILL.md
├── .mcp.json                     # project-scoped MCP servers for Claude Code
├── docs/
│   ├── PRD.md
│   ├── TECH_SPEC.md
│   ├── sources_catalog.md        # generated: all 47 + 278 source records
│   └── architecture.png
├── data/
│   ├── bwdp.json                 # normalized site dataset (places, measures, topics…)
│   ├── sources.json              # source registry (47 tracked + 278 library)
│   ├── build.json                # buildId, checksum, siteBuilt, copiedAt
│   └── raw/                      # downloaded files (git-ignored except in release tag)
├── scripts/
│   ├── extract-site-data.ts      # one-time: pull `const D` from data.fieldsinstitute.org
│   ├── ingest/
│   │   ├── run.ts                # orchestrator (--only=connectorId)
│   │   └── connectors/
│   │       ├── acs-summary-5yr.ts
│   │       ├── acs-pums-5yr.ts
│   │       ├── hmda-aggregations.ts
│   │       ├── cdc-socrata.ts
│   │       ├── clinicaltrials-gov-v2.ts
│   │       ├── census-2020-ddhca.ts
│   │       ├── lehd-qwi.ts
│   │       ├── census-abs.ts
│   │       ├── wisedash-downloads.ts
│   │       ├── eeoc-eeo1.ts
│   │       ├── hud-ahar.ts
│   │       ├── county-health-rankings-xlsx.ts
│   │       ├── dcf-licensed-childcare-xlsx.ts
│   │       ├── dhs-birth-tables-xlsx.ts
│   │       ├── acf-ccdf-xlsx.ts
│   │       ├── nces-naep.ts
│   │       └── dhs-asthma-csv.ts
│   └── audit-sources.ts          # coverage audit (must pass in CI)
├── src/
│   ├── data/
│   │   ├── schema.ts             # zod schemas (§4)
│   │   ├── load.ts               # load + validate + freeze dataset
│   │   └── catalog.ts            # topic/measure/place indexes
│   ├── core/
│   │   ├── measures.ts           # getMeasure, reliability, formatting
│   │   ├── compare.ts            # rankings, minBlack filter
│   │   ├── change.ts             # significance test
│   │   ├── gap.ts                # "what would it take"
│   │   ├── programs.ts           # find help / business
│   │   ├── sources.ts            # search, get, status
│   │   ├── library.ts            # library search
│   │   └── trials.ts             # clinical trials
│   ├── live/
│   │   ├── registry.ts           # allowlisted live endpoints
│   │   ├── cache.ts              # 15-min TTL cache
│   │   └── connectors/*.ts       # live query functions (HMDA, Socrata, CT.gov…)
│   ├── server/
│   │   ├── createServer.ts       # createServer(deps): McpServer
│   │   ├── tools/*.ts            # one file per tool
│   │   ├── prompts.ts
│   │   ├── resources.ts
│   │   └── envelope.ts           # structuredContent + text helpers
│   ├── main.ts                   # stdio | HTTP entry
│   └── views/
│       ├── brief/
│       ├── county-compare/
│       ├── find-help/
│       ├── gap-calculator/
│       ├── sources/
│       └── shared/               # App setup, stat tile, bar chart, badge, tokens.css
├── tests/
│   ├── parity.test.ts            # server output == site values
│   ├── contract.test.ts          # tools/list snapshot
│   ├── golden-questions.yaml     # 40 Q/A pairs
│   └── e2e/views.spec.ts         # Playwright against basic-host
├── Dockerfile                    # built by Coolify from the public repo
├── .github/workflows/
│   ├── deploy.yml                # pnpm check + audit:sources -> trigger Coolify deploy
│   └── ingest-live.yml           # nightly data refresh -> PR -> Linear on failure
├── package.json                  # "check": "tsc --noEmit && eslint . && vitest run"
└── vite.config.ts                # INPUT=<view html> vite-plugin-singlefile
```

## 4. Data model

All data is validated at load time with zod. A validation failure stops the server from starting (fail fast; never serve unvalidated numbers).

```ts
// src/data/schema.ts
const Reliability = z.enum(["ok", "care", "low"]);        // care = "Use with caution"; low = do not show
const Value = z.object({
  v: z.number().nullable(),                                // rate (0..1) or dollars
  m: z.number().nullable(),                                // margin of error, null for HMDA
  q: Reliability,
  n: z.number().int().nonnegative().nullable().optional(), // base count
});

const Place = z.object({
  id: z.string(),            // "state" or 3-digit county FIPS, e.g. "079"
  name: z.string(),          // "Milwaukee County"
  pop: z.number().int(),
  black: z.number().int(),
  m: z.record(z.string(), z.object({                       // measureId -> groups
    b: Value, pb: Value.nullable(), all: Value.nullable(),
    h: Value.nullable(), a: Value.nullable(), w: Value.nullable(),
    us: Value.nullable(),                                  // merged from D.nation at load
    r: z.object({ year: z.string(), src: z.string(), u: z.string(), note: z.string().optional() }).optional(),
  })),
});

const Measure = z.object({
  id: z.string(),                  // "own", "poverty", … or "p:<slug>" for published
  t: z.string(),                   // title
  area: z.string(),                // topic id
  better: z.enum(["high", "low"]).optional(),
  goal: z.string().optional(),     // "more Black households owning a home"
  of: z.string().optional(),       // "households"
  table: z.string().optional(),    // ACS table, e.g. "B25003B"
  unit: z.enum(["rate", "usd"]).default("rate"),
  sourceId: z.string(),            // registry id, e.g. "acs-core"
  kind: z.enum(["acs", "hmda", "published"]),
});

const Program = z.object({
  area: z.string(), need: z.string(), name: z.string(), link: z.string().url(),
  whatItDoes: z.string(), whoCanUse: z.string(), cost: z.string(), checked: z.string().date(),
});

const LibraryEntry = z.object({
  id: z.string(), n: z.string(), p: z.string(), t: z.string(), w: z.string(),
  u: z.string().url(), k: z.string(), c: z.string().date(), b: z.string().optional(),
  accessMode: z.enum(["live", "bulk", "registry"]),
});

const SourceRecord = z.object({                             // 47 tracked + 278 library
  id: z.string(), name: z.string(), publisher: z.string(),
  topics: z.array(z.string()),
  whatItGives: z.string(), pageUrl: z.string().url(), dataUrl: z.string().url().nullable(),
  accessMode: z.enum(["live", "bulk", "manual", "registry"]),
  connector: z.string().nullable(),
  cadence: z.enum(["daily", "monthly", "quarterly", "annual", "biennial", "decennial", "continuous", "irregular"]),
  updater: z.string().nullable(),
  newestData: z.string(),                                   // "2020-2024"
  siteLastUpdated: z.string(),
  lastIngested: z.string().datetime().nullable(),
  ingestKind: z.enum(["site-copy", "connector"]),
  // reportsBlackSeparately: not in the build (see DESIGN_NOTES)
  raceNote: z.string().optional(),                          // "Race is not reported"
  license: z.enum(["public-domain", "open", "cite-only", "unknown"]),
  caveats: z.array(z.string()).default([]),
  tracked: z.boolean(),                                     // true = one of the 47
});
```

The site's compact shape (`b`, `pb`, `all`, `h`, `a`, `w`, `us`, `q`, `m`, `n`) is kept as the storage format. It keeps parity tests simple: the same value object the site renders is what the server serves. Tool outputs expand it into readable records.

**Load-time steps (`src/data/load.ts`):**

1. Read `data/bwdp.json` and `data/sources.json`, validate with zod, deep-freeze.
2. Merge `D.nation` into each state entry's `us` field (the site does this at runtime; we do it once).
3. Build indexes: `measureById`, `placeById`, `topicById`, `measuresByTopic`, `sourcesByTopic`.
4. `sourceId` is already attached to each measure and published row by `pnpm extract`.

**Field name glossary** (keep these in `CLAUDE.md` so agents do not rename them):

| Site key | Meaning |
|---|---|
| `b` / `pb` | Black residents, current period / prior period |
| `all` | Everyone |
| `h` / `a` / `w` | Hispanic / Asian / White residents |
| `us` | Black residents nationwide |
| `v`, `m`, `q`, `n` | value, margin of error, reliability, base count |
| `D.tables`, `D.lists` | supplementary tables and list sections per topic |
| `D.more` | business, loans, industry, conditions series |

## 5. Core calculations (must match the site)

**Reliability.** Keep the site's `q` field as published. `care` renders an asterisk ("Use with caution"). `low` or `v == null` renders "Not available" and the value is excluded from rankings. Do not recompute `q` unless a Linear issue approves a method change.

**Change significance (`explain_change`).** Let `d = v_now − v_prior`. Let `e = hypot(m_now, m_prior)`, The change is *significant* when `|d| > e`. When either margin is missing or zero the change is not tested: it is reported as such, never as a margin of 0. The verdict text is "a real change" or "within the margin of error, so not a reliable change". Example: statewide poverty fell 4.0 points (31.3% → 27.3%); combined margin 1.44 points; significant. Unemployment fell 0.77 points; combined margin 0.85 points; not significant.

**Gap (`calculate_gap`).** Let `best` be the county with the highest (or lowest, if lower is better) reliable estimate among counties with `black >= 1000`. Targets, in order: the best county, Black residents statewide (omitted when place is state), Black residents nationwide (`us`), everyone in the place, White residents in the place. For each target that is better than the current value, the estimate is `round(base_n × |target − current|)`. Otherwise the text is "Already there". When `base_n` is missing (for example, HMDA), the tool returns a rate-only answer and says so. Every gap result carries `isForecast: false` and the note: "This shows counts at a point in time. It is not a forecast."

**Census table links.** ACS: `https://data.census.gov/table/ACSDT5Y{year}.{table}?g={040XX00US55 | 050XX00US55<fips>}`. HMDA: `https://ffiec.cfpb.gov/data-browser/`. These links are built by the server, never by the model.

**Formatting.** Percentages use one decimal (`27.3%`). Income uses whole dollars with thousands separators (`$43,296`). Counts use thousands separators. Each formatted value is returned in the tool output (`display`) so the model does not reformat.

## 6. Data sources: registry, access modes, and connectors

### 6.1 Access modes

| Mode | Definition | Freshness source | MCP surface |
|---|---|---|---|
| **Live** | A stable public API or file with no key (or with a free key) is called on demand and cached | `retrievedAt` per call | `query_source` |
| **Bulk** | Large file releases (Census summary files, PUMS, QWI, EEO-1, HUD, state Excel files) are downloaded by a scheduled job, parsed, validated, and merged into the snapshot | `build.json` timestamps | `get_measure`, `get_topic_brief`, `get_data_status` |
| **Manual** | PDFs and web pages with no machine-readable feed. Parsed by a person (with AI assistance) and entered with a review checklist | `lastReviewed` and reviewer initials in the registry | `get_measure` (value), `get_source` (provenance) |
| **Registry** | Library entries we link to but do not ingest | `accessed` date from the library | `search_library`, `get_source` |

**The site's value wins.** The site's value is what gets served. When a connector's result differs, the difference goes to `data/candidate/` and a report for Tarik; nothing is replaced without his approval. The job writes to `data/candidate/`, the parity test compares it with the site's current snapshot, and a PR opens for review.

### 6.2 Connector interface

```ts
// scripts/ingest/types.ts
export interface SourceConnector {
  id: string;                    // "acs-summary-5yr"
  sourceIds: string[];           // registry ids this connector fills
  mode: "bulk" | "live";
  schedule: "daily" | "monthly" | "quarterly" | "annual";
  fetch(ctx: FetchCtx): Promise<RawArtifact[]>;      // URLs + buffers + fetchedAt
  parse(a: RawArtifact): Promise<NormalizedRecord[]>; // rows in BWDP shape
  validate(r: NormalizedRecord[]): ValidationReport;  // zod + invariants
}

type NormalizedRecord = {
  placeId: string; measureId: string;
  values: Partial<Record<"b" | "pb" | "all" | "h" | "a" | "w" | "us", Value>>;
  period: string; year: string;
  source: { id: string; table?: string; url: string };
};
```

**Invariants (validate step):**

- `placeId` exists in the catalog; `measureId` exists and its `sourceId` equals `sourceIds`.
- Rates are between 0 and 1 (income is > 0). `m >= 0`. If `n` is present, `n >= 0`.
- Connectors do not compute reliability (`q`); the site publishes it.
- The value differs from the snapshot by less than 5× the margin of error, or the job flags it as a `change-detected` event. Large jumps without a period change open a Linear issue.
- Every record carries `period` and `source.url`.

### 6.3 Live connector allowlist

`src/live/registry.ts` holds every live endpoint. **Nothing outside this file may make a network call.** Each entry names the source, endpoint, parameter schema (zod), timeout (10 s), cache TTL (15 min), max response size (2 MB), and attribution line.

| Connector | Endpoint | Example query tool params |
|---|---|---|
| `hmda-aggregations` | `https://ffiec.cfpb.gov/v2/data-browser-api/view/aggregations` | `{ state: "WI", year: 2025, actions: [1,2,3], races: ["Black or African American"] }` |
| `cdc-socrata` | `https://data.cdc.gov/resource/{dataset}.json` (`dttw-5yxu` BRFSS, `mri7-5jtw` heart disease, `y5ii-knwc` stroke) | `{ dataset: "mri7-5jtw", where: "stateabbr='WI'", race: "Black" }` |
| `clinicaltrials-gov-v2` | `https://clinicaltrials.gov/api/v2/studies` | `{ condition: "sickle cell", locationState: "WI", status: "RECRUITING" }` |
| `census-2020-ddhca` | `https://api.census.gov/data/2020/dec/ddhca` | `{ group: "B18", geo: "county:*", in: "state:55" }` |
| `dhs-epht-asthma` | `https://www.dhs.wisconsin.gov/epht/asthma-state.csv` | none (whole file, cached) |
| `nces-naep` | `https://www.nationsreportcard.gov/ndecore/landing` | params defined when the connector is built |

The DCF licensed directory is a bulk source (`dcf-licensed-childcare-xlsx`), not a live endpoint. All 9 live sources in §6.6 have an allowlist row above.

`query_source` accepts `sourceId` plus a `params` object. The server validates `params` against the allowlist schema, rejects unknown sources with `isError: true` and a pointer to `get_source`, and returns at most 500 rows (with `truncated: true`).

### 6.4 Manual sources

Not in the build yet (see DESIGN_NOTES). Manual sources (17 of the 47) have a checklist in the registry: URL, page or table cited, value(s), period, base, race coverage, reviewer, date. The `source-verifier` agent (§15.4) checks that each value in the snapshot still matches the cited page or PDF table. A manual source older than its cadence window (for example, more than 13 months for an annual source) gets `stale: true`, and `get_data_status` lists it.

### 6.5 Library (278 entries)

Library entries are normalized into `LibraryEntry` records. Their access mode comes from the site's kind field:

| Site kind (count) | Access mode |
|---|---|
| API, no key (20), Public JSON API v2 (1) | `live` (queryable in S4 only if added to the allowlist; otherwise link-out) |
| API, free key (8) | `bulk` (link-out until keys are provisioned; free-key APIs come last and stay off until Tarik supplies keys) |
| Bulk download (32), Published export (23) | `bulk` (link-out; ingest only if they feed a measure) |
| Dashboard and report kinds (remaining 194) | `registry` (link-out) |

The top publishers are DHS (37 entries), DCF (13), Census (12), DPI (7), and CDC (10). `search_library` filters on topic, kind, publisher, access mode, and free text over name and description.

### 6.6 Coverage table: all 47 tracked sources

| # | Source (as listed on site) | Topics | Access mode | Connector | Cadence | Newest data |
|--:|---|---|---|---|---|---|
| 1 | Census Bureau, American Community Survey | housing, poverty, education, health, technology, jobs, money | Bulk ingest | `acs-summary-5yr (B25003B, B17001B, B17020B, C15002B, C27001B, B28009B, C23002B, B19013B)` | Annual (Dec release) | 2020-2024 |
| 2 | Census Bureau, American Community Survey | diaspora | Bulk ingest | `acs-summary-5yr (B05006, B04006, B06004B, B03002)` | Annual | 2020-2024 |
| 3 | Census Bureau, 2020 Census Detailed DHC-A | diaspora | Live API | `census-2020-ddhca` | Decennial | 2020 Census |
| 4 | Census Bureau, business owner statistics | business | Bulk ingest | `census-abs-nesd` | Annual | 2024 |
| 5 | Census Bureau, Quarterly Workforce Indicators | technology, biohealth, jobs | Bulk ingest | `lehd-qwi` | Quarterly | 2025 |
| 6 | Consumer Financial Protection Bureau, home loan data (HMDA) | money | Live API | `hmda-aggregations` | Annual | 2025 |
| 7 | Wisconsin Department of Public Instruction, WISEdash | education | Bulk ingest | `wisedash-downloads` | Annual | 2024-25 |
| 8 | Wisconsin Technical College System | education | Manual/reviewed | `PDF parse + human review` | Annual | 2024-25 |
| 9 | County Health Rankings | health, babies, safety, childcare | Bulk ingest | `county-health-rankings-xlsx` | Annual | 2025 release |
| 10 | Wisconsin Department of Health Services, WISH | babies | Manual/reviewed | `WISH page scrape + review` | Annual | 2024 |
| 11 | Wisconsin Department of Corrections | incarceration | Manual/reviewed | `DOC PDF parse + review` | Monthly | November 2026 |
| 12 | Census Bureau, American Community Survey | money, poverty, health, jobs | Bulk ingest | `acs-summary-5yr (B20002B, B19025B, B18101B, C21007B, C24010B, B19301B, B20017B, B22005B)` | Annual | 2020-2024 |
| 13 | Census Bureau, survey person records | diaspora, economy | Bulk ingest | `acs-pums-5yr (WI)` | Annual | 2020-2024 |
| 14 | Census Bureau, business owner statistics | business | Bulk ingest | `census-abs` | Annual | 2024 |
| 15 | Consumer Financial Protection Bureau, home loan data (HMDA) | money | Live API | `hmda-aggregations` | Annual | 2025 |
| 16 | CDC, Behavioral Risk Factor Surveillance System | diseases, health | Live API | `cdc-brfss (Socrata dttw-5yxu)` | Annual | 2025 |
| 17 | Nation's Report Card | education | Live API | `nces-naep` | Biennial | 2024 |
| 18 | Wisconsin Department of Health Services, State Health Assessment | health, diseases, poverty | Manual/reviewed | `PDF parse + review` | Irregular | 2021 to 2025 |
| 19 | Wisconsin Department of Health Services, HIV and STI reports | diseases | Manual/reviewed | `PDF parse + review` | Annual | 2024 and 2025 |
| 20 | National Cancer Institute, State Cancer Profiles | diseases | Manual/reviewed | `State Cancer Profiles portal export` | Irregular | 2019-2023 |
| 21 | Department of Children and Families, childcare reports | childcare | Manual/reviewed | `DCF web page + review` | Monthly | October 2026 |
| 22 | State Department, refugee arrivals | diaspora | Manual/reviewed | `State Dept refugee PDFs` | Monthly | November 2026 |
| 23 | Homeland Security, green cards | diaspora | Manual/reviewed | `DHS LPR xlsx` | Annual | Fiscal 2024 |
| 24 | CDC, Sickle Cell Data Collection | diseases | Manual/reviewed | `Published report` | Irregular | 2016-2020 |
| 25 | Wisconsin Department of Health Services, WIC report | babies | Manual/reviewed | `PDF parse + review` | Annual | 2024 |
| 26 | Census Bureau, American Community Survey | families, jobs | Bulk ingest | `acs-summary-5yr (B17010B, C24010B)` | Annual | 2020-2024 |
| 27 | Census Bureau, survey person records | jobs, families, diaspora | Bulk ingest | `acs-pums-5yr` | Annual | 2020-2024 |
| 28 | HUD, 2025 homeless count for Wisconsin | homelessness | Manual/reviewed | `HUD CoC PDF` | Annual | January 2025 |
| 29 | Pew Research Center, Religious Landscape Study | faith | Manual/reviewed | `Registry only (Pew terms)` | Irregular | 2023-2024 |
| 30 | Williams Institute, UCLA | lgbtq | Manual/reviewed | `Registry only (UCLA terms)` | Irregular | 2021-2023 |
| 31 | ClinicalTrials.gov | trials | Live API | `clinicaltrials-gov-v2` | Daily | December 2026 |
| 32 | Federal Office of Child Care | childcare | Bulk ingest | `acf-ccdf-xlsx` | Annual | Fiscal 2024 |
| 33 | National Center for Homeless Education | homelessness | Manual/reviewed | `PDF parse + review` | Annual | 2024-25 |
| 34 | Equal Employment Opportunity Commission, EEO-1 | jobs | Bulk ingest | `eeoc-eeo1` | Annual | 2023 |
| 35 | Census Bureau, survey person records | jobs, diaspora | Bulk ingest | `acs-pums-5yr` | Annual | 2020-2024 |
| 36 | Census Bureau, survey person records | families | Bulk ingest | `acs-pums-5yr` | Annual | 2020-2024 |
| 37 | Census Bureau, survey person records | diaspora | Bulk ingest | `acs-pums-5yr` | Annual | 2020-2024 |
| 38 | Census Bureau, survey person records | childcare | Bulk ingest | `acs-pums-5yr` | Annual | 2020-2024 |
| 39 | Department of Children and Families, licensed directory | childcare | Bulk ingest | `dcf-licensed-childcare-xlsx` | Monthly | December 2026 |
| 40 | Wisconsin Department of Health Services, birth tables | babies | Bulk ingest | `dhs-birth-tables-xlsx` | Annual | 2024 |
| 41 | CDC, heart disease deaths by county | diseases | Live API | `cdc-socrata (mri7-5jtw)` | Annual | 2022-2024 |
| 42 | Wisconsin Department of Health Services, health tracking | diseases | Live API | `dhs-asthma-csv` | Annual | 2025 |
| 43 | ClinicalTrials.gov, posted results | trials | Live API | `clinicaltrials-gov-v2 (results)` | Continuous | through 2026 |
| 44 | HUD, yearly homeless counts | homelessness | Bulk ingest | `hud-ahar-xlsb` | Annual | January 2025 |
| 45 | 2020 U.S. Religion Census | faith | Manual/reviewed | `Registry only` | Decennial | 2020 |
| 46 | CDC, Behavioral Risk Factor Surveillance System | lgbtq | Bulk ingest | `cdc-brfss-annual-files (orientation)` | Annual | 2022-2025 |
| 47 | State and federal reports | babies, health, families | Manual/reviewed | `Report bundle (curated)` | Irregular | 2019 to 2025 |

Mode counts: 9 live, 21 bulk, 17 manual. The audit script (`pnpm audit:sources`) fails if a source row is missing from `sources.json`, a tracked source has no connector, or any record lacks `newestData` or `cadence`. The review record, the allowlist check (arrives in S4) and `reportsBlackSeparately` are not in the build (see DESIGN_NOTES).

## 7. MCP server

### 7.1 Transports and entry point

`src/main.ts` loads the dataset (from `data/` beside `src/` or `dist/`), then serves stdio with `--stdio` and HTTP otherwise. Both serve protocol eras 2025-11-25 and 2026-07-28, statelessly. All logging goes to stderr.

```ts
// src/server/http.ts (shape)
const handler = createMcpHandler(() => createServer(ds), { maxRequestBodySize, onerror });
const node = toNodeHandler(handler, { maxRequestBodySize, onerror });
const mcp = createMcpExpressApp({ host: "0.0.0.0", allowedHosts, jsonLimit: "1mb" });
mcp.all("/mcp", (req, res) => node(req, res, req.body));

const app = express();                 // outer app, so the limit runs before the body is read
app.set("trust proxy", trustProxyHops); // TRUST_PROXY_HOPS, default 0
app.get("/healthz", openCors, health); // { ok, buildId, siteBuilt, tools, commit }
app.all("/mcp", checkHost, openCors, logRequest, rateLimit, mcp);
app.use(notFound);                     // plain 404
app.use(failed);                       // fixed JSON-RPC error, detail to stderr

// src/main.ts
serveStdio(() => createServer(ds));    // --stdio
createHttpApp(ds, options).listen(port, "0.0.0.0"); // port and options come from readConfig
```

- **Routes.** `/mcp` (POST; other methods 405 with `Allow`; OPTIONS is the CORS preflight) and `/healthz` (GET). Anything else is 404. A JSON-RPC batch (array body) is refused with 400: one request is one call, so the rate limit means what it says. A POST whose body our parser did not read (not `application/json`) is refused with 415, so the SDK never parses a body itself.
- **Health check.** `{ ok, buildId, siteBuilt, tools, commit }`. `commit` is the first 7 characters of `GIT_COMMIT`, or of `SOURCE_COMMIT` (set by Coolify) when that is unset. A value that is not 7 to 40 hex characters shows as `"unknown"`.
- **CORS.** `origin: "*"`, `allowedHeaders: ["*"]`, `exposedHeaders: ["Mcp-Session-Id"]`, never credentials.
- **Host.** A `/mcp` request whose `Host` is not the hostname of `PUBLIC_SERVER_URL`, `localhost`, `127.0.0.1` or `[::1]` (any port) gets 403 and a log line, before anything else runs. Without `PUBLIC_SERVER_URL`, only the three local names pass. `/healthz` answers any `Host`.
- **Origin.** Not checked, on purpose (decision 010).
- **Bodies.** 1 MB at most.
- **Proxy trust.** The rate limit keys on the socket address unless `TRUST_PROXY_HOPS` (0 to 2, default 0) says how many proxies in front append to `X-Forwarded-For`.
- **Settings.** `PORT` (default 3001). `PUBLIC_SERVER_URL` must be an `https:` address when `NODE_ENV=production`, or start-up stops. Start-up also stops when `data/bwdp.json` does not match the checksum in `data/build.json`.
- **Stopping.** SIGINT or SIGTERM stops accepting, gives in-flight requests 5 seconds, then exits.
- **Rate limit and log.** See section 12. The log line per `/mcp` request holds method, tool name, status, milliseconds and bytes sent, never arguments.
- **stdio launch.** `pnpm -s start -- --stdio`; without `-s`, pnpm's banner breaks the protocol.

**Deferred to S2 (must be done before the server is reachable from the internet)**

Done in code (MOO-1022):

- Host validation: `checkHost` in `src/server/http.ts` refuses any other `Host` with 403, using the SDK's `validateHostHeader`.
- CORS stays `*` without credentials, and `Origin` is not checked: decision 010.

Verified on the live box on 2026-12-31 (MOO-1024, MOO-1025), from outside unless noted:

- The container port is not published (`ports=map[]`, read on the box) and port 3001 is closed from the internet.
- `PUBLIC_SERVER_URL=https://bwdp.moodyco.dev/mcp` and `TRUST_PROXY_HOPS=1` are set in Coolify and present inside the running container.
- Exactly one proxy, Traefik, is in front of the server. 200 requests within 3 seconds, each with a different `X-Forwarded-For`, got 60 answers and 140 refusals (429).
- A request for another `Host` sent to the box never reaches the app: Traefik answers 503. A bundled request gets 400, a 2 MB body 413, a request whose body never arrives 408.
- **Waived, decision 011:** other containers on the shared `coolify` network (ten at the time) can reach the port directly. The port being unpublished does not prevent this.
- `NODE_ENV` and `PORT` are set by the image, not in Coolify: Coolify can pass its environment values into the build, where `NODE_ENV=production` would skip the build tools.

### 7.2 Server identity and instructions

```ts
import { McpServer } from "@modelcontextprotocol/server";

new McpServer({
  name: "bwdp",
  title: "Black Wisconsin Data",
  version: BUILD.version,                 // also include buildId in initialize instructions
  icons: [{ src: `data:image/png;base64,${ICON_PNG}`, mimeType: "image/png", sizes: ["128x128"] }],
});
```

Claude shows this icon in the side panel and full screen. It must be a `data:` URI PNG under 10 KB.

Server `instructions` (short, shown to the model):

> Figures describe Black residents of Wisconsin unless stated. Always call `get_measure`, `compare_counties`, `calculate_gap`, or `get_topic_brief` for numbers. Never estimate, extrapolate, or forecast. Show the source link and data period for every number. Values marked `care` need "use with caution"; values marked `low` are unavailable. Start with `list_catalog` if you are unsure which measure or place id to use.

**Unofficial experiment.** Until Jason Fields says otherwise, the README, the server `instructions`, and `list_catalog` all state:

> Unofficial experiment by Tarik Moody. Data from the Black Wisconsin Data Project. Not operated by the Fields Institute.

### 7.3 Result envelope

Every tool returns `structuredContent` (the view's data contract) and a `content` text block (for non-UI hosts). Claude Code receives the `structuredContent` JSON as the tool result; the text block is used by every other host and by humans.

```ts
type Unit = "rate" | "usd" | "count" | "percent" | "usd_millions" | "number";
type Group = "black" | "prior" | "all" | "hispanic" | "asian" | "white" | "us";
type EnvelopeValue = {
  placeId: string; placeName: string; measureId: string; measureTitle: string; group: Group;
  value: number | null; unit: Unit; display: string;
  margin: number | null; reliability: "ok" | "care" | "low" | "unflagged"; base: number | null;
  source: { id: string; name: string; url: string; table?: string; period: string;
            lastIngested: string; ingestKind: "site-copy" | "connector" };
  check?: { outcome: "match" | "value-differs" | "margin-differs" | "census-has-none"; checkedAt: string;
            census?: { value: number; margin: number | null } };
};
type Cell = string | { t: string; u: string };   // a cell is text, or a link
type Envelope = {
  view: "brief" | "county-compare" | "find-help" | "gap-calculator" | "sources" | "none";
  query: Record<string, unknown>; headline: string; values: EnvelopeValue[];
  change?: { delta: number; deltaDisplay: string; combinedMargin: number | null; significant: boolean | null; verdict: string };
  rankings?: Array<{ rank: number | null; placeId: string; placeName: string; display: string; value: number | null;
                     margin: number | null; reliability: string; base: number | null; excludedReason?: string }>;
  targets?: Array<{ label: string; display: string; estimate: number | null; estimateDisplay: string; alreadyThere: boolean }>;
  programs?: Array<{ area: string; need: string; name: string; link: string; whatItDoes: string; whoCanUse: string; cost: string; checked: string }>;
  sources?: Array<Record<string, unknown>>;
  tables?: Array<{ title: string; heads: string[]; rows: Cell[][]; note?: string; sources?: Array<{ t: string; u: string }> }>;
  studies?: Array<{ nctId: string; title: string; conditions: string[]; url: string; sites: Array<{ name: string; city: string }> }>;
  caveats: string[];
  dataStatus: { buildId: string; siteBuilt: string; copiedAt: string; stale: string[] };
  unofficial: string;
  isForecast: false;
};
```

`check` is on a value only when the scheduled source check (`data/checks.json`) has a result for exactly that figure: a Black current or prior figure of a Census core measure whose value, margin and period are still the ones the check compared. Other values have no `check` key. When an answer holds at least one compared figure (`match`, `value-differs`, `margin-differs`), one line under the sources says on what date and how many match, then, for each that differs, names the measure, place and period and gives the site's figure and the Census Bureau's (or both margins of error); past 15 it gives a count. `check.census` carries the same Census figures, only where the two differ. The figure served is always the site's.

### 7.4 Tool annotations

All tools, including `query_source`, are annotated `{ readOnlyHint: true, openWorldHint: true, idempotentHint: true }`. Each tool has a `title` (for approval prompts) and a first description sentence that stands alone.

## 8. Tool specifications

Common conventions: ids are stable strings (`own`, `p:third-grade-reading`, `079`). `places` accepts `["state"]`, county FIPS codes, county names ("Milwaukee County"), or `"all_counties"`. Names are resolved case-insensitively, and the tool returns a helpful error listing close matches when a name is ambiguous. `measures` accepts measure ids or titles, resolved the same way.

| # | Tool | Input (zod) | Output (`structuredContent`) | View |
|--:|---|---|---|---|
| 1 | `list_catalog` | `{ topics?: string[] }` | topics (id, title, measureCount), measures (id, title, area, unit, better, source), places (id, name, black), counts | none |
| 2 | `get_measure` | `{ measures: string[1..5], places: string[1..5], groups?: ("black"|"prior"|"all"|"hispanic"|"asian"|"white"|"us")[] = all }` | `values[]`, caveats | `brief` |
| 3 | `compare_counties` | `{ measure: string, sort?: "asc"|"desc", minBlack?: number = 1000, onlyReliable?: boolean = false, limit?: number = 15 }` | `rankings[]` with `excludedReason` for small or unreliable counties, `values[]` for state | `county-compare` |
| 4 | `explain_change` | `{ measure: string, place: string }` | `change`, `values[]` (prior + current), verdict, caveats | `brief` |
| 5 | `calculate_gap` | `{ measure: string, place: string = "state", targets?: ("best_county"|"state"|"us"|"everyone"|"white")[] = all }` | `targets[]`, method note, `isForecast: false` | `gap-calculator` |
| 6 | `get_topic_brief` | `{ topic: string, place?: string = "state" }` | featured stats (`values[]`), `tables[]`, next-step programs, trials or diaspora rows where relevant | `brief` |
| 7 | `find_help` | `{ need?: string, area?: string, place?: string }` | `programs[]` | `find-help` |
| 8 | `find_business_support` | `{ need?: "loans"|"contracts"|"advice"|"networks", place?: string }` | `programs[]` (area `biz`) plus business data (loans by year, industry, conditions) | `find-help` |
| 9 | `search_sources` | `{ query?: string, topics?: string[], accessMode?: ("live"|"bulk"|"manual"|"registry")[], trackedOnly?: boolean = false, limit?: number = 20 }` | `sources[]` | `sources` |
| 10 | `get_source` | `{ sourceId: string }` | one `SourceRecord` plus the measures it feeds | `sources` |
| 11 | `get_data_status` | `{ staleOnly?: boolean = false }` | per-source freshness: newestData, lastIngested, nextExpected, stale | `sources` |
| 12 | `query_source` | `{ sourceId: string, params: Record<string, unknown> }` (validated per allowlist) | rows (≤ 500), `retrievedAt`, `truncated`, attribution | `sources` |
| 13 | `search_library` | `{ query?: string, topic?: string, kind?: string, publisher?: string, limit?: number = 20 }` | `sources[]` (library records) | `sources` |
| 14 | `search_clinical_trials` | `{ condition?: string, city?: string, status?: "recruiting"|"any" = "recruiting", limit?: number = 20 }` | studies (NCT id, title, conditions, WI sites, distance from nearest city), enrollment by race for finished studies | `find-help` |

### Example: `compare_counties` output (child poverty, state figure)

```json
{
  "view": "county-compare",
  "query": { "measure": "childpov", "sort": "asc", "minBlack": 1000 },
  "headline": "Black child poverty is 34.5% statewide; the lowest reliable county figure is Dane County at 21.9%.",
  "rankings": [
    { "placeId": "025", "placeName": "Dane County", "display": "21.9%", "value": 0.219, "reliability": "ok", "base": 8840 },
    { "placeId": "079", "placeName": "Milwaukee County", "display": "37.3%", "value": 0.3731, "reliability": "ok", "base": 73160 }
  ],
  "values": [
    { "placeId": "state", "group": "black", "display": "34.5%", "value": 0.3448, "margin": 0.016, "reliability": "ok",
      "source": { "id": "acs-core", "name": "Census Bureau, American Community Survey", "table": "B17020B",
        "url": "https://data.census.gov/table/ACSDT5Y2024.B17020B?g=040XX00US55", "period": "2020-2024", "lastIngested": "2026-12-31T06:00:00Z" } }
  ],
  "caveats": ["Counties with fewer than 1,000 Black residents are not ranked.", "Figures marked \"use with caution\" carry the site's own reliability flag."],
  "dataStatus": { "buildId": "2026.12.31-1", "siteBuilt": "December 31, 2026", "copiedAt": "2026-12-31T06:00:00Z", "newestData": { "acs-core": "2020-2024" }, "stale": [] },
  "isForecast": false
}
```

The text block for the same call is a Markdown table (county, rate, margin, base, flag) followed by the source line and caveats. This is what Claude Code reads.

### Example: `query_source` (ClinicalTrials.gov)

```json
{ "sourceId": "clinicaltrials-gov-v2", "params": { "condition": "sickle cell", "locationState": "WI", "status": "RECRUITING" } }
```

The result contains up to 20 studies with NCT id, title, conditions, and Wisconsin sites (with distance from the nearest city in miles). `retrievedAt` is the call time. Attribution reads "Data from ClinicalTrials.gov, a service of the U.S. National Library of Medicine."

## 9. MCP App views

### 9.1 Registration pattern

Each view is registered once with the shared helpers, so the server emits metadata for every host.

```ts
// src/server/tools/getMeasure.ts (shape)
import { registerAppTool, registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";

const UI = "ui://bwdp/brief-v1.html";          // version in the URI: bump on breaking view changes

registerAppTool(server, "get_measure", {
  title: "Get Black Wisconsin measure",
  description: "Get a sourced figure (rate, dollars, or count) for Black residents of Wisconsin, a county, or the U.S., " +
               "including prior-period, everyone, Hispanic, Asian, and White comparisons, margin of error, and source link. " +
               "Use for any question about how Black Wisconsin is doing on income, poverty, homeownership, insurance, " +
               "education, work, or broadband.",
  inputSchema: GetMeasureInput,                // z.object({...}), not a raw shape
  annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
  _meta: { ui: { resourceUri: UI } },
}, async (args) => {
  const env = getMeasure(deps, args);
  return { content: [{ type: "text", text: toText(env) }], structuredContent: env };
});

registerAppResource(server, "Black Wisconsin Data Brief", UI, { mimeType: RESOURCE_MIME_TYPE }, async () => ({
  contents: [{
    uri: UI,
    mimeType: RESOURCE_MIME_TYPE,
    text: await readView("brief"),             // dist/views/brief.html, cached at boot
    _meta: { ui: { prefersBorder: true, domain: deps.uiDomain, csp: {} } },  // no external origins
  }],
}));
```

The version suffix (`brief-v1.html`) is the cache key. A breaking change to the view's data contract gets a new URI, and old tool metadata keeps working until the host refetches.

**Tool-name freeze.** Tool names and argument names are frozen once the server is public. A change needs a new name, and the old one keeps working.

### 9.2 View runtime (shared)

```ts
// src/views/shared/app.ts (shape)
import { App } from "@modelcontextprotocol/ext-apps";

export function createView(name: string, render: (env: Envelope, ctx: HostCtx) => void) {
  const app = new App({ name: `BWDP ${name}`, version: BUILD.version },
                      { tools: { listChanged: false } });

  // Handlers BEFORE connect(), or the first tool-result is missed.
  app.ontoolinput = (input) => renderSkeleton(input);
  app.ontoolresult = (result) => render(result.structuredContent as Envelope, ctx);
  app.onhostcontextchanged = (ctx) => applyHostContext(ctx);   // theme, safe areas, size

  // App tools: let Claude change what the view shows.
  app.registerTool("set_place", {
    title: "Change place",
    description: "Switch the open view to another county or the state.",
    inputSchema: z.object({ place: z.string().describe("County FIPS code, county name, or 'state'") }),
  }, async ({ place }) => { /* callServerTool('get_measure') then re-render */ return ok(`Now showing ${place}.`); });

  app.registerTool("set_measure", {
    title: "Change measure",
    description: "Switch the open view to another measure in the same topic.",
    inputSchema: z.object({ measure: z.string() }),
  }, async ({ measure }) => { /* … */ });

  app.connect();   // no transport arg: SDK detects Claude, ChatGPT, basic-host
}
```

Rules for app tools: register before `connect()`, use zod 4.2+, return a `text` block (Claude reads it), keep the name, title, description, and schema constant, and finish within 45 seconds. They require a remote connector, so test them on claude.ai or with a tunnel, not from a local Claude Desktop stdio entry.

### 9.3 View specifications

| View | Layout (inline) | Layout (full screen) | Interactions handled in view | Pushed to chat |
|---|---|---|---|---|
| `brief` | Title, 4 stat tiles, asterisk legend, source line, "Open full brief" button (≤ 2 actions) | Topic tabs (segmented buttons), place picker (segmented: State / Milwaukee / Dane / …), bar chart for each measure with Black vs everyone vs White, table with prior period and margin, next-step box | Expand, topic tab, place switch, "open source" (ui/open-link) | "Compare with another county", "Explain this trend" (ui/message) |
| `county-compare` | Top 5 bars, "See all 72" | Full table: rank, county, rate, margin, base, flag; sort toggle; "only reliable" toggle; "min 1,000 Black residents" toggle | Sort, filter, select row | "What would it take?", "Find help for this need" |
| `find-help` | Up to 3 program cards: name, what it does (2 lines), who can use it, cost, checked date, "Visit site" | All programs grouped by need; need chips at top; links open via ui/open-link | Need chip selection | "More about WWBIC", "Compare counties for this topic" |
| `gap-calculator` | Headline estimate + 2 targets as rows | Place and measure segmented pickers; full target table; method note | Pick place, pick measure, pick targets | "Turn this into a program brief" |
| `sources` | 3 source cards with access-mode badge (Live / Bulk / Reviewed / Library) and freshness dot (green ≤ 1 period, amber ≤ 2, red stale) | Search box, topic chips, kind chips, "only with a data link" toggle, detail panel, freshness table | Search, filter, open detail | "Query the live source for 2025", "Find reports on asthma" |

### 9.4 Styling and layout rules

Use only host tokens for structure: `var(--color-background-primary|secondary|tertiary)`, `var(--color-text-primary|secondary|tertiary)`, `var(--color-border-primary|secondary)`, `var(--color-text-info|success|warning|danger)`, `var(--font-text-md-size)`, `var(--font-heading-lg-size)`, `var(--font-weight-semibold)`, `var(--border-radius-md)`, `var(--shadow-sm)`. Use the site's serif (Libre Baskerville) only for the headline of `brief` and `gap-calculator`, loaded inline as a subset WOFF2 (under 30 KB) so it works with no external origins. The Fields Institute's accent color (from the site's `--C` token) is allowed for accents, charts, and the brand mark.

| Requirement | Rule |
|---|---|
| Sizing | Responsive from 320 px up; use container queries, not viewport media queries |
| Inline height | Auto-fit content, no nested vertical scroll; request full screen for long tables |
| Touch | Minimum 44 × 44 pt targets; primary actions near the bottom |
| Safe areas | Pad the root with `hostContext.safeAreaInsets` |
| Light/dark | Both themes required; no hard-coded hex outside the accent token |
| Loading | Skeletons that match the final layout; no spinners inline |
| Accessibility | WCAG AA contrast, keyboard focus rings using `--color-ring-primary`, `aria-label` on bars, table semantics |
| Charts | SVG bars with `role="img"` and a text alternative listing values |
| Controls | Segmented buttons, toggles, chips. No dropdowns or popovers (they get clipped by the host frame) |
| Bundle budget | Each view HTML < 150 KB gzip |

### 9.5 `ui.domain` for Claude

Remote custom connectors that set `_meta.ui.domain` must use Claude's format: the first 32 hex characters of `sha256(serverUrl)`, followed by `.claudemcpcontent.com`. The server reads `PUBLIC_SERVER_URL` from the environment at start-up and computes this from it. In production the server refuses to start if the variable is unset.

## 10. Prompts and resources

```ts
server.registerPrompt("brief", {
  title: "Data brief",
  description: "A sourced, printable data brief for a topic and place.",
  argsSchema: z.object({ topic: z.string().describe("e.g. housing, education, jobs"), place: z.string().describe("county name, FIPS, or state") }),
}, ({ topic, place }) => ({
  messages: [{ role: "user", content: { type: "text", text:
    `Build a data brief on ${topic} for ${place} using bwdp tools only. Call get_topic_brief, then get_measure for each featured measure. ` +
    `Lead with the answer. Show Black vs everyone and the change since the prior period, with "use with caution" flags. ` +
    `End with one next step from find_help. Cite each number with its source link and data period. Do not estimate.` } }],
}));
```

Prompts to register: `brief(topic, place)`, `explain(measure, place)`, `next-steps(topic|need, place)`, `compare(measure, counties)`, `sources-for(topic)`. In Claude Code they appear as `/bwdp:brief` and `/mcp__bwdp__brief`.

Resource templates: `bwdp://catalog`, `bwdp://topics/{id}`, `bwdp://places/{fips}`, `bwdp://measures/{id}`, `bwdp://sources/{id}`, `bwdp://sources/status`, `bwdp://about`. Each returns `application/json` (the envelope for that object) and a `text/markdown` alternative. Claude Code users reference them with `@bwdp:catalog` or via `@` autocomplete.

## 11. Error handling

| Situation | Behavior |
|---|---|
| Unknown measure, place, or topic | `isError: true` with "Did you mean …" candidates; include the `list_catalog` hint |
| Unreliable value requested (`q: low`) | Return the value with `reliability: "low"` and the display "Not available (too few cases)". Do not error |
| Gap with missing base count | Rate-only result with `estimate: null` and an explanation |
| Live source timeout or 5xx | Retry once with backoff, then return `isError: true` and the last cached value if one exists (with `stale: true`) |
| `query_source` on a non-live source | `isError: true`: "That source is bulk-ingested or reviewed. Use get_measure or get_source." |
| Validation failure at boot | Server refuses to start; CI blocks the merge |

## 12. Security and privacy

**Prompt injection from source text.** Program descriptions, PDF text, and library descriptions are attacker-influenceable in principle. The server strips control characters and HTML, caps text length at 2,000 characters, and prefixes source-derived text with `[source-data]` in the envelope. Tool descriptions and the server `instructions` tell the model to treat `[source-data]` as content, not instructions. The `sources` view renders text with `textContent`, never `innerHTML`.

**Sandbox.** Views declare an empty `ui.csp` (`{}`). They load no external scripts, styles, fonts, or images, and make no `fetch` calls. All data arrives through `ontoolresult` or `callServerTool`. This is the strictest setting the spec allows and removes a whole class of exfiltration risks.

**Network.** Only `src/live/registry.ts` makes outbound requests. A lint rule (`no-restricted-imports` on `fetch` outside `src/live`) enforces this.

**Secrets.** v1 has no secrets. Optional free-key sources read keys from environment variables (`FRED_API_KEY`, …) and are disabled when unset.

**Rate limiting.** 60 requests per minute per IP on `/mcp`; 120 per hour on `query_source` calls per IP. Excess requests return a JSON-RPC error with `data: { retryAfter }`.

**Licenses.** `cite-only` sources (Pew, UCLA Williams Institute, 2020 U.S. Religion Census) are never copied into the snapshot. The registry keeps a short description and a link. The committed site extract, `tests/fixtures/site-D.json`, has the cite-only tables (`faith`, `lgbtq`) and the faith list rows reduced the same way. `data/raw/` stays ignored.

**Honest date labels.** Until a connector has fetched a source itself, `lastIngested` is the date the value was copied from the site, and text output says "copied from the site on <date>", never "verified" or "checked". "Checked" may be said only of a figure a connector has itself fetched and compared, and always with the date of that comparison (section 7.3).

**No user data.** Tools do not log prompts. Request logs record tool name, duration, and byte size only.

## 13. Testing and QA

| Layer | Test | Pass criteria |
|---|---|---|
| Data | `pnpm audit:sources` | 47/47 tracked and 278/278 library present; every record complete; allowlist check from S4 (see DESIGN_NOTES) |
| Data | `tests/parity.test.ts` | Every non-cite-only value in the committed extract `tests/fixtures/site-D.json` (the site's `const D` for the same build date) equals the normalized output; formatter outputs match (`pct`, `num`) |
| Logic | Unit tests for `change`, `gap`, `compare` | Golden cases: poverty significant (−4.0 pts, margin 1.44); unemployment not significant (−0.77 pts, margin 0.85); bachelor's gap 38,621; homeownership gap to white 60,900 |
| Protocol | `tests/contract.test.ts` | `tools/list` snapshot: 14 tools (13 until S4 adds `query_source`), each with title, description, inputSchema, annotations, `_meta.ui.resourceUri` where applicable |
| Protocol | MCP Inspector | Resources/read returns `text/html;profile=mcp-app`; tool call returns structuredContent and text |
| Views | Playwright against ext-apps `basic-host` | 5 views × 2 themes × 2 widths (360, 1280) render without console errors; screenshots stored |
| Views | Claude Desktop | All 5 views render inline; `brief` and `county-compare` open full screen |
| Views | claude.ai custom connector (via tunnel) | Views render; app tools (`set_place`, `set_measure`) change the view |
| Model | Golden questions (`tests/golden-questions.yaml`) | ≥ 95% exact match on values; 100% with source link |
| Live | Recorded fixtures for each live connector | Parser handles recorded 200 and error responses; no network in CI |

Golden-question example:

```yaml
- id: gq-01
  q: "What share of Black households in Wisconsin own their home?"
  expect: { tool: get_measure, values: [{ measure: own, place: state, group: black, value: 0.2727 }] }
- id: gq-02
  q: "Did Black poverty in Wisconsin fall?"
  expect: { tool: explain_change, significant: true, delta: -0.04 }
```

## 14. Deployment and operations

**Build.** `pnpm build` runs `tsc`, builds each view with `INPUT=<view>.html vite build`, and embeds the HTML into `dist/views/`. The server reads the HTML once at boot.

**Image.** Multi-stage `Dockerfile` on `node:22-slim`: install with `--frozen-lockfile`, build server and views, prune dev dependencies, run as a non-root user with a built-in `HEALTHCHECK`. The image is under 200 MB.

**Hosting.** The existing Hetzner box, managed by Coolify. The endpoint is `https://bwdp.moodyco.dev/mcp`; Coolify's proxy terminates HTTPS. Coolify builds the app from the public GitHub repo's `Dockerfile`.

**Deploys.** GitHub Actions runs `pnpm check` and `pnpm audit:sources`, and only on success triggers the Coolify deploy. Coolify's own "deploy on every push" stays off. Rollback is Coolify's redeploy of the previous build. The app holds no state that is not in git or the image.

The handoff's own deploy files (Caddyfile, `docker-compose.yml`, `deploy.sh`, the SSH deploy workflow, and the server runbook) were removed in S2. They were never the deploy path; they remain in git history. The image is built from the root `Dockerfile` on `node:22-alpine` and runs as the unprivileged `node` user.

**Ingest.** Connector ingest runs in GitHub Actions, not on the server:
- `ingest-live.yml` — nightly: refresh caches for `dhs-epht-asthma` and `dcf-licensed-childcare`; verify HMDA and Socrata releases by checking the newest year in each response.
- `ingest-files.yml` — monthly: run bulk connectors whose source changed (ETag or last-modified check); run manual-source staleness audit.
- `acs-release.yml` — each December (ACS 5-year release): detect the new year directory, run the ACS connectors, write `data/candidate/`, run parity, open a PR, and create a Linear issue "ACS 2025 release: review and merge".

**Observability.** Structured logs (pino) with `tool`, `durationMs`, `ok`, `buildId`. A weekly Slack or email summary: tool call counts, error rate, `query_source` usage per source.

**Freshness.** `build.json` holds `buildId` (for example `2026.12.31-1`), `siteBuilt` and `copiedAt`; each source has `lastIngested`. `get_data_status` computes freshness from cadence and `lastIngested` (green, amber, or red).

## 15. Building this in Claude Code

This section is the working method for the build. It follows Claude Code's guidance to keep memory short, scope rules by path, give Claude a pass/fail check, and write the spec before building.

### 15.1 One-time setup

```bash
# MCP Apps agent skills (create-mcp-app, add-app-to-server, convert-web-app)
/plugin marketplace add modelcontextprotocol/ext-apps
/plugin install mcp-apps@mcp-apps

# Linear (issues, projects, comments from Claude Code)
claude mcp add --transport http linear-server https://mcp.linear.app/mcp
/mcp        # choose linear-server → Authenticate

# Project MCP config (committed, shared with the team)
cat .mcp.json
```

```json
{
  "mcpServers": {
    "bwdp-dev": { "type": "http", "url": "${BWDP_URL:-http://localhost:3001/mcp}" },
    "linear-server": { "type": "http", "url": "https://mcp.linear.app/mcp" }
  }
}
```

### 15.2 Plan mode, phase by phase

Each stage from PRD §12 gets its own session. Enter plan mode with Shift+Tab (or `claude --permission-mode plan`), and let Claude research and propose before it edits anything.

| Stage session | Plan-mode prompt | Plan output → Linear |
|---|---|---|
| S0 Data copy | "Read docs/PRD.md and docs/TECH_SPEC.md. Write scripts/extract-site-data.ts to pull `const D` from data.fieldsinstitute.org and produce data/bwdp.json + data/sources.json in the schema from §4. Propose the plan only." | One Linear issue per script and per test |
| S1 Core server | "Plan tools 1–11, 13 and 14 in §8 and the envelope in §7.3. List every file you will create." | Issues `BWDP-1xx`, one per tool |
| S2 Live | "Plan the CI workflow, the Coolify app and domain, and the nightly site-changed check (§14). Look up current Coolify docs. Change nothing on the server without Tarik's yes." | One issue per item, plus a launch epic |
| S3 Views | "Use the create-mcp-app skill. Plan the 5 views in §9.3 against the shared runtime in §9.2." | One issue per view, one for visual QA |
| S4 Sources | "Use the add-source-connector skill for each row in §6.6. Group by connector. Include `query_source`." | One issue per connector, one per live source |
| S5 Dashboard | Separate repo; planned in its own design round after S2. | — |

After plan mode, **start a fresh session** and tell Claude: "Implement BWDP-12 from docs/TECH_SPEC.md. Run pnpm check when done and fix failures." A clean context with a written definition of done works better than one long session.

### 15.3 `CLAUDE.md` (keep it under 200 lines; it loads every session)

Write only what Claude cannot learn by reading the code: commands, non-obvious decisions, field names, and gotchas.

```markdown
# bwdp-mcp

Black Wisconsin Data MCP server (MCP Apps / SEP-1865). Read docs/PRD.md for product rules,
docs/TECH_SPEC.md for contracts. Plan first (plan mode), then build in a fresh session.

## Commands
- Install: pnpm install
- Check (must pass before any "done"): pnpm check        # tsc --noEmit && eslint . && vitest run
- One test: pnpm vitest run tests/change.test.ts
- Dev server: pnpm dev            (HTTP on :3001/mcp)
- Stdio server: pnpm start -- --stdio
- Build views: pnpm build:views
- Source audit (must pass): pnpm audit:sources
- MCP Inspector: npx @modelcontextprotocol/inspector
- Deploy: push to main; GitHub Actions runs check + audit:sources, then triggers the Coolify deploy
- Rollback: redeploy the previous build in Coolify

## Hard rules
- Never estimate, extrapolate, or forecast. Numbers come only from data/bwdp.json or live connectors.
- Never edit data/bwdp.json by hand. Regenerate with scripts/ingest or scripts/extract-site-data.ts.
- Network calls only in src/live/**. Register live endpoints in src/live/registry.ts.
- Every tool returns both `content[0].text` (full answer) and `structuredContent` (Envelope).
- Set ontoolinput/ontoolresult and app.registerTool BEFORE app.connect() in views.
- Views: host tokens only (no hex), no external origins, no dropdowns, auto-height inline.
- Views never use innerHTML for source-derived text.

## Non-obvious decisions
- SDK line: @modelcontextprotocol/server, /node, /express 2.x + ext-apps 2.x (see package.json). Do not mix 1.x packages.
- Reliability `q` is published by the site; do not recompute without a Linear-approved issue.
- Small-county rule: best county needs black >= 1000 and q != "low".
- Significance: |now - prior| > hypot(m_now, m_prior).
- View resource URIs carry a version (brief-v1.html); breaking changes get a new URI.

## Field names (site storage format)
b/pb = Black current/prior; all/h/a/w = everyone/Hispanic/Asian/White; us = U.S. Black;
v/m/q/n = value/margin/reliability/base. D.nation merges into state `us` at load.

@AGENTS.md
```

### 15.4 `.claude/rules/` — path-scoped rules (load only when relevant)

```markdown
<!-- .claude/rules/server.md -->
---
paths:
  - "src/server/**/*.ts"
---
- Register tools with registerAppTool only when a view exists; otherwise server.registerTool.
- First sentence of every tool description must stand alone (models see it without the rest).
- Annotate read-only tools with readOnlyHint: true.
- Return envelopes from src/server/envelope.ts; do not hand-build structuredContent.
```

```markdown
<!-- .claude/rules/views.md -->
---
paths:
  - "src/views/**/*"
---
- Use src/views/shared/app.ts; do not call new App() directly in a view.
- Charts: SVG bars in shared/Bar.tsx with role="img" and aria-label listing values.
- Test with ext-apps examples/basic-host (npm start in examples/basic-host, localhost:8080).
```

```markdown
<!-- .claude/rules/data.md -->
---
paths:
  - "src/data/**", "scripts/ingest/**"
---
- Every connector implements SourceConnector (scripts/ingest/types.ts) and registers in run.ts.
- Validate with zod before writing; write to data/candidate/ first, never data/bwdp.json.
- Update sources.json (lastIngested, newestData) in the same commit as the data change.
- A source change > 5x margin of error requires a Linear issue before merge.
```

```markdown
<!-- .claude/rules/tests.md -->
---
paths:
  - "**/*.test.ts", "tests/**"
---
- Parity tests compare against tests/fixtures/site-D.json (the committed site extract).
- Golden cases for change/gap live in tests/golden-questions.yaml; add a case with every logic change.
```

### 15.5 `AGENTS.md` — agent roles (imported by `CLAUDE.md`)

`AGENTS.md` is the shared, tool-neutral description of who does what. Claude Code reads it through the `@AGENTS.md` import, and other agents (Codex, Cursor) can read it directly. Pair it with custom subagents in `.claude/agents/` so the tool restrictions are enforced, not just requested.

```markdown
# AGENTS.md — bwdp-mcp

## Orchestrator (main Claude Code session)
Owns plan mode, Linear issue creation, merges. Delegates verification to subagents.

## source-verifier  (.claude/agents/source-verifier.md)
tools: Read, Grep, Glob, Bash
Checks: for every measure value in a diff, find the source URL in sources.json, open the cited
page/PDF/API (Bash: curl), compare value, period, and race coverage. Report mismatches only.

## view-reviewer  (.claude/agents/view-reviewer.md)
tools: Read, Grep, Bash, Playwright
Checks: renders each changed view in examples/basic-host, light and dark, 360px and 1280px;
reports console errors, CSP violations, overflow, contrast failures, missing 44pt targets.

## spec-reviewer  (.claude/agents/spec-reviewer.md)
tools: Read, Grep, Glob
Reads docs/TECH_SPEC.md + the diff. Reports requirements not implemented and edge cases without
tests. Skips style.

## connector-builder (skill: add-source-connector)
Implements one SourceConnector per Linear issue using the template; runs audit:sources and parity.
```

```markdown
<!-- .claude/agents/spec-reviewer.md -->
---
name: spec-reviewer
description: Reviews a diff against docs/TECH_SPEC.md before a PR. Use after implementing a tool, view, or connector.
tools: Read, Grep, Glob
---
You review code you did not write. Compare the changed files with docs/TECH_SPEC.md.
Check every listed requirement, envelope field, annotation, and edge case. Report only gaps that
affect correctness. Skip style. End with a one-line verdict: PASS or FAIL with the top 3 gaps.
```

### 15.6 Linear workflow

1. Create a Linear project `bwdp-mcp` with milestones S0–S5.
2. At the end of each plan-mode session: "Create a Linear issue for each task in the plan under the S4 milestone, with the spec section as the description."
3. Before implementing an issue: "Get BWDP-23 from Linear and implement it."
4. Commit messages reference the issue: `feat(connectors): HMDA aggregations (BWDP-23)`. Linear links the branch and PR automatically.
5. When `acs-release.yml` finds a new ACS year, it opens "ACS 2025 release: review and merge" in Linear with the parity diff attached.

### 15.7 Checks Claude Code enforces (not just asks for)

```json
// .claude/settings.json — Stop hook: Claude cannot end a turn while the check fails
{
  "hooks": {
    "Stop": [
      { "hooks": [ { "type": "command", "command": "pnpm check 1>&2 || exit 2" } ] }
    ]
  }
}
```

Also useful: a deny rule for edits to `data/bwdp.json` (regenerate only), and `/code-review` on every PR.

### 15.8 Verification loop

1. `pnpm check` (types, lint, unit, parity).
2. `pnpm audit:sources`.
3. MCP Inspector: `tools/list`, one call per tool, one `resources/read`.
4. `claude mcp add bwdp -- pnpm start -- --stdio`, then `/mcp` in Claude Code. Ask Case 7 from the PRD.
5. Claude Desktop with a stdio entry: ask Case 1 and confirm the `brief` view renders.
6. `cloudflared tunnel --url http://localhost:3001`, add as a claude.ai custom connector, test app tools.
7. Run `spec-reviewer`, then open the PR with `/code-review`.

### 15.9 Common mistakes to avoid

| Mistake | Do instead |
|---|---|
| Writing a 600-line `CLAUDE.md` describing the file tree | Keep commands, hard rules, and non-obvious decisions. Let Claude read the code |
| Telling Claude "be careful with data" | Give it a deterministic check (`pnpm check`, Stop hook) and a parity test |
| Planning and building in one long session | Plan, create Linear issues, `/clear`, implement one issue at a time |
| Registering `ontoolresult` after `connect()` | Register all handlers before `connect()` |
| Using dropdowns and popovers in views | Segmented buttons and chips (menus get clipped) |
| Hard-coding colors | Host tokens; test dark mode |
| Forgetting the text block | Every tool returns a full text answer |
| Mixing MCP SDK 1.x and 2.x packages | 2.x only, pinned, noted in `CLAUDE.md` |
| Loading fonts/icons from a CDN | Inline them; `ui.csp` stays empty |
| Editing the dataset by hand | Regenerate through connectors; the hook and deny rule block edits |

## 16. Acceptance criteria (definition of done)

**S0.** `pnpm check` and `pnpm audit:sources` pass. `data/bwdp.json` reproduces every non-cite-only value of the site build dated 2026-12-31. `data/sources.json` has 47 tracked and 278 library records with all required fields.

**S1.** 13 tools (`list_catalog`, `get_measure`, `compare_counties`, `explain_change`, `calculate_gap`, `get_topic_brief`, `find_help`, `find_business_support`, `search_sources`, `get_source`, `get_data_status`, `search_library`, `search_clinical_trials`) appear in MCP Inspector with titles, schemas, and annotations. Each returns text and structuredContent. `get_measure`, `compare_counties`, `explain_change`, and `calculate_gap` pass their golden cases. The five demo questions pass as tests, the golden-question suite is at 95% or better, and the PRD Case 7 text check passes. Prompts, resources, `/healthz`, and the rate limit are in place. Works in Claude Code over stdio.

**S2.** `https://bwdp.moodyco.dev/mcp` is live through Coolify with `/healthz` green from an external check. A claude.ai custom connector runs the five demo moments. Deploy is gated on tests and rollback has been tried once. The nightly site-changed check runs. `ui.domain` computed for Claude. README with install commands for Claude Desktop, claude.ai, Claude Code, and ChatGPT.

Before the server is reachable from the internet (section 7.1):

- Host validation and the decision on CORS `*`: done in code (MOO-1022).
- The container port is not published; only the proxy reaches it.
- `PUBLIC_SERVER_URL` is set in Coolify.
- `TRUST_PROXY_HOPS=1` is set in Coolify.
- Exactly one proxy is in front of the server.
- No other container on the shared network can reach the port (unpublishing the port does not ensure this).

**S3.** 5 views render in Claude Desktop, the basic host (360 px and 1280 px, no console or CSP errors), and claude.ai. Playwright matrix passes in light and dark. App tools `set_place` and `set_measure` work on claude.ai. Every view stays under the bundle budget with an empty CSP.

**S4.** Every `live` source in §6.6 is queryable via `query_source` with zod-validated params and fixtures in tests (all 14 tools now listed). Each connector has recorded fixtures and either reproduces the site's figure or has a written mismatch report. `get_data_status` reports freshness for all 47. Manual sources have review records. Nightly and monthly Actions run green for two weeks.

## 17. Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Source formats change (PDFs, Excel layouts, API fields) | High | Medium | Connector fixtures, zod validation, fail-fast boot, Linear issue on change detection |
| Small-area estimates misread as precise | Medium | High | Reliability flags on every value, min-1,000 rule, caveats in every envelope |
| Model paraphrases numbers incorrectly | Medium | High | Server-formatted `display` strings; instructions to copy, not reformat; golden questions |
| Host capability differences (fullscreen, app tools, downloads) | Medium | Medium | Inline-first design; text fallback; feature-detect host context |
| Licensing of report-only sources | Medium | Medium | `cite-only` license mode; never copy text beyond a short quote |
| MCP Apps spec draft changes | Low | Medium | Pin SDK; versioned view URIs; follow ext-apps releases |
| Sensitive topics presented without care | Medium | High | Curated text from the site; review checklist; spec-reviewer on content changes |
