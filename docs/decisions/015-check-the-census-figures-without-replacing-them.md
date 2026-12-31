# 015: Check the Census figures without replacing them

Date: 2026-12-31

**Decision.** The server fetches the Census Bureau's own tables once a month, rebuilds
the nine core measures for Black residents, and sets each result beside the site's
figure. It reports what it finds. It never replaces a figure.

**Why this came up.** Every answer said its figures were "copied from the site". That
is true, and it leaves a fair question open: are the site's figures what the Census
Bureau actually published? If this server repeated a wrong figure with a source link
beside it, the link would lend the mistake a credibility it had not earned.

**Options.**

1. **Leave it.** Answers keep saying "copied from the site", and anyone who doubts a
   figure follows the link. No work, and no evidence either way.
2. **Fetch from the Census and serve that.** The server would answer from the
   publisher. But it would then speak for the Census with our arithmetic, and a
   difference from the site would be settled silently, by us, in our favor.
3. **Fetch, compare, report.** Rebuild each figure from the Census tables, compare it
   with the site's at the precision the site stores, and say in the answer which
   figures were checked and when. The site's figure is always the one shown. A
   difference is named beside it with both numbers.

**What we chose and why.** Option 3. Tarik chose to fetch from the Census directly and
approved the plan; Claude proposed the compare-and-report shape, and an independent
review tightened it before any code was written. This is the Black Wisconsin Data
Project's data. The honest thing this server can add is a second pair of eyes, not a
second opinion. The results arrive as a pull request that a person reads and merges,
the same way site changes do (decision 014).

**What we gave up.** Coverage and freshness. Only Black residents' figures for the
nine Census measures are checked: 255 of them. The comparison groups (White, Hispanic,
Asian, everyone) are not, because the site does not say which tables it used for them.
986 figures the site withholds or does not publish are skipped on purpose and get no
Census number. Earlier-period income is not checked because the site does not publish
it. And the date in the answer is the date of the last merged check: if every later
check matches, no pull request opens and the date does not move.

**How we'll know if this was right.** A live answer for statewide homeownership carries
the line "Checked against the Census Bureau's own data on <date>". When the site or the
Census changes a figure, the next monthly run opens a pull request that names it, and
the old "checked" mark for that figure is gone from answers by the next start-up
without anyone removing it by hand.

**What actually happened.**
