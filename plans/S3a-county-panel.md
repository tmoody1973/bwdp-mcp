# S3a: the county ranking panel, live in claude.ai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When someone asks Claude to rank counties, a panel appears in the chat showing the ranking as bars, with what was left out and why. One panel, working end to end in claude.ai, before the other four are built.

**Architecture:** A panel ("view") is one self-contained HTML file. The server hands that file to the host as a resource, and the `compare_counties` tool says "show my answer with that file". The host loads the file in a sandboxed frame and passes it the tool's `structuredContent` (the Envelope). The view draws from the Envelope and nothing else. The text answer is unchanged, so hosts that cannot show panels lose nothing.

**Tech Stack:** `@modelcontextprotocol/ext-apps` 2.x (server helpers and the view-side `App`), Vite with `vite-plugin-singlefile` (bundles a view into one HTML file), plain TypeScript and DOM in the view (no UI framework), Playwright for screenshots.

**Spec:** `docs/TECH_SPEC.md` section 9 and 7.3; `docs/DESIGN_NOTES.md` (wins where they differ); `.claude/rules/views.md`. Look approved by Tarik on 2026-12-31 from a static mock (`county-compare`, inline, light and dark).

## Global Constraints

- Never estimate, extrapolate, or forecast. The view shows only what is in the Envelope.
- Every tool still returns `content[0].text` (the full answer) and `structuredContent`. Adding the panel changes neither, byte for byte.
- In views, set `ontoolinput`, `ontoolresult`, `onhostcontextchanged` and call `app.registerTool` BEFORE `app.connect()`.
- Views: host tokens only (no hex except the one accent token), no external origins, no dropdowns or popovers, auto-height inline. `ui.csp` stays `{}`.
- Views never use `innerHTML` for source-derived text. Build nodes and set `textContent`.
- Charts are SVG bars with `role="img"` and an `aria-label` that lists the values.
- Tap targets at least 44 x 44. Container queries, not viewport media queries. Responsive from 320 px.
- The view resource URI carries a version: `ui://bwdp/county-compare-v1.html`.
- A tool gets `_meta.ui.resourceUri` only once its view exists (DESIGN_NOTES). In this plan that is `compare_counties` only.
- `ui.domain` is the first 32 hex characters of `sha256(PUBLIC_SERVER_URL)` followed by `.claudemcpcontent.com`, set on the content item the resource read returns.
- Each view's HTML is under 150 KB gzip.
- `q: low` figures stay withheld: the view shows "not published for this place", never a number.
- SDK line stays 2.x. Do not add a 1.x `@modelcontextprotocol/sdk` package. If `ext-apps` 2.x requires one, STOP and report (Task 1).
- Network calls only in `src/live/**`. The view makes none.

## Review Focus

1. **A host that sends no theme or tokens** (the basic host, or an older client): the view must still be readable, using fallback values declared beside each token.
2. **An error Envelope** (unknown measure): the view shows the tool's message, not an empty chart or a crash.
3. **Zero ranked counties** (a measure where every county is withheld): the view says so and draws no bars.
4. **A margin wider than the bar scale, or a null margin:** the margin line is clipped to the track or omitted; nothing overflows at 320 px.
5. **Text from the data containing `<` or `&`:** rendered as text. A test feeds a place name with markup and asserts no element is created.

Each is pinned by a test in the task that owns the code (Tasks 3 and 4).

---

### Task 1: Prove the library fits (spike, then keep what holds)

**Files:** Modify `package.json`, `pnpm-lock.yaml`.

- [ ] **Step 1:** `pnpm add @modelcontextprotocol/ext-apps` and, as dev dependencies, `vite`, `vite-plugin-singlefile`, `@playwright/test`. Pin exact versions as the repo does.
- [ ] **Step 2:** Check what `ext-apps` 2.x depends on. If it pulls in a 1.x `@modelcontextprotocol/sdk`, or its `registerAppTool` / `registerAppResource` do not accept the `McpServer` from `@modelcontextprotocol/server` 2.6.0, STOP and report with the evidence. Do not work around it.
- [ ] **Step 3:** Write the notes file: installed versions; the exact import paths; the signatures of `registerAppResource`, `RESOURCE_MIME_TYPE`, `App`, `applyDocumentTheme`, `applyHostStyleVariables`, `applyHostFonts`, `requestDisplayMode`, `sendMessage`, `openLink`, read from the installed package's type files, not from memory.
- [ ] **Step 4:** `pnpm check` passes. Commit.

### Task 2: Build one view into one file, and serve it

