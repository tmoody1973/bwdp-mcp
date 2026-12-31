# Kickoff prompt for Claude Code

> **Read `docs/DESIGN_NOTES.md` first.** Where it disagrees with this file, the notes win.
> Stages S0 to S5 replace phases P0 to P4, and the toolkit is the 2.x line.
> Hosting is Coolify at `bwdp.moodyco.dev`; the Caddy and SSH-deploy steps below are not used.

Paste everything inside the box below as your first message in Claude Code, from the folder that holds this handoff package. Run it in a fresh session with **plan mode off**; the Superpowers skills take over planning. The design and spec already exist, so the prompt asks Claude to validate them and plan against them, not to start over.

---

```text
You are the lead engineer building `bwdp-mcp`: an MCP server (TypeScript) that serves the Black Wisconsin Data Project to AI hosts with MCP Apps (SEP-1865) interactive views, covering all 47 tracked data sources and the 278-entry source library, deployed to our Hetzner VPS. I am Tarik Moody, owner.

FIRST, CHECK YOUR SKILLS. This project uses the Superpowers skills (brainstorming, writing-plans, using-git-worktrees, subagent-driven-development, test-driven-development, requesting-code-review, verification-before-completion). If they are not available, stop and tell me to run these first:

    /plugin install superpowers@claude-plugins-official
    /plugin marketplace add modelcontextprotocol/ext-apps
    /plugin install mcp-apps@mcp-apps
    claude mcp add --transport http linear-server https://mcp.linear.app/mcp   (then /mcp to authenticate)

Then read, in this order: KICKOFF.md (this file), README.md, docs/PRD.md, docs/TECH_SPEC.md, infra/hetzner/SERVER_SETUP.md. docs/sources_catalog.md is the list of every data source. Do not skim TECH_SPEC.md; it is the contract.

STEP 1: Import the package into a new repo.
- Create the repo folder `bwdp-mcp/`, `git init`, and copy in:
  - docs/ from this package
  - context/CLAUDE.md and context/AGENTS.md to the repo root; context/.claude/ (rules, agents, settings.json) to .claude/
  - infra/Dockerfile to the repo root; infra/docker-compose.yml and infra/Caddyfile to deploy/; infra/deploy.sh to deploy/deploy.sh
  - .github/workflows/deploy.yml and .github/workflows/ingest-live.yml to .github/workflows/
  - infra/hetzner/SERVER_SETUP.md to infra/hetzner/
- Create .mcp.json (project scope) from TECH_SPEC.md section 15.1.
- Add a .gitignore for node_modules, dist, .env, data/raw.
- Commit: "chore: import PRD, tech spec, context, and Hetzner infra".
- Report what you copied and anything in the docs that conflicts with itself.

STEP 2: Validate the design with me (Superpowers brainstorming skill).
Use the brainstorming skill. The PRD and tech spec are drafts I wrote; treat them as the starting design, not gospel. Ask me only about things that would change the build, for example: the production domain name, the GitHub org name for the container registry, whether the free-key source APIs are in scope for P2 or P3, and who approves new ACS releases. When we agree on changes, update docs/PRD.md and docs/TECH_SPEC.md directly (keep them as the source of truth) and write a short design note in docs/DESIGN_NOTES.md listing what changed and why. Then stop and wait for my approval.

STEP 3: Write the implementation plans (Superpowers writing-plans skill).
After I approve, use the writing-plans skill to write one plan per phase from PRD.md section 12: plans/P0-data-parity.md, plans/P1-core-server.md, plans/P2-source-coverage.md, plans/P3-views.md, plans/P4-launch.md. Each plan must follow the spec exactly (tool list, envelope shape, view contracts, connector interface), use bite-sized tasks with exact file paths, and give every task a verification command that can pass or fail. Write P0 and P1 in full now. For each task, create a Linear issue in the `bwdp-mcp` project under the matching milestone, with the task description and the spec section reference, and record the issue ID next to the task. Stop and wait for me to approve P0 and P1 before building.

STEP 4: Build P0, then P1 (Superpowers using-git-worktrees, then subagent-driven-development or executing-plans, with test-driven-development).
For each phase: create a git worktree on a new branch, confirm a clean test baseline, then implement task by task in issue order. True red/green TDD: write the failing test, run it, see it fail, write the minimum code, see it pass, commit referencing the issue (e.g. "feat(server): get_measure tool (BWDP-14)"). The Stop hook runs `pnpm check`; it must pass before you call anything done. Use requesting-code-review at the end of each phase and the spec-reviewer and source-verifier subagents in .claude/agents/. Then use finishing-a-development-branch and show me merge, PR, or keep options.

Non-negotiables (CLAUDE.md has the full list):
- Never estimate, extrapolate, or forecast. Numbers come only from data/bwdp.json or live connectors.
- Every tool returns content[0].text with the full answer AND structuredContent in the Envelope shape from TECH_SPEC.md 7.3, with source, period, and last-ingested date on every value.
- Claude Code does not render MCP Apps. Text output must stand alone.
- Pin one MCP SDK line (@modelcontextprotocol/sdk 1.x with @modelcontextprotocol/ext-apps 1.7.x, or 2.x with 2.x) and write it in CLAUDE.md.
- In views, register handlers and app tools before app.connect(). Host tokens only, no external origins, ui.csp stays {}.
- Network calls only in src/live/**. Live endpoints only in src/live/registry.ts.
- Never edit data/bwdp.json by hand.

After P1, run the Claude Code text check from PRD case study 7 ("get poverty rate and margin of error for all 72 counties"), then stop and show me the evidence (commands and output).

STEP 5: P2 and P3 on my go.
I will say "Start P2" and later "Start P3". Same process: plan, Linear issues, worktree, TDD, review, stop for approval. Use the add-source-connector skill pattern from TECH_SPEC.md 6.2 for each connector; live connectors get recorded fixtures so CI never calls the network. For views, use the MCP Apps create-mcp-app skill and test with the ext-apps examples/basic-host plus Playwright screenshots in light and dark at 360 px and 1280 px.

STEP 6: P4 launch on the Hetzner VPS.
Plan it against infra/hetzner/SERVER_SETUP.md. You prepare the code (Dockerfile, compose, Caddyfile, deploy.yml, healthz, PUBLIC_SERVER_URL and the ui.domain sha256 computation that fails the build when unset). Do NOT provision, SSH into, or deploy to any server. When the plan and all tests are ready, give me the exact list of secrets to add to GitHub and the exact commands I should run, and wait. Only after I confirm the server exists and DNS points at it do you push to main.

Throughout: when you need my input, ask one focused question at a time. When a task is done, show the command you ran and its output, not a summary. If a skill and this prompt disagree about process, follow the skill; if they disagree about product requirements, follow docs/PRD.md and docs/TECH_SPEC.md.

Start with Step 1.
```

