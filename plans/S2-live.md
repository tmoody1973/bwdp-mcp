# S2 Live Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `https://bwdp.moodyco.dev/mcp` answers the five demo questions from a real AI app, and a change to `main` can reach the server only after the tests pass.

**Architecture:** GitHub runs the checks on every change. When they pass on `main`, GitHub calls one Coolify web address that tells Coolify to build the `Dockerfile` and release it behind Traefik, the box's front door. Nothing is installed on the box by hand, and Coolify's own "deploy on every push" stays off.

**Tech Stack:** GitHub Actions, Docker (`node:22-alpine`), Coolify 4.7.13, Traefik 3.6, Let's Encrypt. Server code is unchanged in shape: `@modelcontextprotocol/server` 2.6.0, `/node` 2.1.3, `/express` 2.0.3, Express 5.3.0.

**Spec:** `docs/DESIGN_NOTES.md` (sections on hosting and stages; it wins), `docs/TECH_SPEC.md` 7.1 "Deferred to S2" and section 14, `docs/PRD.md` section 12.

## What was checked before writing this (2026-12-31)

- The box, read-only: Coolify 4.7.13, Traefik 3.6, 41 containers, 15.6 GB memory with about 5 GB available, disk 81% full with 14 GB free. Traefik has no `forwardedHeaders` trust flags set, so it should replace any address a caller claims with the real one. That is to be proven in Task 6, not assumed.
- `bwdp.moodyco.dev` already points at the box. It shows Traefik's placeholder certificate and "no available server", because no app is registered there yet.
- Coolify docs (`/coollabsio/coolify-docs`, current; not confirmed to match 4.7.13): a deploy is triggered with `POST https://<coolify-host>/api/v1/deploy?uuid=<app-uuid>&force=false` and header `Authorization: Bearer <token>`; the token needs the `deploy` permission; "Auto deploy" set to "Manual deployments only" still allows that call; a `HEALTHCHECK` in the Dockerfile is used only while the dashboard health check is disabled; rollback is choosing an earlier image.
- The repo is public at `github.com/tmoody1973/bwdp-mcp`. Both handoff workflows are manual-only. No workflow runs the tests yet.
- Docker is installed on this Mac but its engine was not running.

## Global Constraints

- Nothing is installed, deployed or changed on the Hetzner box without Tarik's yes for that step. Read-only looking is allowed. Use the `hetzner` alias, never the raw address.
- Claude never handles a secret. Tarik creates the Coolify token and adds GitHub secrets himself. Secret values never appear in a file, a log, a commit or a chat message.
- Never merge over a red check. Once Task 2 is done, every change reaches `main` through a pull request.
- Never estimate, extrapolate or forecast. Numbers come only from `data/bwdp.json`. Never edit `data/bwdp.json` by hand.
- Network calls in server code only in `src/live/**`. The nightly check runs in GitHub Actions, not on the box.
- No new runtime dependency without a reason written in the pull request.
- Look up current docs before writing against a tool: Coolify, GitHub Actions, Docker, the MCP SDK's host validation.
- Commits: conventional message ending with the Linear id. Author email is the GitHub private address already set for this repo. The local branch `backup/pre-restamp` is never pushed.
- The image must stay under 200 MB and the container under a 512 MB memory limit.

## Review Focus

1. A change that fails its tests must not deploy. Proven by a pull request with one broken test: the check goes red and nothing is released.
2. A caller who lies about its address gets the same limit as everyone else. Proven from outside the box: 200 requests with forged `X-Forwarded-For` values, 60 pass.
3. A web page on another site must not be able to drive the server through a visitor's browser. Proven by a request with a foreign `Host` to the live address: refused. (This is the DNS-rebinding defence: a hostile page can point its own name at our server, but the request then carries that page's name as `Host`.) A foreign `Origin` is allowed on purpose, because Tarik chose to keep the server open to any website and it holds no login to abuse.
4. A bad release must be reversible in minutes. Proven by rolling back once on purpose.
5. The server's port must be reachable only through Traefik. Proven from outside (port closed) and by listing which other containers share its network.

---

### Task 1: Automatic checks on every change

**Linear:** to create (S2.1)

**Files:** Create `.github/workflows/ci.yml`.

