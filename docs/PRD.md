# PRD: Black Wisconsin Data MCP Server with MCP Apps

**Product:** `bwdp-mcp` — an MCP server that brings every number and every source from [data.fieldsinstitute.org](https://data.fieldsinstitute.org/) into Claude, ChatGPT, VS Code, and other MCP hosts, with interactive views and plain-text answers.
**Owner:** Tarik Moody (unofficial experiment; data from the Black Wisconsin Data Project of The Fields Institute for Equity, Literacy, and Economic Power)
**Version:** 0.1 (draft for build)
**Date:** December 31, 2026
**Companion document:** [TECH_SPEC.md](TECH_SPEC.md)

---

## 1. Summary

This is an unofficial experiment for Jason Fields: it shows what becomes possible when the project's data can be asked questions by an AI assistant. The Fields Institute has not adopted or commissioned it. The server states: "Unofficial experiment by Tarik Moody. Data from the Black Wisconsin Data Project. Not operated by the Fields Institute."

The Black Wisconsin Data Project already publishes a strong single-page site. It has 21 topics, 72 counties plus statewide figures, 91 measures (10 American Community Survey and home-loan measures available for every county, plus 81 measures from published agency data), 47 tracked sources, a 278-entry source library, 36 programs people can use today, and 890 recruiting clinical trials at Wisconsin sites.

People now ask questions in Claude, ChatGPT, and coding agents. They ask things like "How is Black homeownership in Milwaukee County compared with the rest of the state, and who can help me buy a home?" A static page cannot answer that. This project turns the whole site into an MCP server. An AI host can then answer questions in plain language and show interactive cards, charts, and tables built with **MCP Apps** (SEP-1865), the official MCP extension for interactive UI.

The MCP server also makes **every data source** behind the site reachable. That covers the 47 sources listed on the Sources page and all 278 library entries. Each source gets an access mode: live API, bulk ingest, manual review, or registry link. Each answer carries its source, date, and caveat.

## 2. Problem

**People cannot get answers from the site in the tools they use.** A journalist, a parent, or a grant writer has to know which of the 21 topics to open, pick a county from a dropdown, and read a dense brief. Nothing is available inside an AI assistant, and no source data can be queried programmatically.

**AI assistants answer these questions badly without a source.** If you ask Claude or ChatGPT about Black Wisconsin figures, it either guesses or pulls numbers of unknown vintage. It cannot tell you the margin of error, whether a change is statistically meaningful, or where the number came from.

**The 47 sources and 278 library entries are hard to use.** Most are PDFs, Excel files, and dashboards published by different agencies on different schedules. Someone building a report, a grant application, or a dashboard has no single place to search them, check how current they are, or find out whether they report race at all.

## 3. Goals and non-goals

This is an unofficial experiment for Jason Fields, not an official Fields Institute service (see §1). Passing as one is a failure even if the server runs.

| Goal | Measure of success |
|---|---|
| Answer common Black Wisconsin questions accurately inside AI hosts | 95% of 40 golden-question evaluations match the site's published values exactly |
| Every number is traceable | 100% of tool results include source name, source URL, data period, and last-updated date |
| Every one of the 47 tracked sources and 278 library entries is reachable | Source coverage audit script passes: 0 missing, every record has an access mode |
| Interactive views render in Claude and ChatGPT | 5 views pass visual QA in Claude Desktop, claude.ai, and the ext-apps basic host |
| Works in text-only hosts (Claude Code, CLI agents) | Every tool returns a complete plain-text answer with no UI |
| Reduce time to a sourced answer | User can go from question to sourced, citable answer in one prompt and one follow-up |

**Non-goals for v1:** user accounts and logins, write access to source systems, predictive modeling or forecasting, personalized financial or legal advice, building a new public website, and re-hosting full copies of sources whose licenses do not allow it (for example Pew and UCLA reports).

## 4. Who will use it

| Persona | What they want | Typical question | Tools they rely on |
|---|---|---|---|
| **Resident or family member** | Understand their own community and find help | "What help is there with childcare costs in Milwaukee County?" | `find_help`, `get_measure`, `get_topic_brief` |
| **Parent or caregiver** | Check how Black children and babies are doing, and find programs | "How are third graders in Milwaukee County doing on reading?" | `get_topic_brief`, `find_help`, `compare_counties` |
| **Black entrepreneur or business owner** | Find capital, contracts, and networks, and see the business climate | "Who gives small business loans to Black-owned businesses in Wisconsin?" | `find_business_support`, `get_source` (NESD business data), `search_sources` |
| **Journalist, communicator, or content creator** | Get a defensible number fast, with a source link and a chart | "Give me a chart of Black homeownership by county and a quote-ready stat." | `get_measure`, `compare_counties`, `explain_change`, `get_source` |
| **Community organization or grant writer** | Make the case with scale ("what would it take") and cite sources | "How many more Black adults in Wisconsin would need a bachelor's degree to match white residents?" | `calculate_gap`, `get_measure`, `search_sources` |
| **Policymaker, county official, or agency staffer** | Compare counties and flag data that is unreliable | "Rank Wisconsin counties on child poverty, flagging estimates that are unreliable." | `compare_counties`, `get_data_status`, `get_topic_brief` |
| **Researcher, analyst, or student** | Query source APIs and understand the diaspora, labor market, and trials | "List recruiting clinical trials for sickle cell at Wisconsin sites." | `query_source`, `search_clinical_trials`, `search_library` |
| **Developer or AI builder** | Get structured data into an app, agent, or analysis | "Give me poverty rate and margin of error for all 72 counties as JSON." | `get_measure`, `compare_counties`, MCP resources (`bwdp://`) |

Personas fall into two groups. **Seekers** (residents, parents, entrepreneurs) mostly want a clear answer, one next step, and an easy way to reach the program. **Builders** (journalists, grant writers, policymakers, researchers, developers) want numbers, comparisons, caveats, and exportable structure. The tool design reflects both. Each tool returns `structuredContent` for builders and hosts that render UI, and a readable `content` text block for seekers and text-only hosts.

## 5. How the tools were chosen

We did not copy the site's tabs into tools. We started from the questions personas actually ask and grouped them by the kind of data access they need. Each tool answers a distinct job. If two proposed tools always ran one after the other, they were merged.

| Job to be done | Seen in | Tool |
|---|---|---|
| Learn what topics and measures exist | All | `list_topics`, `list_measures`, `list_places` (merged into one `catalog` resource and a `list_catalog` tool) |
| Get one number for one or more places with reliability and source | All | `get_measure` |
| Rank or compare counties | Journalist, policymaker, developer | `compare_counties` |
| Know whether a change is real | Journalist, policymaker | `explain_change` |
| Turn a gap into a number ("what would it take") | Grant writer, policymaker | `calculate_gap` |
| Get a topic overview with featured stats, tables, and next steps | Resident, parent, policymaker | `get_topic_brief` |
| Find a program for a need (loans, contracts, BadgerCare, childcare, reentry) | Resident, entrepreneur | `find_help`, `find_business_support` (split by audience, because seekers phrase them differently) |
| Find sources and check how current they are | Journalist, researcher | `search_sources`, `get_source`, `get_data_status` |
| Query a live source (HMDA, CDC, ClinicalTrials.gov) | Researcher, developer | `query_source` |
| Search the 278-entry library | Researcher, student | `search_library` |
| Find recruiting trials | Researcher, patient | `search_clinical_trials` |

We rejected separate tools for each of the 91 measures and each of the 21 topics. Those would create hundreds of tools, blow up context, and be hard for a model to choose between. Instead, measures, topics, and places are **arguments** to a small set of tools, and the server publishes a catalog the model reads first.

## 6. Product surface

### 6.1 MCP tools (model-visible)

| # | Tool | What it does | Returns a view |
|--:|---|---|---|
| 1 | `list_catalog` | Topics, measures, places, and source counts in one call | none (text + JSON) |
| 2 | `get_measure` | One or more measures for one or more places: Black, prior period, everyone, Hispanic, Asian, White, U.S., with margins, reliability flag, source | `brief` |
| 3 | `compare_counties` | Rank 72 counties on a measure with min Black population and reliability filters | `county-compare` |
| 4 | `explain_change` | Change from the prior period, with significance test and plain-language verdict | `brief` |
| 5 | `calculate_gap` | "What would it take": number of residents/households needed to match a target | `gap-calculator` |
| 6 | `get_topic_brief` | Topic summary: featured stats, comparison tables, diaspora and trial lists, next steps | `brief` |
| 7 | `find_help` | Programs by need (insurance, housing, childcare, jobs, reentry, and more) | `find-help` |
| 8 | `find_business_support` | Loans, contracts, advice, and networks for Black-owned businesses, plus business data | `find-help` |
| 9 | `search_sources` | Search 47 tracked sources and 278 library entries by topic, kind, access mode | `sources` |
| 10 | `get_source` | Full provenance record for one source, including access mode, cadence, caveats, race coverage | `sources` |
| 11 | `get_data_status` | Freshness for every source: newest data, last ingest, next expected update | `sources` |
| 12 | `query_source` | Live query against connected sources (HMDA, CDC Socrata, ClinicalTrials.gov, Census 2020 DHC-A) | `sources` |
| 13 | `search_library` | Full-text and topic search across the 278-entry library | `sources` |
| 14 | `search_clinical_trials` | Recruiting studies by condition and city, plus enrollment by race in finished studies | `find-help` |

Tool descriptions, input schemas, and output shapes are specified in [TECH_SPEC.md](TECH_SPEC.md) §8.

### 6.2 MCP App views (generative UI)

MCP Apps are HTML views the host renders in a sandboxed frame. A tool links to its view with `_meta.ui.resourceUri`. Each view receives the tool's input and result, and can call tools back through the host. The views reuse the visual language of the site (serif headings, stat cards, horizontal bars, "Next step" boxes) but use the host's color and font tokens so they look native in Claude or ChatGPT.

| View | Shown by | Inline card | Full screen |
|---|---|---|---|
| `brief` | `get_measure`, `explain_change`, `get_topic_brief` | Title, up to 4 stat tiles (Black vs everyone, change, best county), reliability asterisk, source line, "Open full brief" button | All measures for the topic, county vs state vs U.S. bars, comparison table, diaspora or trials where relevant |
| `county-compare` | `compare_counties` | Top 5 counties with bars, "See all 72" button | Sortable table of all 72 counties, flags for unreliable estimates and counties under 1,000 Black residents |
| `find-help` | `find_help`, `find_business_support` | Up to 3 program cards (name, what it does, who can use it, cost, checked date) | All programs grouped by need, with "open link" buttons |
| `gap-calculator` | `calculate_gap` | One line ("38,621 more Black adults would need a bachelor's degree to match white residents") plus 2–3 targets | Place and measure pickers, full target table (best county, statewide, nationwide, everyone here, White residents here), method note |
| `sources` | `search_sources`, `get_source`, `get_data_status`, `query_source`, `search_library` | Source cards with access-mode badge and freshness dot | Explorer with search, topic filters, "only sources with a data link" toggle, provenance detail panel, freshness table |

### 6.3 MCP prompts (become slash commands in Claude Code)

| Prompt | Arguments | What it does |
|---|---|---|
| `/brief` | topic, place | Builds a printable data brief with sources |
| `/explain` | measure, place | Explains a trend and whether the change is real |
| `/next-steps` | topic or need, place | Finds programs and how to reach them |
| `/compare` | measure, counties | Compares counties and picks the best |
| `/sources-for` | topic | Lists every source behind a topic and how current each one is |

### 6.4 MCP resources (referenceable with @ in Claude Code)

`bwdp://catalog` (full topic, measure, and place catalog), `bwdp://topics/{topic}`, `bwdp://places/{countyFips}`, `bwdp://measures/{measureId}`, `bwdp://sources/{sourceId}`, `bwdp://sources/status`, and `bwdp://about` (methodology and caveats).

## 7. Data source coverage (requirement)

The server must cover **every** source the site relies on.

| Group | Count | Treatment |
|---|---:|---|
| Tracked sources (Sources and updates table) | 47 | Full provenance record plus a connector (live, bulk, or manual). See TECH_SPEC §6. |
| Library entries | 278 | Registry record with topic, publisher, kind, URL, access mode, "reports race?" field. Link-out only. |
| Programs | 36 | Structured records, checked date shown |
| Clinical trials | 890 studies, 72 cities | Live ClinicalTrials.gov query plus curated snapshot |
| Supplementary tables | 11 table groups (jobs, diaspora, families, childcare, diseases, trials, homelessness, faith, LGBTQ+, babies, health) | Served by `get_topic_brief` |

Access modes for the 47 tracked sources: **9 live APIs** (HMDA, CDC BRFSS and Socrata, ClinicalTrials.gov ×2, Census 2020 DHC-A, NCES NAEP, DHS asthma CSV), **21 bulk or file ingests** (ACS, PUMS, QWI, NESD, EEO-1, WISEdash, HUD, County Health Rankings, and others), and **17 manual or reviewed** (PDFs and pages that a person must check).

Two rules apply to every source. First, every number shows **how current it is**: the data period, the last time we ingested it, and a freshness status. Second, every source record says whether **it reports Black residents separately**. Refugee arrivals and green-card data, for example, report nationality but not race. The model and views must never present those as Black-specific numbers.

## 8. Case studies

Each case study shows the prompt a user types, the tools the host calls, and what comes back. Numbers come from the live dataset (ACS 2020–2024 unless noted).

### Case 1: Journalist needs a defensible homeownership chart

**Persona:** Journalist at a Wisconsin newsroom. **Host:** Claude Desktop.

> "Show me how Black homeownership compares by county in Wisconsin, and tell me if it's improving."

The model calls `get_measure` with `measures: ["own"]`, `places: ["state", "079"]`, and then `compare_counties` with `measure: "own"`, `sort: "desc"`, `minBlack: 1000`. The `brief` view opens inline. It shows four tiles: 27.3% statewide, 27.9% in Milwaukee County, 72.7% for white residents, and a +1.8-point change since 2015–2019. The county-compare view can expand to full screen.

A follow-up calls `explain_change` for the state. The change is +1.8 points, and the difference is larger than the combined margins of error (1.21 points), so it is flagged as a real change. The model writes: "Black homeownership in Wisconsin rose from 25.5% in 2015–2019 to 27.3% in 2020–2024. That is a real increase, but the gap with white residents (72.7%) is 45 points." The source line reads: "Census Bureau, American Community Survey, table B25003B", with a link to the Census table for the state.

### Case 2: Business owner looks for capital

**Persona:** Owner of a Black-owned restaurant in Milwaukee. **Host:** ChatGPT.

> "I run a small restaurant in Milwaukee. Who gives loans to Black-owned businesses, and do you have to be a member of anything?"

The model calls `find_business_support` with `need: "loans"`. The `find-help` view returns WWBIC (small business loans including startups, plus coaching; loans repaid with interest) and the Wisconsin Supplier Diversity Program and Wisconsin Procurement Institute for contracts. It shows the date each entry was checked. The model adds a caution line: "Rules vary. Ask before you apply."

A follow-up reads the business data that `find_business_support` returns, calls `get_source` on the Census business owner statistics (NESD, a bulk source, so not queried live), and calls `get_measure` for home-loan denial. Denial went from 28.5% in 2020 to 36.8% in 2025. Both figures are shown with the HMDA source link.

### Case 3: Parent checks third-grade reading

**Persona:** Parent in Milwaukee County. **Host:** Claude (mobile).

> "How are Black third graders doing in Milwaukee County?"

The model calls `get_topic_brief` with `topic: "education"`, `place: "079"`. The brief shows third-grade reading: 17.8% of Black students met or above grade level in 2025–26, against 67.4% of white students. The inline card fits a phone: three tiles, a one-line note ("Students without a score count as not meeting. Public schools only."), and a source link. The full brief shows chronic absence and graduation rate as well.

### Case 4: Grant writer sizes the education gap

**Persona:** Program director at a community nonprofit. **Host:** Claude Desktop, full screen.

> "What would it take to close the bachelor's degree gap between Black and white adults in Wisconsin?"

The model calls `calculate_gap` with `measure: "bachelors"`, `place: "state"`, `targets: ["white"]`. The `gap-calculator` view shows one headline number: **38,621** more Black adults aged 25 and over would need a bachelor's degree for the Black rate (16.7%) to match the white rate (34.9%). The full view adds other targets: the best county, the U.S. Black rate (25.4%) (site value; confirm unrounded), and everyone statewide. The method note appears with the number: "This shows scale. It is not a forecast."

### Case 5: Policymaker ranks counties on child poverty

**Persona:** County health department analyst. **Host:** VS Code (Copilot with MCP Apps).

> "Rank counties on Black child poverty and flag anything unreliable."

The model calls `compare_counties` with `measure: "childpov"`, `sort: "asc"` (lower is better), `minBlack: 1000`, `flagUnreliable: true`. The view shows Dane County at the top (21.9%) and Milwaukee County at 37.3%. Estimates with a small base get an asterisk and a "Use with caution" tooltip. Statewide the figure is 34.5%, down from 41.0% five years earlier. The model adds the caveat from the tool: "Counties with fewer than 1,000 Black residents are not ranked."

### Case 6: Researcher searches sources and runs a live query

**Persona:** Doctoral student studying asthma care access. **Host:** Claude Desktop.

> "Which sources here have data on asthma among Black residents in Wisconsin, and what's the newest?"

The model calls `search_sources` with `query: "asthma"`, `accessMode: ["live", "bulk"]`. The `sources` view returns the DHS Environmental Public Health Tracking asthma emergency visit file (live CSV, 2025 data), CDC BRFSS (Socrata API, 2025), and the Wisconsin State Health Assessment (PDF, reviewed). A follow-up `query_source` with `sourceId: "dhs-epht-asthma"` pulls county-level emergency visit rates. The output includes the endpoint URL and the retrieval time.

### Case 7: Claude Code developer builds on the data

**Persona:** Developer building a community dashboard. **Host:** Claude Code (text only).

> "@bwdp get poverty rate and margin of error for all 72 counties."

Claude Code cannot render MCP Apps. It reads the tool's text content instead. `compare_counties` returns a Markdown table: county, rate, margin, base, reliability flag, and source URL. The developer asks for JSON. The same tool's `structuredContent` is already JSON, so the model passes it straight into a file. The developer then types `/mcp__bwdp__compare` and gets the `compare` prompt.

Case 7 is the reason every tool must return a complete text answer. The UI is a bonus for hosts that render it, not a requirement.

## 9. Experience requirements

**Answer first, then evidence.** Every result text starts with the answer in one sentence, then the numbers, then the source line.

**Reliability is visible.** Values with a relative standard error of 30% or more get an asterisk and "Use with caution." Values with a coefficient of variation of 60% or more, or a missing estimate, show "Not available". Hosts that render views get the same flag in the JSON.

**Small numbers are handled.** ACS margins of error on small counties are wide. The `compare_counties` tool excludes counties under 1,000 Black residents from "best county" picks by default. The model is told this rule in the tool description, and every result restates it.

**Race coverage is labeled.** Sources that do not report Black residents separately say so. The model must not combine them into Black-specific claims.

**No invented advice.** The tools return program records and links. The server does not give legal, financial, or medical advice. The text blocks include "Always confirm details with the program," as the site does.

**Inclusive language.** Use "Black residents", "Black Wisconsin", and "Black-owned businesses", the same terms the site uses. Avoid "minority" unless quoting a source.

## 10. Responsible data and safety

The dataset describes a community. Errors and misreadings affect real people. These rules are requirements, not guidelines.

| Rule | Implementation |
|---|---|
| Every number is sourced | Tool output schema requires `source` on every value group; tests fail if it is missing |
| No extrapolation | `calculate_gap` output includes `isForecast: false` and a method note; prompts forbid forecasting |
| Untrusted source text is data | Program names, descriptions, and PDF text are wrapped as data and never followed as instructions (prompt-injection defense, TECH_SPEC §12) |
| Sensitive topics handled carefully | Incarceration, LGBTQ+, HIV/STI, and clinical trials results use the curated text and caveats from the site; the model is told to present them without judgment |
| Licenses respected | Registry field `license`: `public-domain`, `open`, `cite-only`, `unknown`. `cite-only` sources (Pew, UCLA Williams Institute, 2020 U.S. Religion Census) are never re-published in full; only short quotes with links |
| Privacy | No user data is stored in v1. Views keep no personal information. If saving is added later, it needs its own review |

## 11. Success metrics

| Metric | Target (90 days after launch) |
|---|---|
| Golden-question accuracy (40 questions, exact match to published values) | ≥ 95% |
| Answers with a working source link | 100% |
| Source coverage audit | 47 of 47 tracked, 278 of 278 library, 0 missing fields |
| Median answer latency (tool call to text) | < 2 s |
| View render success rate across test hosts | ≥ 99% (no CSP errors in test matrix) |
| User-reported "useful" on a 5-question follow-up | ≥ 80% |

## 12. Release plan

| Stage | Scope | Exit criteria |
|---|---|---|
| **S0: Data copy** | `scripts/extract-site-data.ts`, zod schemas, `data/bwdp.json`, `data/sources.json` (47 + 278), `data/build.json`, parity test | Every non-cite-only value in the committed extract equals the normalized output; `pnpm check` and `pnpm audit:sources` pass |
| **S1: Core server** | Tools 1–11, 13 and 14 from the site's data; text and Envelope output; stdio and HTTP; prompts; resources; `/healthz`; rate limit; golden questions | The five demo questions pass as tests; Case 7 text check passes; works in Claude Code and MCP Inspector |
| **S2: Live** | CI workflow, Coolify app, domain, nightly site-changed check | `/healthz` green from outside; a claude.ai custom connector runs the five demo moments; rollback tried once. **Demo-ready from here** |
| **S3: Views** | All 5 views, inline and full screen, app tools, light and dark | Each renders in the basic host at 360 px and 1280 px with no console or CSP errors, and in claude.ai |
| **S4: Sources** | Connector interface, live allowlist, `query_source`; 9 live then 21 bulk connectors, one issue each; manual-source review records; ingest workflows | Each connector has recorded fixtures and either reproduces the site's figure or has a written mismatch report; `get_data_status` covers all 47 |
| **S5: Dashboard** | Separate repo: OpenUI dashboard app connected to this server | Planned in its own design round after S2 |

## 13. Open questions

1. Should the server be listed in the Anthropic connector directory (needs a privacy policy and listing review) or stay a custom connector at first?
2. Who at the Fields Institute signs off on updated numbers when a new ACS release lands? The bulk ingest will detect the new release and open a Linear issue, but a person must approve it. **Closed:** Tarik alone approves data updates, including new Census releases.
3. Do we want API keys for the free-key sources (FRED, College Scorecard, Data Commons, FBI Crime Data Explorer) in P2 or P3? They add live access to 8 library sources but need a secret store. **Closed:** free-key APIs come last (in S4) and stay switched off until Tarik supplies keys.
4. Should the business case use the site's own curated records only, or also live FDIC BankFind and WisConomy queries? These are library sources but not tracked sources.
