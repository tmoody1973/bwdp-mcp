# 006: Match each figure to the source that lists its Census table

Date: 2026-12-31

**Decision.** Each Census source carries a written list of the tables it supplies, and
a figure that names a table is matched through that list.

**Why this came up.** Every published figure must point at one of the 47 tracked
sources. The plan's rule sent any "Census Bureau, table ..." figure to the general
Census survey rows without checking which row held that table. Many figures landed on
the wrong source. The citation shown beside each figure stayed correct, because it
comes from the figure's own row. The pointer behind it drives freshness dates and
later our own fetching, so a wrong one would mislead both.

**Options.**
1. Keep the plan's general rule. Cost: wrong pointers that no test notices.
2. A written table list per source. Cost: someone must add new table codes by hand.
3. Fix pointers one figure at a time. Cost: 501 figures, redone at every site update.

**What we chose and why.** Option 2. Claude made the call. The rules now run in this
order: matching web link (an exact source name wins a tie), exact name, table list,
two other wordings written into the code (home-loan data, and HIV and STI reports),
then a name that starts the same way. A table that no source lists stops the copy.
Three tables (B19301B income per person, B20017B median earnings, B22005B FoodShare,
which is food assistance) are missing from the spec's table. The site's own wording
for the source names them, so they are listed there.

**What we gave up.** A copy that always runs. A new Census table on the site now stops
the update until a person adds it.

**How we'll know if this was right.** The next site update either copies cleanly or
stops and names the unknown table. Nobody finds a figure pointing at the wrong source.

**What actually happened.**
