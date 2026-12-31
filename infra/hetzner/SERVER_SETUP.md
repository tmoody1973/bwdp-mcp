> **Unused reference from the original handoff.** This project is an unofficial experiment and is not hosted at the `fieldsinstitute.org` address this file uses as its example. See `README.md` and `docs/DESIGN_NOTES.md`.

# Hetzner VPS setup runbook: `bwdp-mcp`

This runbook takes a fresh Hetzner Cloud server to a running, HTTPS-secured MCP endpoint at `https://<domain>/mcp`. It takes about 30 minutes. Steps 1–7 are done once by a human. After that, every deploy is a push to `main`.

The stack is two Docker containers behind Caddy: `mcp` (the Node server on a private network, port 3001) and `caddy` (ports 80 and 443, automatic Let's Encrypt certificates). The server holds no database; the dataset is baked into the image.

## 1. Create the server

In the Hetzner Cloud Console (or `hcloud` CLI):

| Setting | Value | Why |
|---|---|---|
| Location | Ashburn, VA or Hillsboro, OR | Most users are in Wisconsin; lowest latency |
| Image | Ubuntu 24.04 | LTS, current Docker packages |
| Type | Shared vCPU, **CX23** (2 vCPU, 4 GB, 40 GB) or **CPX21** (3 vCPU, 4 GB) | Peak memory use is under 200 MB; the rest is headroom for image builds' caches and traffic spikes |
| Volumes | none | No persistent app data |
| Networking | public IPv4 + IPv6 | Required for inbound HTTPS |
| SSH keys | add your personal and deploy keys | Password login is disabled later |
| Backups | **on** | Weekly server backup; costs 20% of the server price |
| Name | `bwdp-mcp-prod` | |

With `hcloud` CLI:

```bash
hcloud server create --name bwdp-mcp-prod --type cx23 --image ubuntu-24.04 \
  --location ash --ssh-key personal --ssh-key deploy --enable-backup
```

## 2. Hetzner Cloud Firewall

Create one firewall (`bwdp-web`) and attach it to the server. Cloud firewalls are enforced before traffic reaches the machine, which is a second layer on top of `ufw`.

| Direction | Protocol | Port | Source | Rule |
|---|---|---|---|---|
| Inbound | TCP | 22 | Your office/home IPs and the GitHub Actions runner IPs, or `0.0.0.0/0` if you keep `ufw` rate limiting | SSH |
| Inbound | TCP | 80 | `0.0.0.0/0`, `::/0` | ACME HTTP-01 challenge and redirect |
| Inbound | TCP | 443 | `0.0.0.0/0`, `::/0` | MCP over HTTPS |
| Inbound | ICMP | — | `0.0.0.0/0` | Ping |
| Outbound | All | All | — | Default allow (image pulls, ACME, live source APIs) |

## 3. DNS

Add an A record (and AAAA if you keep IPv6) at the domain host:

```
data-mcp.fieldsinstitute.org.  A      <server IPv4>      300
data-mcp.fieldsinstitute.org.  AAAA   <server IPv6>      300
```

Use "DNS only" (grey cloud) at first. A Cloudflare proxy can be turned on later; if you do, confirm streaming responses from `/mcp` are not buffered (`curl -N` shows incremental output).

Wait for `dig +short data-mcp.fieldsinstitute.org` to return the IP before step 6. Caddy needs it for the certificate.

## 4. Harden the host

```bash
ssh root@<ip>
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh && cp /root/.ssh/authorized_keys /home/deploy/.ssh/
chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys

# SSH: no root, no passwords
sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/; s/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
systemctl reload ssh

apt-get update && apt-get install -y ufw fail2ban unattended-upgrades
ufw default deny incoming && ufw default allow outgoing
ufw limit 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp
ufw --force enable
systemctl enable --now fail2ban
dpkg-reconfigure -f noninteractive unattended-upgrades
```

Confirm you can open a new session as `deploy` **before** closing the root session.

## 5. Install Docker (as `deploy`)

```bash
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker deploy   # log out and back in
docker compose version
```

## 6. First deploy

From the handoff package, copy `infra/docker-compose.yml`, `infra/Caddyfile`, `infra/deploy.sh` and `infra/.env.example` to the server:

```bash
ssh deploy@<ip> 'sudo mkdir -p /opt/bwdp-mcp && sudo chown deploy:deploy /opt/bwdp-mcp'
scp infra/docker-compose.yml infra/Caddyfile infra/deploy.sh deploy@<ip>:/opt/bwdp-mcp/
ssh deploy@<ip> 'cat > /opt/bwdp-mcp/.env && chmod 600 /opt/bwdp-mcp/.env && chmod +x /opt/bwdp-mcp/deploy.sh' <<EOF
BWDP_DOMAIN=data-mcp.fieldsinstitute.org
IMAGE_TAG=latest
LOG_LEVEL=info
EOF
```

Log in to GHCR on the server with a fine-grained GitHub token that has `read:packages` (the package must be public, or the server needs this login):

```bash
ssh deploy@<ip> 'echo "<TOKEN>" | docker login ghcr.io -u <github-user> --password-stdin'
```

Push to `main` (or run the `deploy` workflow from the Actions tab). The workflow tests, builds, pushes `ghcr.io/<org>/bwdp-mcp:<sha>`, then SSHes in and runs `deploy.sh`, which pulls and restarts and waits for `/healthz`.

Manual first run, if you want to watch it:

```bash
ssh deploy@<ip>
cd /opt/bwdp-mcp
docker compose pull && docker compose up -d
docker compose logs -f caddy    # watch the certificate being issued
curl -fsS https://data-mcp.fieldsinstitute.org/healthz
```

## 7. GitHub repository secrets

Settings → Secrets and variables → Actions (the `production` environment):

| Secret | Value |
|---|---|
| `VPS_HOST` | Server IPv4 |
| `VPS_USER` | `deploy` |
| `VPS_SSH_KEY` | Private key of a dedicated deploy keypair (`ssh-ed25519`, no passphrase) |
| `VPS_PORT` | `22` (optional) |
| `PUBLIC_DOMAIN` | `data-mcp.fieldsinstitute.org` |
| `GHCR_USER`, `GHCR_TOKEN` | GitHub user and a fine-grained token with `read:packages` |
| `LINEAR_API_KEY`, `LINEAR_TEAM_ID` | Only for `ingest-live.yml` failure alerts |

## 8. Connect the hosts

| Host | Connection |
|---|---|
| claude.ai / Claude Desktop | Settings → Connectors → Add custom connector → `https://data-mcp.fieldsinstitute.org/mcp` |
| Claude Code | `claude mcp add --transport http bwdp https://data-mcp.fieldsinstitute.org/mcp` |
| ChatGPT | Developer mode → Add MCP server → same URL (remote HTTPS) |
| VS Code | `mcp.json`: `{ "servers": { "bwdp": { "type": "http", "url": "https://data-mcp.fieldinstitute.org/mcp" } } }` |

Claude's `ui.domain` value is computed at build time from `PUBLIC_SERVER_URL` (the build fails if it is unset in production). For `https://data-mcp.fieldsinstitute.org/mcp`:

```bash
node -e 'console.log(require("crypto").createHash("sha256").update("https://data-mcp.fieldsinstitute.org/mcp").digest("hex").slice(0,32) + ".claudemcpcontent.com")'
```

## 9. Backups and recovery

Hetzner's weekly backups (step 1) cover the whole server, including the `caddy_data` volume and its certificates. Before risky changes (OS upgrade, Docker major upgrade), take a snapshot.

The app itself holds nothing you cannot rebuild: the dataset is in the image and the source of truth is git plus the ingest pipeline. Recovery is therefore "create a server, run steps 2–6" in under an hour. Keep the snapshot as the fast path, not the only one.

## 10. Operations

| Task | Command |
|---|---|
| Status | `cd /opt/bwdp-mcp && docker compose ps` |
| Logs (app) | `docker compose logs -f --tail=100 mcp` (JSON lines with tool name, duration, buildId) |
| Logs (TLS/proxy) | `docker compose logs -f caddy` |
| Restart | `docker compose restart mcp` |
| Roll back | `IMAGE_TAG=<previous-sha> ./deploy.sh` |
| Disk usage | `docker system df`; `docker image prune -f` runs after every deploy |
| Renewals | Caddy renews automatically; check with `docker compose logs caddy \| grep -i renew` |
| Uptime check | External monitor (UptimeRobot, Hetzner) on `https://<domain>/healthz` every 5 min |

## 11. Security notes

The MCP endpoint is public and read-only. Rate limits are enforced in the app (60 requests/min per IP, 120 `query_source` calls/hour per IP). The container runs as a non-root user with a 512 MB memory cap. No secrets are in the image; `.env` is `chmod 600`. If the Fields Institute later wants authenticated access, add an OAuth 2.1 authorization server and require a bearer token on `/mcp` (Caddy `forward_auth` or in-app middleware) before enabling write tools.

## 12. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Caddy logs "no such host" or ACME fails | DNS not pointing at the VPS yet | Fix DNS, wait for TTL, `docker compose restart caddy` |
| `curl` to `:443` times out | Hetzner Cloud Firewall missing 443, or `ufw` blocking | Check both firewalls |
| MCP host connects but no tools | Wrong path (must be `/mcp`) or server started without `PUBLIC_SERVER_URL` | Check logs; verify `initialize` in MCP Inspector |
| Views blank in Claude | `ui.domain` mismatch or CSP origin not bundled | Check `sha256(PUBLIC_SERVER_URL)` value; `ui.csp` must stay `{}` |
| Streaming responses arrive all at once | Cloudflare proxy buffering | Set the record to DNS-only or disable response buffering |
| Health check fails after deploy | Boot validation rejected data | `docker compose logs mcp`; roll back with `IMAGE_TAG` |
