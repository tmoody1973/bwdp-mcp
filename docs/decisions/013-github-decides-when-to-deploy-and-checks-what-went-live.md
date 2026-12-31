# 013: GitHub decides when to deploy, and checks what went live

Date: 2026-12-31

**Decision.** Coolify never deploys by itself. GitHub tells it to, only after the
tests pass on the newest code, and then asks the live server which version it is
running.

**Why this came up.** Coolify can watch the code and release every change the moment
it lands. That is the default, and it means a change can go live before its tests have
finished, or after they failed. This server's one promise is that its numbers are
right, and the tests are what check that. A review of the first plan also found a
quieter hole: "tests pass, then deploy" never said *which* version gets deployed, and
Coolify always builds whatever is newest.

**Options.**

1. *Let Coolify deploy on every change.* Nothing to build. Untested code can reach the
   public.
2. *GitHub triggers the deploy after the tests pass, then confirms the live version.*
   One small workflow and one access token. The token cannot name a version, so the
   workflow has to prove the newest code is the tested code and check afterwards.
3. *GitHub builds the image and hands Coolify that exact image.* The strongest
   guarantee. It needs the registry that decision 012 chose not to add.

**What we chose and why.** Option 2. Claude designed it, an automated reviewer's
finding shaped it, and Tarik approved the plan on 2026-12-31. The workflow refuses
unless the tests passed on the exact commit (one saved version of the code) at the tip
of `main`, steps aside if `main` has moved on, and fails loudly unless the live server
reports that commit six times in a row. `main` itself only accepts changes whose tests
passed, so there is no untested newest version for Coolify to pick up.

**What we gave up.** A Coolify access token now lives in GitHub's secret store. It can
only deploy, but anyone who took it could redeploy any app on the box. Deploys also
depend on GitHub being able to reach Coolify. And the check runs after the release,
not before: for a moment a wrong version could be live before the run goes red.

**How we'll know if this was right.** Every deploy run shows the live version equal to
the tested one. No deploy run ever follows a failed test run. Both held on the first
day: five deploys matched, and a deliberately broken change deployed nothing.

**What actually happened.**

