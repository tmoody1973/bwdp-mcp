# 007: Withhold values the site marks unreliable

Date: 2026-12-31

**Decision.** When the site marks a place figure "low" reliability, the server says
"not published for this place" and never shows a number.

**Why this came up.** 583 of the 2,645 place values are marked low. Every one is a
placeholder: the value is 0 and there is no margin of error (the range the true figure
could fall in). All are figures for Black residents. No other value is zero. Showing
them would tell people that a county has 0% of something when nothing is known. The
site's data does not say why they are empty. It could be too few cases, or the figure
was never published.

This is a rule the next stage (S1) builds. It was decided now because the data made it
unavoidable. The saved data files keep the site's 0 unchanged.

**Options.**
1. Show the stored number with a warning. Cost: prints a false 0.
2. Withhold it and say it is not published for this place. Cost: many county
   questions get no number.
3. Drop these values from the saved copy. Cost: our files stop matching the site.

**What we chose and why.** Option 2. Claude made the call. The wording claims only
what we know. It does not say "too few cases", because the data does not say that.

**What we gave up.** An explanation for the gap. A user will ask why, and the honest
answer is that we do not know.

**How we'll know if this was right.** A test asks for each withheld value and no
answer contains a 0 for it.

**What actually happened.**
