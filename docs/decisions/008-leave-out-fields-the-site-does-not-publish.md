# 008: Leave out fields the site does not publish

Date: 2026-12-31

**Decision.** The source list carries no "reports Black residents separately" field
and no review record, because the site publishes neither.

**Why this came up.** The spec asks for both. The field would be a yes or no for each
of 47 sources. A review record would name who checked a source and when. Filling
either by hand would break the rule that data comes only from the site.

**Options.**
1. Write the 47 answers by hand. Cost: guesses that look like facts.
2. Leave them out. Cost: the server cannot answer that question directly.
3. Research each source first. Cost: days of work before anything can be shown.

**What we chose and why.** Option 2. Claude made the call. Where the site's own text
says race is not reported, the record keeps that sentence. Review records are still
planned for the source-fetching stage (S4). The related check that every live source
is on an approved list of web addresses also arrives in S4.

**What we gave up.** A clear answer to "does this source break out Black residents?"
and a record of who last reviewed each source.

**How we'll know if this was right.** Nobody is told something about a source that the
site never said. If users keep asking the question, we research it properly.

**What actually happened.**
