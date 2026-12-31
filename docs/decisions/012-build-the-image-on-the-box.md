# 012: Build the image on the box

Date: 2026-12-31

**Decision.** The server's image (the sealed package of the program and everything it
needs to run) is built on the Hetzner box by Coolify, from the code on GitHub.

**Why this came up.** Going live needs something to turn the code into a running
program on the box. Where that happens decides how many moving parts there are, what
uses the box's disk, and whether the thing that runs is exactly the thing that was
tested. The box runs 41 other containers and its disk was 81% full on the day.

**Options.**

1. *Coolify builds it on the box.* One tool, nothing new to set up or pay for. Each
   build uses the box's disk and processor next to live apps, and the image is built
   again from the code, so it is not byte-for-byte the one the tests ran in.
2. *GitHub builds it and stores it in a registry (a warehouse for images); the box
   only downloads it.* The tested image is the one that runs, and the box does no
   building. It adds a registry, a login for the box to it, and a second place where
   things can break.
3. *Build it by hand on a laptop and copy it over.* No setup at all. It depends on one
   person's computer and nobody can tell what went live.

**What we chose and why.** Option 1. Tarik made the call on 2026-12-31, on Claude's
recommendation. Coolify was already running everything else on the box, the image is
small (195 MB), and a build takes under a minute. The two gaps are covered another
way: the live server reports which version of the code it is running, and the deploy
fails if that is not the tested version.

**What we gave up.** The guarantee that the running image is the tested image. A
change in the base image (the starting layer the build downloads) between the test and
the build could go live untested. Every build also spends disk on a box that has
little to spare: four builds on the first day moved it from 81% to 82%.

**How we'll know if this was right.** Disk on the box stays under 88%, the line the
plan set for stopping. No other app on the box slows or restarts during a build. If
either fails, move to option 2.

**What actually happened.**

