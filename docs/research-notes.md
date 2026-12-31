# Research notes (2026-12-31)

## The site
- https://data.fieldsinstitute.org/ is a single self-contained HTML file (~1.1 MB, one inline <script>, no external JS). Data lives in `const D={...}`; built "December 31, 2026"; sponsor: The Fields Institute for Equity, Literacy, and Economic Power.
- meta: ACS year 2024, period 2020-2024, prior 2015-2019; loans 2025, loans_prior 2020.
- 21 topics, 10 core ACS/HMDA measures, 72 counties + state, 81 published (non-ACS) measures across 16 areas (501 rows), 47 sources, 278 library entries (29 are APIs), 36 programs/resources in 14 areas/19 needs, 890 clinical trial studies across 72 cities, 16 technical colleges, diaspora 305 rows, 6 supplementary tables (deaths, infant, childcare, homeless, faith, lgbtq), people (occupation, class of worker, citizenship, kids, language), business (loans by year 2018-2025, industry, conditions).
- Value shape per measure per place: {b, pb, all, h, a, w, us} each {v, m (margin of error), q ('ok'|'care'|'low'), n (base count)}. Income is dollars, rest percentages.
- Census link: https://data.census.gov/table/ACSDT5Y2024.<TABLE>?g=050XX00US55<COUNTY FIPS> (state 040XX00US55).
- Gap logic ("What would it take"): best county among counties with >=1,000 Black residents and reliable estimate; estimate = b.n * |goal - current|; "Already there" when goal is not better than current; "This shows scale. It is not a forecast."
- Significance: `sure = |diff| > hypot(margin_current, margin_prior)`.
- Reliability: ok() = v present and q !== 'low'; 'care' flagged with asterisk.
- Every figure links to its source; every topic points to a "next step" program.

## MCP Apps
- SEP-1865, stable spec 2026-01-26. https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp
- Tool links UI with `_meta.ui.resourceUri`; resource MIME `text/html;profile=mcp-app` (RESOURCE_MIME_TYPE). registerAppTool/registerAppResource from `@modelcontextprotocol/ext-apps/server`. https://claude.com/docs/connectors/building/mcp-apps/quickstart
- Handshake ui/initialize, notifications tool-input/tool-result; View can callServerTool, ui/message, ui/open-link; display modes inline/fullscreen/pip. Default-deny CSP; declare ui.csp connectDomains/resourceDomains/frameDomains. https://mcp.so/blog/mcp-apps-guide
- Claude Code calls the tool as text and does not render the UI (claude quickstart). Render in Claude Desktop/claude.ai via custom connector (needs public HTTPS or tunnel). https://claude.com/docs/connectors/building/mcp-apps/quickstart
- When structuredContent is present, Claude Code's tool_result is that JSON as a string.
- ui.domain for Claude = first 32 hex of sha256(serverUrl) + ".claudemcpcontent.com".
- App tools: app.registerTool (zod >=4.2 with ext-apps 2.x), require approval, 45 s limit, must return text block; remote connector required; not available in every org. https://claude.com/docs/connectors/building/mcp-apps/app-tools
- Design: host style tokens (var(--color-background-primary) etc.), inline card limits (auto-height, no nested scroll, <=5 data points, <=2 actions), fullscreen for dashboards, 44pt touch, 320px min, light/dark, no dropdowns. https://claude.com/docs/connectors/building/mcp-apps/design-guidelines
- SDK versions: Claude quickstart uses ext-apps 1.x with @modelcontextprotocol/sdk 1.x; ext-apps quickstart uses @modelcontextprotocol/sdk (2.x ecosystem: @modelcontextprotocol/server). Pin versions.
- Bundling: Vite + vite-plugin-singlefile. React bindings: useApp, useHostStyles. Test host: examples/basic-host (localhost:8080). MCP Inspector.
- ext-apps agent skills: `/plugin marketplace add modelcontextprotocol/ext-apps` then `/plugin install mcp-apps@mcp-apps` (create-mcp-app, add-app-to-server, convert-web-app, migrate-oai-app).

## Claude Code
- https://code.claude.com/docs/en/mcp — `claude mcp add --transport http name url`, `--header`, `--scope project` writes .mcp.json, env var expansion ${VAR:-default}, `@` resource mentions, `/` MCP prompts as commands, elicitation, alwaysLoad.
- Linear: `claude mcp add --transport http linear-server https://mcp.linear.app/mcp` then `/mcp` to sign in. https://linear.app/docs/mcp
- https://code.claude.com/docs/en/best-practices — keep CLAUDE.md short (what Claude can't find), /init, /doctor, .claude/rules/ with paths:, skills, subagents with restricted tools, Stop hooks for typecheck, spec-first then fresh session, /code-review, plan-then-build.
