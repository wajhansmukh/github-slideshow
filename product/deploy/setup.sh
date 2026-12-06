#!/usr/bin/env bash
# One-time setup on a fresh Ubuntu 24.04 / Debian 12 VM. Usage:
#   git clone <repo> && cd <repo>/product/deploy && sudo ./setup.sh your.domain.com
set -euo pipefail
DOMAIN="${1:?usage: sudo ./setup.sh your.domain.com}"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
cd "$(dirname "$0")"
if [ ! -f .env ]; then
  umask 077
  cat > .env <<ENV
DOMAIN=$DOMAIN
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n')
ENV
  echo "Created .env with random secrets (keep it private)."
fi
docker compose up -d --build
echo "Done. Open https://$DOMAIN in a browser (HTTPS may take a minute the first time)."