- [ ] **Step 1:** Look up current GitHub Actions docs for `pnpm/action-setup` and `actions/setup-node` with pnpm caching.
- [ ] **Step 2:** Write `ci.yml`: runs on every pull request and every push to `main`; Node 22; `pnpm install --frozen-lockfile`; `pnpm check`; `pnpm audit:sources`; `pnpm build`. One job named `check`. `permissions: contents: read`. No secrets.
- [ ] **Step 3:** Open a pull request that adds it. Expected: the `check` job is green.
- [ ] **Step 4:** On a second branch, change one golden expectation to a wrong figure and open a pull request. Expected: `check` is red and names that test. Close the pull request without merging; delete the branch.
- [ ] **Step 5:** Merge the first pull request. Expected: `check` is green on `main`.

### Task 2: Protect `main` (Tarik, about two minutes)

**Linear:** to create (S2.2)

- [ ] **Step 1:** Claude gives Tarik the exact clicks: repo Settings, Branches, Add rule for `main`, require a pull request, require the status check `check`, require the branch to be up to date before merging, do not allow bypass. "Up to date" matters: it means the exact code that lands on `main` is the code the check ran on.
- [ ] **Step 2:** Claude verifies read-only: `gh api repos/tmoody1973/bwdp-mcp/branches/main/protection` lists `check` as required.
- [ ] **Step 3:** Claude tries `git push origin main` with an empty commit. Expected: refused.

### Task 3: Close what S1 left open before the internet can reach it

**Linear:** to create (S2.3), plus existing MOO-1018

**Files:** Modify `src/server/http.ts`, `src/main.ts`, `src/server/envelope.ts`, `scripts/extract-site-data.ts`, `scripts/lib/*`, `src/data/site-schema.ts`, the three tools that print site notes, `tests/server/http.test.ts`, `tests/contract.test.ts`, `docs/TECH_SPEC.md` 7.1. Regenerate `data/` with the extract script only.

- [ ] **Step 1 (test first):** A request to `/mcp` whose `Host` is not the configured public host or localhost gets 403 and no tool runs. Any `Origin`, or none, still works (decision 010). `/healthz` is not host-checked, so the container's own health probe works.
- [ ] **Step 2:** Implement with the SDK's own host validation (look up `allowedHosts` for `@modelcontextprotocol/express` 2.0.3 first). Allowed hosts come from `PUBLIC_SERVER_URL` plus localhost. `readConfig` in `src/server/http.ts` already requires an `https:` `PUBLIC_SERVER_URL` when `NODE_ENV=production`; keep that and derive the allowed host from it.
- [ ] **Step 3:** CORS decision, recorded as `docs/decisions/010-*.md`. Recommended: keep `Access-Control-Allow-Origin: *` with no credentials, because the data is public and read-only and the server holds no login. The decision entry states the cost.
- [ ] **Step 4 (test first):** A tool call with a wrong-typed argument returns an error whose text ends with the unofficial notice, and for `find_help` includes the 988 line. Implement by wrapping argument validation where every tool routes through.
- [ ] **Step 5 (test first):** The server refuses to start when `data/bwdp.json` does not match the checksum in `data/build.json`.
- [ ] **Step 6 (MOO-1018, test first):** `scripts/extract-site-data.ts` reads the site's three per-measure notes, the "counting those who are also another race" sentence and the "who is counted" text from the copied page into the dataset. The tools read them from the dataset. The typed copies are deleted. Test: no tool output changes; the parity test still passes; removing a note from a fixture page makes the extract fail loudly.
- [ ] **Step 7:** `/healthz` adds `commit`, the short git commit the image was built from, read from a build argument. Needed to prove a rollback in Task 8.
- [ ] **Step 8:** `pnpm check`, `pnpm audit:sources`, `pnpm build`. Pull request; `check` green; merge.

### Task 4: The container image

**Linear:** to create (S2.4)

**Files:** Modify `Dockerfile`. Create `.dockerignore`. Delete `deploy/Caddyfile`, `deploy/docker-compose.yml`, `deploy/deploy.sh`, `deploy/.env.example`, `infra/`, and the SSH steps in `.github/workflows/deploy.yml` (DESIGN_NOTES: these are replaced by Coolify).

