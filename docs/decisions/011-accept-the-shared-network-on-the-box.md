# 011: Accept the shared network on the box

Date: 2026-12-31

**Decision.** The server stays on the private network that Coolify gives every app on
the box by default, and we accept that a neighbouring app could reach it directly.

**Why this came up.** The server sits behind a front door: Traefik, a proxy (a program
that receives every visitor first and passes the request on). The front door is what
tells the server each visitor's real address, and the server uses that address to
limit everyone to 60 requests a minute. Our spec said that before launch nothing but
the front door should be able to reach the server. When the app went live we looked,
and it shares a private network with ten other containers: five are Coolify's own
parts, and five are other apps of Tarik's on the same box. Any of those could talk to
the server directly, skip the front door, and claim to be any visitor it likes. If we
got this wrong, the cost would be the rate limit being dodged from inside the box.

**Options.**

1. *Accept it and write it down.* Costs nothing and changes nothing on the box. The
   gap stays open to anything already running on the box.
2. *Give this app a network of its own.* Closes the gap. It is a second change to a
   box that runs 41 other things, the front door has to be joined to the new network
   by hand, and a mistake there takes the server offline.
3. *Have the server refuse anything that did not come from the front door's address.*
   Closes the gap in code. The front door's address on that network can change when
   it restarts, so this could lock out every visitor without warning.

**What we chose and why.** Option 1. Tarik made the call on 2026-12-31, on Claude's
recommendation. To use the gap, someone must first take over one of Tarik's own apps
on the same box, and at that point this server is the least interesting thing they
have reached: it holds no accounts, no secrets and no private data, only a copy of
figures that are already public. The checks that matter to outsiders were tested from
outside and hold: the server's port is closed to the internet, and 200 requests sent
within 3 seconds, each claiming a different address, got 60 answers and 140 refusals.

**What we gave up.** The rate limit protects against the internet but not against the
box's own apps. A neighbouring app that was taken over could flood this server or fill
its log. The spec's launch line, "no other container on the shared network can reach
the port", is not met; it is waived here, by name, and not quietly dropped.

**How we'll know if this was right.** The server's log should never show a burst of
requests that the front door's log does not also show. If this server ever holds
anything private, takes a login, or gets write access to anything, this decision is
void and option 2 gets done first.

**What actually happened.**

