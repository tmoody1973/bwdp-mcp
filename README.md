# bwdp-mcp handoff package

Everything needed to build and run the Black Wisconsin Data MCP server in Claude Code: the product and technical documents, the Claude Code context system, deployment configs for the Hetzner VPS, and a kickoff prompt built for the Superpowers skills.

## Start here

1. **You, once:** provision the Hetzner server by following `infra/hetzner/SERVER_SETUP.md` (about 30 minutes). Do it while Claude builds P0–P3; the server is only needed at P4.
2. **You, in Claude Code:** open a fresh session in this folder and paste `KICKOFF.md` (the boxed part). Claude imports the package into a repo and runs the design check, plans, and build with Superpowers.
3. **Approve at each gate:** design, plans, P0, P1, P2, P3, launch. The kickoff prompt lists the exact messages for each gate.

## What is inside

| Path | What it is |
|---|---|
| `KICKOFF.md` | The prompt to paste into Claude Code, plus the follow-up messages for each gate |
| `docs/PRD.md` | Product requirements: personas, tool rationale, 7 case studies, responsible-data rules |
| `docs/TECH_SPEC.md` | Technical contract: architecture, data model, all 47 sources and their access modes, 14 tool specs, 5 MCP App views, security, testing, Hetzner deploy, Claude Code build method |
| `docs/sources_catalog.md` | All 47 tracked sources and all 278 library entries, generated from the site |
| `docs/architecture.png` | Architecture diagram (source in `architecture.mmd`) |
| `docs/research-notes.md` | Research notes and links used to write the specs |
| `context/CLAUDE.md` | Project memory for Claude Code (short, commands and hard rules) |
| `context/AGENTS.md` | Tool-neutral agent roles; imported by `CLAUDE.md` |
| `context/.claude/rules/` | Path-scoped rules for server, views, data, and tests |
| `context/.claude/agents/` | `source-verifier`, `view-reviewer`, `spec-reviewer` subagents |
| `context/.claude/settings.json` | Stop hook: `pnpm check` must pass before Claude can finish |
| `infra/Dockerfile` | Multi-stage production image (node:22-slim, non-root, healthcheck) |
| `infra/docker-compose.yml` | `mcp` + `caddy` services for the VPS (`/opt/bwdp-mcp`) |
| `infra/Caddyfile` | Automatic HTTPS, streaming-safe reverse proxy to port 3001 |
| `infra/deploy.sh` | Pull, restart, wait for `/healthz` |
| `infra/.env.example` | Server environment (`BWDP_DOMAIN`, `IMAGE_TAG`, optional API keys) |
| `infra/hetzner/SERVER_SETUP.md` | Full VPS runbook: server, firewall, DNS, hardening, Docker, first deploy, secrets, operations, troubleshooting |
| `.github/workflows/deploy.yml` | Test, build to GHCR, SSH deploy, verify public health |
| `.github/workflows/ingest-live.yml` | Nightly data refresh, PR for review, Linear issue on failure |

## Where each file goes in the repo

Claude does this in kickoff Step 1; the table is here so you can check it.

| Package file | Repo location |
|---|---|
| `docs/*` | `docs/` |
| `context/CLAUDE.md`, `context/AGENTS.md` | repo root |
| `context/.claude/**` | `.claude/**` |
| `infra/Dockerfile` | `Dockerfile` |
| `infra/docker-compose.yml`, `infra/Caddyfile` | `deploy/` (the same files live at `/opt/bwdp-mcp` on the server) |
| `infra/deploy.sh` | `deploy/deploy.sh` |
| `infra/hetzner/SERVER_SETUP.md` | `infra/hetzner/SERVER_SETUP.md` |
| `.github/workflows/*` | `.github/workflows/` |

## Prerequisites

| Tool | Purpose |
|---|---|
| Claude Code (recent version) | Build environment |
| Superpowers plugin (`/plugin install superpowers@claude-plugins-official`) | Brainstorm, plan, TDD, review workflow |
| MCP Apps skills (`/plugin marketplace add modelcontextprotocol/ext-apps`, then `/plugin install mcp-apps@mcp-apps`) | Guides Claude through MCP App views |
| Linear MCP (`claude mcp add --transport http linear-server https://mcp.linear.app/mcp`) | Issues per task; a `bwdp-mcp` project |
| GitHub account and organization | Repo, GHCR container registry, Actions secrets |
| Hetzner Cloud account | The VPS (CX23 or larger, backups on) and a domain A record |
| Node 22 and pnpm | Local dev and `pnpm check` |

## How hosting works

```
GitHub push to main
  -> Actions: pnpm check + pnpm audit:sources
  -> build image, push ghcr.io/<org>/bwdp-mcp:<sha>
  -> SSH to Hetzner as `deploy`
  -> /opt/bwdp-mcp/deploy.sh: docker compose pull && up -d, wait for /healthz
  -> public check: https://<domain>/healthz

VPS (Ubuntu 24.04, CX23)
  Caddy :80/:443  --TLS, streaming-->  mcp :3001 (Node, non-root, internal)
  Hetzner Cloud Firewall: 22 (restricted), 80, 443
```

MCP hosts connect to `https://<domain>/mcp`: Claude Desktop and claude.ai as a custom connector, Claude Code with `claude mcp add --transport http bwdp https://<domain>/mcp`, ChatGPT and VS Code with the same URL.

## Notes

The repo placeholders `FIELDS_ORG` (in `infra/docker-compose.yml`) and the domain `data-mcp.fieldsinstitute.org` are examples. Claude asks for the real values in kickoff Step 2 and updates the files.

The server is read-only and stores no user data. Add authentication (OAuth) before adding any write tool.
