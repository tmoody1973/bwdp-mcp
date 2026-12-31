#!/usr/bin/env bash
# On-server deploy: pull the new image and restart. Used by GitHub Actions and by hand.
# Usage: IMAGE_TAG=<sha> ./deploy.sh
set -euo pipefail
cd /opt/bwdp-mcp

if [[ -n "${IMAGE_TAG:-}" ]]; then
  sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=${IMAGE_TAG}/" .env
fi

docker compose pull mcp
docker compose up -d --remove-orphans

# Wait for the health endpoint to answer (max 60 s).
for i in $(seq 1 30); do
  if docker compose exec -T mcp node -e "fetch('http://127.0.0.1:3001/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
    echo "bwdp-mcp healthy (${IMAGE_TAG:-current})"
    exit 0
  fi
  sleep 2
done

echo "health check failed; recent logs:" >&2
docker compose logs --tail=50 mcp >&2
exit 1