---

## Follow-up messages you will need

| When | Type this |
|---|---|
| Claude finished Step 1 | "Step 2. Here are my answers: domain is ___, GitHub org is ___, ___." |
| After design approval | "Approved. Step 3." |
| After plan approval | "Approved. Step 4, build P0." |
| After P1 evidence | "Approved. Start P2." |
| After P3 | "Approved. Start P4. Prepare the launch plan." |
| Server and DNS are ready | "Server is live at <ip>, DNS for <domain> points to it. Push to main." |
| Something went wrong | "Use systematic-debugging. The failure: ___" |
| Superpowers misbehaved | "figure out what went wrong with superpowers in this session" |

## What Superpowers does at each step

| Step | Superpowers skill | Effect |
|---|---|---|
| 2 | `brainstorming` | Draws the open questions out of you and writes a design doc, instead of jumping to code |
| 3 | `writing-plans` | Turns the spec into a task list with file paths and a verification step for each task |
| 4+ | `using-git-worktrees` | Isolated branch and clean test baseline before building |
| 4+ | `subagent-driven-development` (thorough) or `executing-plans` (cheaper) | One fresh subagent per task with a spec-compliance and quality review after each, or inline execution with one final review |
| 4+ | `test-driven-development` | Red, green, refactor; tests come before code |
| End of phase | `requesting-code-review`, `finishing-a-development-branch` | Severity-ranked review against the plan, then merge, PR, or keep |
| Done | `verification-before-completion` | Evidence before anyone says "done" |