- [ ] **Step 1:** `.dockerignore` excludes `.git`, `node_modules`, `tests`, `docs`, `plans`, `.claude`, `.github`, `data/raw`, and every dot-folder of local tools.
- [ ] **Step 2:** `Dockerfile`: multi-stage on `node:22-alpine` (measured: 195 MB unpacked against about 300 MB on `node:22-slim`; every runtime dependency is plain JavaScript, so the smaller base costs nothing); production dependencies only in the final stage; copies `dist/` and the three generated files under `data/` (not `data/raw`); runs as a non-root user; `ARG GIT_COMMIT` passed to the process; `HEALTHCHECK` on `/healthz`; `CMD ["node","dist/main.js"]`.
- [ ] **Step 3:** With Docker running locally: `docker build -t bwdp-mcp:test .` Expected: succeeds; `docker image ls` shows under 200 MB.
- [ ] **Step 4:** `docker run --rm -d -p 127.0.0.1:3901:3001 --memory 512m -e NODE_ENV=production -e PUBLIC_SERVER_URL=https://localhost:3901/mcp bwdp-mcp:test` (production refuses an `http:` public address; the local `curl` itself still uses plain HTTP), then `curl -fsS localhost:3901/healthz` and one `tools/list` through a real client. Expected: both answer; `docker inspect` shows `healthy`; the process is not root. Stop the container.
- [ ] **Step 5:** Pull request; `check` green; merge.

### Task 5: Create the app in Coolify (changes the production box: needs Tarik's yes)

**Linear:** to create (S2.5)

- [ ] **Step 1:** Claude records the box's disk and memory use (read-only) as the "before" numbers.
- [ ] **Step 2:** Tarik creates the app in Coolify with the values Claude lists, or says yes to Claude driving the Coolify dashboard through his signed-in browser. Values: source = public repository `https://github.com/tmoody1973/bwdp-mcp`, branch `main`; build pack = Dockerfile; Ports Exposes = `3001`; no host port mapping; domain = `https://bwdp.moodyco.dev`; Auto deploy = Manual deployments only; dashboard health check disabled so the Dockerfile's is used; memory limit `512m`; environment: `NODE_ENV=production`, `PUBLIC_SERVER_URL=https://bwdp.moodyco.dev/mcp`, `TRUST_PROXY_HOPS=1`, `PORT=3001`.
- [ ] **Step 3:** Tarik presses Deploy once.
- [ ] **Step 4:** Claude verifies from outside the box and shows the output: the certificate is issued by Let's Encrypt; `curl -fsS https://bwdp.moodyco.dev/healthz` returns the four fields plus `commit`; a real MCP client lists 13 tools; port 3001 on the box's public address is closed.
- [ ] **Step 5:** Claude records the "after" disk and memory numbers. If disk passes 88%, stop and tell Tarik before anything else is built.

### Task 6: Prove the safety settings on the live address

**Linear:** to create (S2.6)

- [ ] **Step 1:** From this Mac, 200 requests with a different forged `X-Forwarded-For` each. Expected: 60 answered, 140 refused with 429. If more pass, Traefik is passing the caller's claim through: stop, set the app to the correct trust setting, and repeat.
- [ ] **Step 2:** A bundled request (array body) and the stray-byte content type. Expected: 400 or 415, under 1 KB back.
- [ ] **Step 3:** A request with `Host: evil.example`. Expected: 403. A request with `Origin: https://evil.example` and the right `Host`. Expected: answered, by decision 010.
- [ ] **Step 4:** Read-only on the box: list the containers that share the app's network. If any container other than Traefik shares it, that container could reach the port directly and choose its own address, which TECH_SPEC 7.1 does not allow at launch. **Stop and tell Tarik** with the options (a network of its own for this app, or accepting the risk in writing). Record the list and the outcome in `docs/decisions/011-*.md`. The task is not complete until the app is isolated or Tarik has accepted the risk.
- [ ] **Step 5:** A slow request that never finishes its body, and a 2 MB body. Record what Traefik does with each.
- [ ] **Step 6:** Write the results into `docs/TECH_SPEC.md` 7.1, replacing "Deferred to S2" with what was verified and on what date.

### Task 7: Tests pass, then deploy

**Linear:** to create (S2.7)

**Files:** Replace `.github/workflows/deploy.yml`.

