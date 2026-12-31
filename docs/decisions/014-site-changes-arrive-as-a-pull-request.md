# 014: Site changes arrive as a pull request

Date: 2026-12-31

**Decision.** When the Black Wisconsin Data Project site changes its data, this server
does not update itself. A nightly job proposes the change and a person approves it.

**Why this came up.** The server answers from a copy of the site's data. The site will
change, and the copy has to follow. How it follows decides whether a mistake on the
site, or a change in how the site stores its data, can reach people through this
server without anyone looking.

**Options.**

1. *Copy the site every night and release it automatically.* Always fresh, no work for
   anyone. A broken or half-published page on the site becomes this server's answer by
   morning.
2. *Every night, compare; if the data changed, open a pull request (a proposed change
   that waits for approval).* A person sees exactly which figures moved before they go
   live. The server serves the older copy until that person acts.
3. *Only send an alert, and let someone run the copy by hand.* Least machinery. The
   work lands on a person every time, and is easy to put off.

**What we chose and why.** Option 2. It was in the hosting plan Tarik approved on
2026-12-31; Claude proposed it. "Changed" is judged on content only, because the date
of the copy changes every night and would raise a false alarm each morning. The
proposal is opened even when the tests fail on it, since a figure the tests pin having
moved is exactly what a person needs to see.

**What we gave up.** Freshness without effort. If nobody approves the pull request,
the server keeps serving figures the site has already replaced, though every answer
says the date its copy was made. GitHub also holds the tests on a pull request opened
by automation until someone presses "Approve and run workflows", so approving is two
presses, not one.

**How we'll know if this was right.** A pull request appears within a day of the site
changing. No site change reaches the live server without a person having merged it.
The copy date in answers is never more than a few days behind a known site update.

**What actually happened.**