**Files:** Create `vite.config.ts`, `src/views/county-compare/index.html`, `src/views/county-compare/main.ts` (a placeholder that renders "loading"), `src/server/views.ts`, `tests/server/views.test.ts`. Modify `package.json` (`build:views`, and `build` runs it), `tsconfig.json` / `tsconfig.build.json` / `eslint.config.js` (view code is browser code), `Dockerfile` (copy `dist/views`), `src/server/createServer.ts`, `src/server/http.ts` (pass the public URL in), `.github/workflows/ci.yml` (build views before tests if tests read them).

**Interfaces:**
- Produces: `VIEW_URIS = { "county-compare": "ui://bwdp/county-compare-v1.html" } as const`
- Produces: `uiDomain(publicServerUrl: string | null): string | undefined` (undefined when there is no public URL, for stdio and tests)
- Produces: `registerViews(server: McpServer, opts: { publicServerUrl: string | null; readView?: (name: string) => string }): void`
- `ToolDef` gains `view?: keyof typeof VIEW_URIS`; `createServer` adds `_meta: { ui: { resourceUri } }` to a tool that names one.

- [ ] **Step 1:** Failing tests: `uiDomain("https://bwdp.moodyco.dev/mcp")` equals the sha256-derived value (compute the expected value independently in the test); `resources/read` of the URI returns one content item with `mimeType` equal to `RESOURCE_MIME_TYPE`, the HTML text, and `_meta.ui` equal to `{ prefersBorder: true, csp: {}, domain }`; with no public URL there is no `domain` key; `tools/list` shows `_meta.ui.resourceUri` on `compare_counties` and on no other tool; a missing built file fails at start-up with a message naming `pnpm build:views`.
- [ ] **Step 2:** Implement. The HTML is read once at start-up.
- [ ] **Step 3:** A test that every tool's text and `structuredContent` are unchanged: reuse the existing golden runner.
- [ ] **Step 4:** `pnpm build:views && pnpm check`; `docker build -t bwdp-mcp:test .` builds and the container answers `/healthz`. Commit.

### Task 3: The shared view runtime