- [ ] **Step 1:** Tarik creates a Coolify API token with only the `deploy` permission and adds two GitHub repository secrets himself: `COOLIFY_DEPLOY_URL` (the app's deploy webhook address from Coolify) and `COOLIFY_TOKEN`. Claude gives the exact screens and never sees the values.
- [ ] **Step 2:** `deploy.yml`: runs after the `ci` workflow completes successfully on `main` (`workflow_run`), and by hand. `concurrency` group so two deploys never overlap. Steps, in order: (a) find the commit at the tip of `main` and confirm the `ci` run for that exact commit succeeded; if not, stop without deploying. This applies to hand runs too. (b) If the commit that triggered this run is no longer the tip, stop: the newer commit's own run will deploy. (c) `curl --fail --request POST "$COOLIFY_DEPLOY_URL" --header "Authorization: Bearer $COOLIFY_TOKEN"`, both values from secrets. (d) Poll `/healthz` until its `commit` equals the tested commit; if it shows any other commit after 10 minutes, fail the run loudly. Why this is enough: Coolify builds whatever is at the tip of `main` and the deploy call cannot name a commit with a deploy-only token, so the guarantee comes from Task 2 (nothing lands on `main` untested) plus (d) (the run goes red if what is live is not what was tested).
- [ ] **Step 3:** Merge a harmless pull request. Expected: `ci` green, then `deploy` runs, then `/healthz` shows the new `commit`.
- [ ] **Step 4:** Confirm from a pull request with a broken test that a red check starts no deploy, and that a hand run of `deploy` while the tip's check is red also refuses.

### Task 8: Roll back once on purpose

**Linear:** to create (S2.8)

- [ ] **Step 1:** Note the current `commit` from `/healthz`.
- [ ] **Step 2:** Tarik (or Claude with his yes) chooses the previous image in Coolify's rollback list.
- [ ] **Step 3:** Expected: `/healthz` shows the earlier `commit` and a client still lists 13 tools. Record how long it took.
- [ ] **Step 4:** Deploy the latest again. Write the steps and the time into the README and `CLAUDE.md`.

### Task 9: Nightly check that the site has not changed

**Linear:** to create (S2.9)

**Files:** Create `.github/workflows/site-check.yml`. Delete `.github/workflows/ingest-live.yml` (S4 replaces it).

- [ ] **Step 1:** Workflow runs nightly and by hand: `pnpm extract --fetch`. Decide "changed" from content only: compare the new `data/bwdp.json` checksum and the source list with the committed ones, ignoring the copy timestamp and `lastIngested` dates, which change on every run. If nothing changed, discard the files and open nothing. If content changed, open a pull request titled with the date, listing how many figures changed, for Tarik to approve. Then run `pnpm check`: a failure does not block opening the pull request (a changed figure is expected to fail a golden test), and the pull request's own `check` shows the failure. It never pushes to `main`.
- [ ] **Step 2:** Prove it by hand-running the workflow on a branch where one fixture value was altered first. Expected: a pull request appears with that one difference, even though its `check` is red. A hand run with nothing altered opens nothing.

### Task 10: Try it in real AI apps

**Linear:** to create (S2.10)

**Files:** Modify `README.md`, `CLAUDE.md`.

- [ ] **Step 1:** MCP Inspector against the live address: tools, prompts and resources all list; one call of each kind works.
- [ ] **Step 2:** Claude Code: `claude mcp add --transport http bwdp https://bwdp.moodyco.dev/mcp`, then PRD Case 7 typed for real.
- [ ] **Step 3:** Tarik adds the address as a custom connector in claude.ai and runs the five demo moments. Claude records each question and answer.
- [ ] **Step 4:** README gets the install steps for both apps and drops "It is not deployed yet". `CLAUDE.md` gets the real deploy and rollback lines.
- [ ] **Step 5:** Write `docs/decisions` entries for the calls made in this stage and one learning-log entry. Leave "What actually happened" blank for Tarik.

---

## Decisions (Tarik, 2026-12-31)

1. **Where the image is built: Coolify builds it on the box.** Cost accepted: each build uses disk on a box that is 81% full. Guard: stop at 88% (Task 5).
2. **Who clicks in Coolify: Tarik, from a list of exact values Claude gives** (Tasks 5, 7, 8).
3. **CORS: open to any website, no credentials** (Task 3 records this as decision 010). Requests with a foreign `Host` or `Origin` aimed at the server are still refused.

## Linear issues to create on approval

| Title | Plan task | Acceptance check |
|---|---|---|
| S2.1 Automatic checks on every change | 1 | A pull request with a broken test shows a red `check` |
| S2.2 Protect main | 2 | A direct push to `main` is refused |
| S2.3 Close S1's open items before going live | 3 | Foreign Host and Origin get 403; site notes come from the page; `check` green |
| S2.4 Container image | 4 | Image under 200 MB answers `/healthz` locally as a non-root user |
| S2.5 Coolify app | 5 | `/healthz` answers from outside with a Let's Encrypt certificate |
| S2.6 Prove the safety settings live | 6 | 200 forged addresses, 60 pass; results written into the spec |
| S2.7 Tests pass, then deploy | 7 | A merged pull request deploys; a red one does not |
| S2.8 Roll back once | 8 | The earlier `commit` answers, then the latest again |
| S2.9 Nightly site check | 9 | An altered fixture produces a pull request |
| S2.10 Real AI apps | 10 | Five demo moments recorded from claude.ai |
