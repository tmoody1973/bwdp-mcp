# bwdp-mcp

This is an MCP server: a small program that lets AI assistants call tools. Its tools answer questions about the data on the [Black Wisconsin Data Project site](https://data.fieldsinstitute.org/).

Unofficial experiment by Tarik Moody. Data from the Black Wisconsin Data Project. Not operated by the Fields Institute.

- Every number comes from a copy of the site's data. Figures in answers come with their source and the date they were copied, and the period they cover where the site gives one.
- Nothing is estimated or forecast.
- A hosted copy runs at `https://bwdp.moodyco.dev/mcp`. It needs no account and is limited to 60 requests a minute per visitor. You can also run it on your own computer.

One gap to know about: the list of places from `list_catalog` shows each place's Black resident count with its period but no source. The site also publishes a second, larger statewide count, and its data does not state here how the two differ.

## Who it is for, and what to ask

You do not need to know the tool names. Connect the server to an AI assistant ([claude.ai](#add-it-to-claudeai) or [Claude Code](#add-it-to-claude-code)), then ask in plain words. The assistant picks the tool.

Each example below was run against the hosted copy on December 31, 2026. The figures come from the copy of the site made that day and will change when the site does.

### Journalist: a number you can defend

> How has Black homeownership in Wisconsin changed, and how does Milwaukee County compare?

You get 25.5% (2015-2019) to 27.3% (2020-2024), a rise of 1.8 points, and a plain statement of whether that is larger than the survey's margin of error (it is). Every figure comes with its margin, the period it covers and a link to the Census table.

- Ask "can I trust that?" about any figure. The answer tells you when the site marks one "use with caution".
- Quote the period with the number. These are five-year averages, not single years.

### Business owner: who lends, who advises

> Where can a Black business owner in Milwaukee get a loan?

You get the programs the site lists: what each does, who can use it, what it costs, a link, and the date the site last checked it. For loans that is WWBIC, followed by two directories the site files under other headings that point to more lenders.

- The list is not sorted by county. Read each description for the area it serves.
- Confirm details with the program before you apply. The server says so on every answer.

### Parent: how are the schools doing

> How are Black third graders doing in Milwaukee County?

You get the education page for the county: 17.8% of Black third graders read at grade level in 2025-26, next to 67.4% of White third graders, along with college and diploma figures, each with its source.

- Try "Where can I get help with child care?" or any everyday need. The answer lists programs from the site's directory.

### Grant writer: the size of a gap

> What would it take to close the bachelor's degree gap between Black and White adults in Wisconsin?

You get one headline: 38,621 more Black adults with a bachelor's degree would bring the Black rate (16.7%) level with the White rate (34.9%).

- This is a count of people at today's rates. It shows scale. It is not a forecast and not a target date, and the answer says so.
- Ask for other comparisons: the best county, Black adults nationwide, or everyone in Wisconsin.

### County or agency analyst: ranking places fairly

> Rank counties on Black child poverty and flag anything unreliable.

You get the counties in order with rate, margin, the number of children behind each rate, and a reliability flag. Dane County is lowest at 21.9%; the state is 34.5%.

- Only 9 of 72 counties are ranked on this measure. 62 have no published figure, and counties with fewer than 1,000 Black residents are left out of the ranking, with the reason shown.
- When margins overlap, the order between two counties means little. Ask "which of these differences are real?"

### Researcher: what sources exist

> Which sources here have data on asthma among Black residents in Wisconsin?

You get the matching sources (4 for asthma) from the 47 the site tracks and the 278 reports, dashboards and datasets it links to: publisher, what each one gives, how new its data is, and a link.

- Ask "how fresh is the data?" to see, source by source, how new each one is and when it was copied.
- Ask about clinical trials by condition or city. The list is a copy, so a study may have closed since.

### Developer: build on the data

In Claude Code:

> Using bwdp, get the Black poverty rate and margin of error for all 72 Wisconsin counties, as JSON.

Every answer comes twice: as text a person can read, and as structured data (JSON) with the same figures, each carrying its source, period and the date it was copied. Counties with no published figure say so and carry no number.

- The server offers five ready-made prompts, which Claude Code shows as slash commands: `brief`, `explain`, `compare`, `next-steps` and `sources-for`.
- It also offers read-only `bwdp://` resources for the catalog, the data's freshness, and each topic, place, measure and source.
- `pnpm smoke https://bwdp.moodyco.dev` checks the hosted copy from your own machine.

### What it will not do

- **Predict.** Ask "What will poverty be in 2030?" and it declines, then gives the measured figures.
- **Fill a gap.** Where the site publishes no figure for a place, the answer says "not published for this place".
- **Speak for the publishers.** Figures are copied from the Black Wisconsin Data Project site, not fetched from the Census Bureau or other publishers. Each answer links the original table so you can check. For the nine core Census measures, a separate monthly job fetches the Census Bureau's own tables and compares them; an answer says "Checked against the Census Bureau's own data" only for figures that job has compared, with the date.

One thing to watch: an assistant may add its own arithmetic, commentary or web search around the server's figures. If it matters, ask it to answer "using only the bwdp tools" and to say which parts did not come from them.

Not built yet: charts and panels inside the assistant, and the server checking the publishers' own data itself.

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
| `get_newest_figures` | Newest one-year figures | The home page's one-year Census figures for Wisconsin and the Milwaukee area, and its population estimate. |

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
- `pnpm smoke https://bwdp.moodyco.dev` connects a real client and checks the health, the 14 tools and one real answer.
- Every night a job downloads the site again. If its data changed, it opens a pull request for the owner to approve. Nothing changes on the server until that is merged.
- Once a month a job fetches the Census Bureau's tables for the nine core measures, rebuilds each figure and sets it beside the site's. If the results changed, it opens one pull request whose text is the report. Merging it changes no figure: the site's figure is always the one served, and a difference is named beside it.

**To roll back:** in Coolify, open the `bwdp-mcp` app, then Rollback, then press "Roll Back To This Image" on the build you want. Tried on 2026-12-31: the earlier version was answering about 25 seconds after the click. For up to a minute or so both versions answer while Coolify swaps them. To return to the latest, run the `deploy` workflow by hand on GitHub (about 40 seconds).

## Where the data comes from

The figures, sources, programs, research library and study list are copied from the Black Wisconsin Data Project site into `data/`. Three sources may be cited but not copied: Pew Research Center, the Williams Institute and the 2020 U.S. Religion Census. For those, the server gives the link and no figure.

To take a new copy (`--fetch` uses the network and rewrites files under `data/` and `tests/fixtures/site-D.json`):

```sh
pnpm extract --fetch   # downloads the site's page and rewrites the copy
pnpm check
pnpm audit:sources     # checks that every figure still has its source
```

To run the Census comparison yourself (needs a free Census API key in `CENSUS_API_KEY`; writes `data/checks.json` and a report under `data/candidate/`):

```sh
pnpm check:sources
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

## License

The code in this repository is under the MIT License: see `LICENSE`. You may use, copy, change and share it, as long as the copyright notice stays with it.

The license covers the code, not the data. The figures in `data/` come from the Black Wisconsin Data Project and the sources it cites, and stay under their own terms. Three sources are cite-only here (Pew, the Williams Institute and the 2020 U.S. Religion Census): the server links to them and does not republish their figures.
