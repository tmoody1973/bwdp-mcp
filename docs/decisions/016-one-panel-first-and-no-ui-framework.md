# 016: One panel first, and no UI framework

Date: 2026-12-31

**Decision.** Build one visual panel, the county ranking, all the way to a real person
looking at it inside Claude before starting the other four. Build it in plain
TypeScript and CSS, with no UI framework (a library such as React that manages what is
on screen for you).

**Why this came up.** The spec lists five panels. A panel is a small web page the
server hands to an app like Claude, which shows it inside the conversation in a frame
(a sealed box the page cannot reach out of). None of that path had ever run for this
server: building the page into one file, serving it, Claude fetching it, the page
asking the server for data from inside the box. If that path had a flaw, five panels
would all carry it.

**Options.**

1. **Build all five, then look.** Fastest on paper. Any mistake in the shared plumbing
   is found five times over, at the end, when it is most expensive to fix.
2. **One panel end to end, then the rest.** Slower to the first picture of five. Every
   later panel starts from plumbing that has already been seen working in the real app.
3. **One panel, on a UI framework.** The framework brings ready-made patterns and a
   larger file. The panel is a list, a table and four switches; the framework would be
   most of what the reader downloads.

**What we chose and why.** Option 2, without a framework. Tarik approved one panel
first and left the framework question to Claude; Claude chose none. The county ranking
was picked because it is the hardest data case: most counties have no figure, some
figures carry a caution flag, and the ranking rule (at least 1,000 Black residents)
has to be explained, not just applied. The panel never sorts or filters by itself:
every switch asks the server again and draws what comes back, so the panel cannot
disagree with the written answer. The finished file is about 62 kB compressed.

**What we gave up.** Speed on the next four panels is not yet proven, and hand-written
screen code has no framework catching mistakes: the shared pieces (`src/views/shared`)
are now ours to maintain. The test host that stands in for Claude also turned out to
differ from Claude in ways only the real app showed (see the plan's section "What the
real Claude frame changed").

**How we'll know if this was right.** The second panel reuses the shared pieces without
changing them, and takes clearly less work than the first. No panel ever shows a figure
or an order that differs from the written answer beside it. If the second panel needs
the shared pieces rewritten, or the hand-written code starts repeating what a framework
gives for free, revisit the framework choice then.

**What actually happened.**