**Files:** Create `src/views/shared/app.ts`, `src/views/shared/tokens.css`, `src/views/shared/dom.ts`, `src/views/shared/Bar.ts`, `tests/views/shared.test.ts` (vitest with `happy-dom` or `jsdom`, whichever Task 1's notes show is lighter; one dev dependency). Modify `.claude/rules/views.md` (the chart file is `shared/Bar.ts`: no JSX is used).

**Interfaces:**
- `createView(name: string, handlers: { skeleton(root: HTMLElement): void; render(root: HTMLElement, env: Envelope, ctx: ViewCtx): void }): void` sets all handlers, then connects. `ViewCtx = { displayMode: "inline" | "fullscreen"; canFullscreen: boolean; requestFullscreen(): Promise<void>; say(text: string): Promise<void>; open(url: string): Promise<void> }`.
- `el(tag, props?, ...children: Array<Node | string>): HTMLElement` creates nodes; strings become text nodes.
- `bar(opts: { label: string; value: number; max: number; margin: number | null; mark?: { value: number; label: string }; display: string }): SVGElement`

- [ ] **Step 1:** Failing tests: `el("p", {}, "<b>x</b>")` has no child elements and its text is the literal string; `bar` has `role="img"` and an `aria-label` containing the label, the display value and the margin; a null margin draws no margin line; a margin past `max` is clipped; `tokens.css` contains no hex colour outside the `--bwdp-accent` declarations (read the file in the test).
- [ ] **Step 2:** Implement. `tokens.css` maps each host token to a local name with a fallback, for example `--bg: var(--color-background-primary, Canvas)`. Accent: `--bwdp-accent` with one light and one dark value.
- [ ] **Step 3:** Error and empty states: `render` receiving an Envelope with no rankings and a message shows the message.
- [ ] **Step 4:** `pnpm check`. Commit.

### Task 4: The county ranking view

**Files:** Modify `src/views/county-compare/main.ts`, `index.html`. Create `src/views/county-compare/view.ts` (pure: Envelope in, DOM out), `src/views/county-compare/style.css`, `tests/views/county-compare.test.ts`. Modify `src/server/tools/compare-counties.ts` (`view: "county-compare"`).

Inline layout, top to bottom, as in the approved mock: eyebrow (group and period); title (measure, "by county"); lead line from `headline`; legend; top 5 ranked rows (rank, county, caution tag when the site flags it, bar with margin line and a dashed statewide mark, figure and margin); a box stating how many of 72 are ranked and each reason for the rest; at most two buttons ("See all 72 counties", "What would it take?"); footer with the checked line when present, the source with an open-table link, and the unofficial line.

Full screen: the full table (rank, county, figure, margin, base, flag), a sort toggle, an "only reliable" toggle, a "min 1,000 Black residents" toggle, all as segmented buttons or toggles.

- [ ] **Step 1:** If the Envelope lacks a field the layout needs (the statewide figure, the left-out counts by reason, the checked line), change the Envelope first with its tool tests, per the stage outline. List each field found missing in the task report.
- [ ] **Step 2:** Failing tests against the real `compare_counties` Envelope for child poverty: five rows; Dane first at 21.9%; Brown carries the caution tag; the box reads 9 of 72 ranked with both reasons and their counts; a withheld county shows "Not published for this place" and no number anywhere in its row; the five Review Focus cases.
- [ ] **Step 3:** Implement `view.ts`, then wire it in `main.ts` through `createView`. "See all 72" calls `ctx.requestFullscreen()` and, in full screen, the view calls the server tool again with `limit: 72` if it holds fewer rows. "What would it take?" calls `ctx.say(...)` with a plain question naming the measure. The source link calls `ctx.open(url)`.
- [ ] **Step 4:** `pnpm build:views`; gzip size of `dist/views/county-compare.html` under 150 KB, asserted in a test. `pnpm check`. Commit.

### Task 5: See it in a real host frame

**Files:** Create `tests/e2e/county-compare.spec.ts`, `playwright.config.ts`. Modify `package.json` (`test:views`), `.gitignore` (screenshots that are not baselines).

- [ ] **Step 1:** Run the server locally and the ext-apps `examples/basic-host` (cloned outside the repo; the notes from Task 1 say how). With Playwright, call `compare_counties` for child poverty and capture light and dark at 360 px and 1280 px.
- [ ] **Step 2:** Assert in the same run: no console errors, no CSP violations, no horizontal overflow, no element with a tap target under 44 px, no request to any origin but the two local ones.
- [ ] **Step 3:** Dispatch the `view-reviewer` subagent on the four screenshots. Fix what it reports. Commit.

### Task 6: Live, and shown to Tarik

- [x] **Step 1:** Merge through a pull request. Confirm `/healthz` reports the commit and `pnpm smoke` passes.
- [x] **Step 2:** In claude.ai, ask "Which counties have the lowest Black child poverty, and can I trust those numbers?" Capture the panel, inline and full screen, light and dark. Confirm the text answer is still complete.
- [ ] **Step 3:** Tarik looks at it in his own claude.ai before the issue closes. Record what the real frame changed from the mock.
- [ ] **Step 4:** Decision entry (why one panel first, why no UI framework) and a learning-log entry. Close the Linear issues with evidence.

### What the real Claude frame changed (2026-12-31)

Seen in claude.ai after pull request 25 went live (commit `28b93ad`). The question asked was "Using the Black Wisconsin Data connector, rank Wisconsin counties by child poverty rate for Black residents", not the one in Step 2.

- **Worked as built:** the panel drew in the chat, light and dark; host fonts applied; a switch re-called the server and the table re-ranked; the theme change was followed live; the order chosen in the pane was kept when the panel returned to the chat; the written answer was complete beside it.
- **Full screen is a side pane.** About 575 px wide, not the window. The table fits; county names wrap to two lines.
- **"What would it take?" shows, behind Claude's consent prompt.** Claude asks "Black Wisconsin Data wants to send Claude a message" with Decline, Always allow, Allow once. Declined in the test: the panel stayed as it was and said nothing. Not yet seen: the message being allowed and answered.
- **Headline and rows can disagree.** Claude asked for the highest first. The headline still read "the lowest reliable county figure is Dane County at 21.9%" above the five highest.
- **The inline panel is tall.** 777 px in a 782 px window, so the Census check line and the source sat below the edge.
- **Still there:** in light mode the margin-of-error line reads as a double stripe inside a navy bar. A long county name pushes its "caution" tag to a second line.
- **Testing note:** the panel sits two frames deep, so browser automation had to click by screen position.


---

## Changes after independent review (2026-12-31)

An independent reviewer read this plan against the spec and the code. Each point was checked against the code and is binding on the task named. Where a point conflicts with the task text above, this section wins.

**Task 1 (library)**
- `ext-apps` 2.2.0 peers on `@modelcontextprotocol/server`, `core` and `client` `^2.0.0` and `zod` `^4.2.0` (registry, checked). Add `@modelcontextprotocol/core` and move `client` to dependencies only if the server build needs it at run time; otherwise leave it a dev dependency.
- No notes file. Record the installed versions and the signatures actually used in the pull request text.

**Task 2 (build and serve)**
- `.dockerignore` is an allowlist and the Dockerfile copies named files: add `vite.config.ts` to both. `dist` is already copied whole; no extra copy line.
- `tsconfig.build.json` includes all of `src`: exclude `src/views` from that build so `tsc` and Vite do not both write to `dist/views`. View code is type-checked by `tsc --noEmit` with DOM types, through its own tsconfig if needed.
- `createServer` is a factory called per connection (`http.ts:165`, `main.ts:24`). Read the view HTML once in `main.ts` at start-up and pass it in: `createServer(ds, { views, publicServerUrl })`. A missing file fails start-up there, naming `pnpm build:views`.
- Tests never read `dist`: they pass stub HTML. `pnpm dev` and `pnpm start` build the views first. In `ci.yml`, build views before `pnpm check` so the size test has a file.
- `view: "county-compare"` goes on `compare_counties` in THIS task, since this task's test needs it.
- Register a tool that names a view with `registerAppTool` (`.claude/rules/server.md`, spec 9.1), others with `server.registerTool` as now.
- Existing tests that pin "no `_meta.ui`" and "exactly three resources" (`tests/contract.test.ts`, `tests/server/prompts-resources.test.ts`) are updated deliberately in this task; list each changed assertion in the report.
- The golden runner calls `tool.run` and bypasses `createServer`, so it proves nothing here. The "unchanged" test compares, for every tool, the `tools/call` result through a real server (text and `structuredContent`) with `tool.run`. Text is frozen. `structuredContent` may gain fields only through Task 4 Step 1.
- URI rule: bump `-v1` to `-v2` on any change that removes or renames a field the view reads. The view tolerates fields it does not know and fields that are missing.

**Task 3 (runtime)**
- `ViewCtx` gains `callTool(args: Record<string, unknown>): Promise<Envelope>` (calls the view's own server tool) and capability flags: `canOpen`, `canSay`. Buttons whose capability is absent are not drawn.
- Read the host context once after `connect()` as well as on change. Pad the root with `safeAreaInsets`. Focus rings use `--color-ring-primary`.
- If no tool result arrives within 20 seconds, or the call is cancelled, the skeleton is replaced by a plain message. Tested.
- `el` takes an allowlist of props (`class`, `text`, `title`, `role`, `aria-*`, `type`, `disabled`, `data-*`) and an `on` map of listeners given as functions. No `innerHTML`, no string event handlers, no `href`. `open(url)` refuses anything that is not `https:`. Tested.
- ESLint, for `src/views/**`: ban `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`. Extend `tests/lint-fetch-ban.test.ts` the way it tests the existing ban.

**Task 4 (the view)**
- What the Envelope holds today: the statewide figure is the `values[]` entry whose `placeId` is `state` (absent for some measures); the left-out counts are in `tables[0].rows`; caution is `rankings[].reliability`. Confirm the checked line and per-row source in Step 1 and add fields only if missing.
- `base` is the measure's denominator, not the count of Black residents (Dodge is ranked with base 176). The view never filters or re-ranks rows it holds. "See all 72", sort, "only reliable" and the minimum-residents toggle each re-call the tool with the original `query` plus the changed argument, and draw what comes back. On failure or a rate limit the current rows stay and a line says so. Tested.
- Child poverty is the easy case. Tests also cover, from the real data: a measure that ranks no county; one with no statewide value (no dashed mark, no "statewide" in the lead); ranked rows with no margin; fewer than five rows returned; a measure whose rows have different sources (the source is shown per row, not once in the footer).
- Add the spec's second chat action, "Find help for this need", in full screen. Inline keeps at most two buttons.
- The full table is a real `<table>` with header cells. Contrast meets WCAG AA in both themes, asserted in Task 5.

**Task 5 (host frame)**
- Also assert AA contrast and visible focus on the buttons.

## Decisions for Tarik

1. **No UI framework in the views** (recommended). Plain TypeScript builds the panel. Smaller file, one less thing to keep current. Cost: the full-screen table's sort and toggles are written by hand. If the later panels get fiddly, a small framework can come in then.
2. **Title typeface.** The spec reserves the site's serif for two other panels, so this panel uses the host's own heading font. The mock's serif title will look plainer.
3. **App tools `set_place` and `set_measure`** (letting Claude change an open panel) wait for the next slice. They need a second panel to be worth it.

## Not in this plan

The other four views; the app tools; the embedded serif; any change to what a tool says in text.

## Linear issues to create on approval

| Title | Plan task | Acceptance check |
|---|---|---|
| S3a.1 Prove ext-apps 2.x fits the 2.x server | 1 | Notes file with installed versions and signatures; no 1.x SDK in the lockfile |
| S3a.2 Build a view to one file and serve it | 2 | `resources/read` returns the HTML with `csp: {}`; only `compare_counties` carries a resource URI |
| S3a.3 Shared view runtime | 3 | Markup in data renders as text; bar has a text alternative |
| S3a.4 County ranking view | 4 | Real child-poverty Envelope renders five rows and the left-out box; under 150 KB gzip |
| S3a.5 Screenshots in a host frame | 5 | Four screenshots, no console or CSP errors, view-reviewer PASS |
| S3a.6 Live in claude.ai, seen by Tarik | 6 | Panel captured in claude.ai; text answer unchanged |
