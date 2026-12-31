# 004: The website stays the home of the data; the server follows it

Date: 2026-12-31

**Decision.** Treat the Black Wisconsin Data Project website as the one place where
figures are decided. This server keeps a saved copy, checks the live site every
night, and proposes an update for Tarik to approve when something changes.

**Why this came up.** Tarik asked what system would make ongoing vetting easy. The
guidance we found is consistent: keep one home for the data and make every other
place a machine-made copy (Our World in Data runs one catalog that feeds both its
site and its public data service). Someone other than Tarik maintains the website,
so this project cannot be that home without changing how the site is built.

**Options.**
1. Website is home; server follows. Cost: the server can never be more correct or
   more current than the site.
2. This repository becomes home; the site follows. Cost: requires the site's
   maintainer to rebuild their process around it, which nobody has agreed to.
3. Both are edited. Cost: they drift apart, and nobody knows which is right.

**What we chose and why.** Option 1. Claude proposed it; Tarik supplied the deciding
fact (he does not maintain the site).

**What we gave up.** A place to add figures the site does not have, and any check of
the site's numbers against their original sources. Both are written down as next
steps if Fields adopts the project.

**How we'll know if this was right.** When the site next changes, a proposed update
appears within a day showing exactly which figures moved, and approving it is the
only manual step.

**What actually happened.**

