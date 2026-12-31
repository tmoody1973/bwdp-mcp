# bwdp-mcp

This is an MCP server: a small program that lets AI assistants call tools. Its tools answer questions about the data on the [Black Wisconsin Data Project site](https://data.fieldsinstitute.org/).

Unofficial experiment by Tarik Moody. Data from the Black Wisconsin Data Project. Not operated by the Fields Institute.

- Every number comes from a copy of the site's data. Figures in answers come with their source and the date they were copied, and the period they cover where the site gives one.
- Nothing is estimated or forecast.
- A hosted copy runs at `https://bwdp.moodyco.dev/mcp`. It needs no account and is limited to 60 requests a minute per visitor. You can also run it on your own computer.

One gap to know about: the list of places from `list_catalog` shows each place's Black resident count with its period but no source. The site also publishes a second, larger statewide count, and its data does not state here how the two differ.

## Tools

| Tool | Title | What it does |
|---|---|---|
| `list_catalog` | List topics, measures and places | Shows the topic, measure and place ids the other tools accept. |
| `get_measure` | Get a measure | Figures for one or more measures and places. |
| `explain_change` | Explain a change over time | Says whether a change between two periods is larger than the margin of error. |
| `compare_counties` | Compare counties | Ranks counties on one measure. |
| `calculate_gap` | What would it take | The gap between the Black figure and a comparison figure. |
| `find_help` | Find help | Programs the site lists for everyday needs. |
| `find_business_support` | Find business support | Loans, contracts, advice and networks for businesses. |
| `search_sources` | Search data sources | Searches the site's data sources. |
| `get_source` | Get one source | Details and links for one source. |
| `get_data_status` | Data freshness | How new each tracked source is and when it was copied. |
| `search_library` | Search the research library | Searches the reports, dashboards and datasets the site links to. |
| `search_clinical_trials` | Search clinical trials in Wisconsin | Studies from the site's copied list. A study may have closed or changed since. |
| `get_topic_brief` | Topic brief | One of the site's topic pages as a sourced summary. |

The server also offers prompts and read-only `bwdp://` resources.

## Run it

You need Node 22 or newer and pnpm.

```sh
pnpm install
pnpm check                # type check, lint and tests
pnpm -s start -- --stdio  # for an assistant on the same computer
pnpm dev                  # HTTP for development, on port 3001 at /mcp
```

`pnpm dev` listens on every network interface with no login, so anyone on your network can reach it; run it only on a network you trust.

Keep the `-s` in the stdio command. Without it, pnpm prints a banner that breaks the connection.

## Add it to Claude Code

The hosted copy:

```sh
claude mcp add --transport http bwdp https://bwdp.moodyco.dev/mcp
```

Or your own copy. Replace `<path>` with the folder that holds this project.

```sh
claude mcp add bwdp -- pnpm -s --dir <path> start -- --stdio
```

## Add it to claude.ai

In claude.ai, open Settings, then Connectors, then add a custom connector with the address `https://bwdp.moodyco.dev/mcp`. Leave the sign-in fields empty: the server has no login.

## How the hosted copy is run

- A change reaches the server only through a pull request. GitHub runs `pnpm check`, the source audit and the build on it, and `main` will not accept it while that check is red.
- When the check passes on `main`, GitHub asks Coolify (the tool that runs apps on the host) to build and release it, then asks the live server which version it is running and fails loudly if it is not the tested one.
- `https://bwdp.moodyco.dev/healthz` shows the running version as `commit`.
- `pnpm smoke https://bwdp.moodyco.dev` connects a real client and checks the health, the 13 tools and one real answer.
- Every night a job downloads the site again. If its data changed, it opens a pull request for the owner to approve. Nothing changes on the server until that is merged.

**To roll back:** in Coolify, open the `bwdp-mcp` app, then Rollback, then press "Roll Back To This Image" on the build you want. Tried on 2026-12-31: the earlier version was answering about 25 seconds after the click. For up to a minute or so both versions answer while Coolify swaps them. To return to the latest, run the `deploy` workflow by hand on GitHub (about 40 seconds).

## Where the data comes from

The figures, sources, programs, research library and study list are copied from the Black Wisconsin Data Project site into `data/`. Three sources may be cited but not copied: Pew Research Center, the Williams Institute and the 2020 U.S. Religion Census. For those, the server gives the link and no figure.

To take a new copy (`--fetch` uses the network and rewrites files under `data/` and `tests/fixtures/site-D.json`):

```sh
pnpm extract --fetch   # downloads the site's page and rewrites the copy
pnpm check
pnpm audit:sources     # checks that every figure still has its source
```

Do not edit `data/bwdp.json` by hand. A new copy can change figures, so some tests may then need review.

## How numbers are handled

Figures are copied, not recalculated. The server works out new statistics only in three documented calculations:

1. **Change over time** (`explain_change`): the difference between two periods, tested against the margins of error.
2. **County comparison** (`compare_counties`): the order of the counties. Counties with very few Black residents are not ranked by default.
3. **Gap** (`calculate_gap`): the difference from a comparison figure and, only where the data supports it, a count of people or households. It shows scale. It is not a forecast.

When the site marks a figure "use with caution", the answer says so. When a figure is not published for a place, the answer says that and shows no number.

## More

- Product rules: `docs/PRD.md`
- Technical contract: `docs/TECH_SPEC.md`
- Where the build differs from those two: `docs/DESIGN_NOTES.md`
- Why things were decided: `docs/decisions/`
