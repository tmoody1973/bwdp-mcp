# bwdp-mcp

Black Wisconsin Data MCP server (MCP Apps / SEP-1865). Read docs/PRD.md for product rules and
docs/TECH_SPEC.md for contracts. Plan first in plan mode, then build each issue in a fresh session.

## Commands
- Install: pnpm install
- Check (must pass before any "done"): pnpm check   # tsc --noEmit && eslint . && vitest run
- One test: pnpm vitest run tests/change.test.ts
- Dev server: pnpm dev (HTTP on :3001/mcp)
- Stdio server: pnpm -s start -- --stdio
- Build views: pnpm build:views
- Source audit (must pass): pnpm audit:sources
- Census check (needs CENSUS_API_KEY; writes data/checks.json and a report): pnpm check:sources
- MCP Inspector: npx @modelcontextprotocol/inspector
- Smoke check against a running server: pnpm smoke [url]   # real client: health, 13 tools, one call
- Build the image locally: docker build -t bwdp-mcp:test .
- Deploy: merge a pull request into main (direct pushes are refused). ci.yml runs check + audit:sources + build; on success deploy.yml asks Coolify to release and confirms /healthz reports that commit (https://bwdp.moodyco.dev/mcp)
- Rollback: Coolify > bwdp-mcp app > Rollback > "Roll Back To This Image" (about 25 s). Return to latest: run the deploy workflow by hand
- Nightly: site-check.yml downloads the site; if its data changed it opens a pull request. Its check is held until someone presses "Approve and run workflows"
- Monthly: source-check.yml fetches the Census tables and compares them with the site; if the results changed it opens or refreshes one pull request (branch source-check/acs-core) whose text is the report. Merging changes no figure
- Design decisions: docs/DESIGN_NOTES.md (wins over PRD and spec where they differ)

## Hard rules
- Never estimate, extrapolate, or forecast. Numbers come only from data/bwdp.json or live connectors.
- Never edit data/bwdp.json by hand. Regenerate with scripts/ingest or scripts/extract-site-data.ts.
- Network calls only in src/live/**. Register every live endpoint in src/live/registry.ts.
- Every tool returns both `content[0].text` (the full answer) and `structuredContent` (Envelope).
- In views, set ontoolinput/ontoolresult and call app.registerTool BEFORE app.connect().
- Views: host tokens only (no hex), no external origins, no dropdowns, auto-height inline.
- Views never use innerHTML for source-derived text.

## Non-obvious decisions
- SDK line: @modelcontextprotocol/server, /node, /express 2.x + @modelcontextprotocol/ext-apps 2.x (see package.json). Do not mix 1.x packages.
- Reliability `q` is published by the site; do not recompute without a Linear-approved issue.
- Small-county rule: "best county" needs black >= 1000 and q == "ok" (the site's rule). Ties share a rank.
- Significance: |now - prior| > hypot(m_now, m_prior).
- View resource URIs carry a version (brief-v1.html); breaking changes get a new URI.
- Cite-only is three sources (Pew, Williams Institute, 2020 U.S. Religion Census), checked by source wherever a record appears.
- `q: low` place values are placeholders (value 0): withhold them, say "not published for this place".
- Measure rates are fractions (0.2727); published figures are display numbers (19.5 means 19.5%).
- A published figure's source is the ROW's `sourceId`; one measure id can have different sources by place.

## Field names (site storage format)
b/pb = Black current/prior; all/h/a/w = everyone/Hispanic/Asian/White; us = U.S. Black;
v/m/q/n = value/margin/reliability/base. D.nation merges into the state `us` field at load.

@AGENTS.md
