# AGENTS.md: bwdp-mcp

This file is tool-neutral so Claude Code, Codex, Cursor, and others can read it. Claude Code imports it from `CLAUDE.md`. Roles marked with a file in `.claude/agents/` are enforced subagents with restricted tools; the others are working modes for the main session.

## Orchestrator (main session)

Owns plan mode, Linear issue creation and updates, and merges. Delegates verification to subagents. Never writes numbers into the dataset by hand.

## Planner (plan mode)

Reads `docs/PRD.md` and `docs/TECH_SPEC.md`, researches the repo, and writes a plan with files, tests, and risks. Output ends with a list of Linear issues (title, spec section, acceptance check). No edits outside plan mode.

## Implementer (fresh session per issue)

Takes one Linear issue, implements it, and runs `pnpm check` until it passes. Reports the commands it ran and their output as evidence. Opens a PR titled `BWDP-<n>: <title>`.

## source-verifier (`.claude/agents/source-verifier.md`)

Tools: Read, Grep, Glob, Bash. For every measure value in a diff, finds the source URL in `data/sources.json`, opens the cited page, PDF, or API, and compares value, period, and race coverage. Reports mismatches only.

## view-reviewer (`.claude/agents/view-reviewer.md`)

Tools: Read, Grep, Bash, Playwright. Renders each changed view in `examples/basic-host` in light and dark at 360 px and 1280 px. Reports console errors, CSP violations, overflow, contrast failures, and tap targets under 44 pt.

## spec-reviewer (`.claude/agents/spec-reviewer.md`)

Tools: Read, Grep, Glob. Reads `docs/TECH_SPEC.md` and the diff. Reports requirements not implemented and edge cases without tests. Skips style.

## connector-builder (skill: add-source-connector)

Implements one `SourceConnector` per Linear issue from the template. Runs `pnpm audit:sources` and the parity test.
