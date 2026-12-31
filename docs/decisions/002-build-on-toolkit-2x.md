# 002: Build on the current generation of the MCP toolkit (2.x)

Date: 2026-12-31

**Decision.** Use the 2.x generation of the MCP software kit (the code library that
lets a program speak the protocol AI assistants use to call outside tools), not the
1.x generation the spec named.

**Why this came up.** The spec pinned 1.x. Checking the package registry and current
docs showed the kit had since been split into new packages at 2.x, and the add-on
for in-chat panels (`ext-apps`) had stopped releasing 1.x versions after 1.7.5. The
two generations cannot be mixed in one project. Picking the old one means migrating
later with real code to move.

**Options.**
1. 1.x, as written. Cost: no further releases of the panel add-on; today's docs and
   examples show 2.x code; a migration is owed later.
2. 2.x. Cost: several spec sections need rewriting to the new package names, and
   fewer worked examples exist because it is newer.

**What we chose and why.** Option 2. Claude recommended it; Tarik accepted. Nothing
had been built, so switching cost nothing on the day.

**What we gave up.** The comfort of the larger body of 1.x examples, and a spec that
could be followed word for word.

**How we'll know if this was right.** The server and both panels build and run on
2.x without a workaround copied from 1.x material, and the next toolkit release
installs without code changes.

**What actually happened.**

