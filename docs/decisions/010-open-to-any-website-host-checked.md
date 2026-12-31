# 010: Open to any website, with the address checked

Date: 2026-12-31

**Decision.** Any website may read from this server through a visitor's browser, and
the server refuses requests that were addressed to a name that is not its own.

**Why this came up.** The server is about to be reachable from the internet. Browsers
stop a web page from reading another site's answers unless that site allows it. The
setting that allows it is called CORS (the list of websites a browser may hand our
answers to), and we had to choose who is on it. There is also a trick to guard
against, called DNS rebinding: a hostile page points its own domain name at our
address, so the visitor's browser believes it is still talking to the hostile site.
If we got this wrong, we would either block people who should be able to use the
figures, or answer requests that were never meant for us.

**Options.**
1. Open to any site, and check the `Host` (the name each request says it is addressed
   to). Cost: we have no say in which pages show the figures.
2. A named list of allowed sites. Cost: someone has to maintain the list, and every
   new use, starting with the planned dashboard, is blocked until it is added.
3. Open, but also refuse requests whose `Origin` (the website a browser says the
   request came from) is not ours. Cost: it blocks the same browser uses that opening
   the server was meant to allow.

**What we chose and why.** Option 1. Tarik made the call on 2026-12-31. The data is
public, the server can only read it, and there is no login, so a page that calls us
learns nothing it could not get by asking directly. The server also never accepts
credentials (cookies or passwords a browser would send along). The rebinding trick is
stopped by the name check: the browser still sends the hostile site's name as the
`Host`, that name is not ours, and the request is refused before any tool runs.

**What we gave up.** Any page can read the public figures through a visitor's browser,
including a page that presents them badly, and we would not be asked first. The name
check does not stop a program that is not a browser, because it can claim any name.
For those, the limit on requests per minute is the protection.

**How we'll know if this was right.** Automated tests show that a request with another
name is refused and that a request from another website with the right name is
answered. After launch, the planned dashboard can read from the server with no change
to it. If we ever add a login or anything private, this decision has to be made again.

**What actually happened.**
