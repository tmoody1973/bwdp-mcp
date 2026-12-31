# 001: Host on the existing server through Coolify

Date: 2026-12-31

**Decision.** Run the server on Tarik's existing Hetzner machine, managed by Coolify
(a control panel that builds and runs apps on your own server), at
`bwdp.moodyco.dev`.

**Why this came up.** The handoff package assumed a brand-new server with its own
web front door (Caddy) and a deploy script run over SSH (a remote login). The
machine Tarik already has runs Coolify, whose built-in traffic router already owns
the two web ports. A second front door cannot start on the same ports. Getting this
wrong would have meant a deploy that fails on day one, or a second server to pay for.

**Options.**
1. Follow the package: new server, Caddy, SSH deploy. Cost: another monthly bill and
   a second machine to keep patched.
2. Existing server, through Coolify. Cost: the package's deploy files go unused, and
   the app shares memory and disk with about 40 other containers.
3. Existing server, bypassing Coolify. Cost: fights the router for the web ports and
   leaves an app Coolify does not know about.

**What we chose and why.** Option 2. Tarik made the call. The address already
resolves to the machine, certificates are automatic, and there is nothing new to pay
for.

**What we gave up.** Isolation. If the shared machine fills its disk (81% full on
the day we looked) or another app misbehaves, this server goes down with it. The
address is on a personal domain, and the in-chat panels get an identity computed
from that address, so moving to a Fields Institute domain later means every user
reconnects.

**How we'll know if this was right.** The health check answers from outside the
machine for two weeks without a restart we did not cause, and a release takes one
push with no manual steps.

**What actually happened.**

