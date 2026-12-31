# 009: A word list, not semantic search, for finding help

Date: 2026-12-31

**Decision.** When someone asks for help with a plain word the site's listings do not
use, such as "rent" or "daycare", a short hand-written word list points to the nearest
need the site does list, and the answer says the link is ours.

**Why this came up.** The first version of the help tool matched words literally. A
person typing "housing" or "rent" was told no program existed, although the site lists
housing counselors under "Buying or keeping a home". Someone in a hard moment may stop
looking after one "nothing found".

**Options.**
1. Keep literal matching only. Cost: common words keep finding nothing.
2. A short word list we write and keep, where each plain word points to one of the
   site's own need names. Cost: the list is our judgment, and we have to maintain it.
3. Semantic search (software that matches by meaning instead of by spelling, using a
   language model to compare the request with each listing). Cost: a model the server
   must run or call, answers that can change without anyone editing anything, and no
   simple way to show a reader why a listing came back.

**What we chose and why.** Option 2. Joint call: Tarik asked for the list and raised
semantic search; Claude recommended the list instead. There are 36 listings under 14
needs, so a list of a few dozen words covers the gap. The assistant calling the tool
already understands meaning and can rephrase a request, so the server does not need to
do that step again. Every listing that comes from the list is printed under a line
that says it came from this project's word list and not from the site.

**What we gave up.** Words nobody thought to add still find nothing, though the answer
then shows the full list of needs. Words with no real listing behind them, such as
"homeless" or "shelter", are left unmapped on purpose, so the tool says nothing is
listed instead of pointing somewhere that may not help.

**How we'll know if this was right.** The twenty plain words used in testing each
reach a listing or an honest "not listed". No listing is ever shown as a word match
when it came from the list. If real requests keep missing, we add words, and if the
list passes about a hundred entries we look at semantic search again.

**What actually happened.**
