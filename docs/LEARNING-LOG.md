# Learning log

## 2026-12-31: The source-matching rule was wrong three times

**Expected.** The plan's rule for matching a figure to its source would work. It even
came with a count showing that nothing was left unmatched.

**Happened.** It was wrong in three rounds. 145 figures pointed at the wrong source in
all (74, then 69 Census figures and 2 clinical trial figures). Helpers and reviewers
caught each round by reading the real rows. The citation shown beside each figure was
never wrong.

**Now believe.** "Everything matched" does not mean "everything matched correctly".
Someone has to read the real rows.

## 2026-12-31: "Low reliability" meant empty

**Expected.** A figure marked low would be a shaky estimate with a number attached.

**Happened.** All 583 are placeholders: a 0 with no margin of error.

**Now believe.** Look at what a label actually holds before writing rules about it. A
0 in this data can mean "nothing here".

## 2026-12-31: A passing check proves little until someone tries to break it

**Expected.** Green tests meant the copy and the source audit (a script that checks
every source record) were working.

**Happened.** We changed the data on purpose to confirm the parity test (which compares
our files with the site's) notices. We also found ways the audit could pass without
auditing anything, and closed them.

**Now believe.** A check earns trust when it has been seen to fail.

## 2026-12-31: Guard the source, wherever it appears

**Expected.** Stripping the faith and LGBTQ sections would keep restricted figures out.

**Happened.** That only covered the sections we knew about. The same publisher could
be quoted anywhere else on the site.

**Now believe.** Permission belongs to the publisher, so the guard should follow the
publisher's name and web address.

## 2026-12-31: Matching the site is different from matching the publisher

**Expected.** Once our copy matched the site, the figures were as good as checked.

**Happened.** We checked a sample of 21 figures with the original publishers. 20
matched exactly. One could not be checked at first because the technical college fact
book link is dead. An archived copy later confirmed it (6.3% of graduates). We also
found one note that cites a single source for two facts: the sickle cell birth count is
in the CDC report the site links, and the line about 1,400 people living with the
disease comes from Wisconsin's own sickle cell program. Margins of error were not
checked.

**Now believe.** Tests in this project show we copied faithfully. They cannot show the
site is right. That takes a separate look at the publisher.

## 2026-12-31: A fix that passes its own test can still be open

**Expected.** Once a security hole had a fix and a passing test, it was closed. The
hole: one request could carry 100 questions and count once against the limit of 60
requests a minute.

**Happened.** The first fix refused those bundled requests and its test passed. A
second, independent attack added one stray byte to the request's content label. Our
code skipped reading the request, our guard saw nothing to check, and the library
underneath read the request itself and ran all 100 questions. The measured damage was
the same as before the fix: 385 MB sent back in one burst. The cause was two pieces of
code reading the same request and disagreeing about what was valid. The second fix
left one reader, ours, and refused everything it had not read. A third attack with
about 40 more variations found nothing.

The same day, a confident outside explanation of one "use with caution" flag turned
out to describe the wrong data source. Checking it showed our own table printed "ok"
beside figures the site had never judged.

**Now believe.** A test written by the person who made the fix proves the fix handles
the cases that person thought of. Someone else has to attack it. And "ok" is a claim:
where the source is silent, the honest value is "the source does not say".

## 2026-12-31: A plan can pass its author and still have a hole a stranger finds in a minute

**Expected.** The hosting plan said "tests pass, then deploy", and I believed that sentence described a guarantee.

**Happened.** An automated reviewer read the plan in the first pull request and pointed out that the deploy step never says *which* version to deploy. The host builds whatever is newest at that moment, so a second change arriving a few seconds later could go live without its own tests having finished. The same review caught that the nightly "has the site changed?" job would have raised a false alarm every night, because the copy date changes even when no figure does. A second lesson came from my own side: I set a 200 MB size limit for the packaged server from memory, and the first build measured 383 MB on a tool that counts differently. Measured from inside, the real numbers were about 300 MB and, on a smaller base, 195 MB.

**Now believe.** "Then" in a plan is a claim to test, not a fact. A gate only works if it names the exact thing it let through, and the result is checked afterwards (the live server now reports which version it is running, and the deploy fails loudly if that is not the tested one). And a budget number is worth nothing until someone says how it is measured.

## 2026-12-31: "Live" is not an instant

**Expected.** Rolling back, or deploying, swaps one version for the other in a single moment, so one look at the live server tells you which version is running.

**Happened.** In the rollback drill the earlier version first answered about 25 seconds after the click. Then, for a while, the two versions took turns: five readings in a row came back new, old, new, new, old. The host starts the new copy before it stops the old one, so visitors never see a gap. It ended by itself. The check that confirms a deploy asked once and believed the first matching answer, so it could have passed while the old version was still answering half the visitors.

**Now believe.** A deploy is a stretch of time with two versions in it, not a switch. A check on "what is live" has to see the same answer several times running. The deploy check now needs six in a row. We only learned this because the drill was run on purpose, on a day when nothing depended on the server.

## 2026-12-31: Rehearse the path, because the platform has rules the plan never met

**Expected.** The nightly job would open a pull request when the site's data changed, the tests would run on it like on any other, and a person would read the result and merge.

**Happened.** A rehearsal run opened the pull request, and the tests did not run. GitHub holds them on anything opened by automation until a person approves, so that automation cannot start more automation. The plan's workaround, starting the tests a second way, ran them but did not count towards the required check. One press of "Approve and run workflows" released the real ones.

**Now believe.** A path that has never run end to end has a surprise in it, and the surprise is usually a rule of the platform, not a bug in our code. Rehearse with a harmless case before the real one arrives. When a step has to be done by a person, write that step into the thing the person will be looking at; the nightly pull request now says what to press.

## 2026-12-31: The first real run met a problem the recorded answers could not show

**Expected.** The Census check passed every test against answers recorded that morning, so the first real run would fetch 32 tables, compare them and open its pull request.

**Happened.** It failed three times. About 9 of 32 requests to the Census failed at random that afternoon: some answered "service unavailable" after four seconds, some never answered. The same requests worked minutes earlier or later. Each failed run wrote nothing, which was the design working. A retry of up to three tries per request was added, and that was still not enough on its own; the run that succeeded did so on a later attempt. Its result was the same as the recorded one: 255 figures match, none differ.

**Now believe.** Recorded answers test our arithmetic. They cannot test the other party's bad day. For anything that depends on someone else's service, decide ahead of time what a failure leaves behind (here: nothing, and the last results stay) and treat "try again later" as a normal outcome, not an error to engineer away. Finding the cause took one step that mattered: timing each request on its own, which showed the failures moved around and so were not ours.

## 2026-12-31: The stand-in for Claude was not Claude

**Expected.** The panel passed 16 click-through tests inside a test host (a small stand-in app that shows panels the way Claude does), in light and dark, at phone and desktop width. So Claude itself would show the same thing.

**Happened.** The panel worked in Claude on the first try: it drew, a switch re-asked the server and re-ranked the table, and it followed Claude's theme when the theme changed. But four things were different, and no test could have shown them. "Full screen" in Claude is a side pane about 575 px wide, not the whole window. The button that asks Claude a follow-up question appeared for the first time (the stand-in never offered that ability), and Claude put its own consent prompt in front of it: "These are the app's words, not yours." Claude chose to ask for the highest counties first, so a headline about the lowest county sat above a list of the highest. And the panel in the chat was 777 px tall in a window 782 px tall, so its last lines sat below the edge.

**Now believe.** A stand-in proves the page works. It does not prove what the real app decides: how big "full screen" is, what it asks the person before acting, which question it sends. Budget one look in the real app before calling a panel done, and design for the narrowest "full screen" seen so far, not the widest imagined.

## In my words
