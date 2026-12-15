#!/usr/bin/env bash
# One-command installer for wuse-relay on the Ubuntu host serving wuse.dev.
# Run as root (or via sudo) from a checkout of this repository:
#   sudo bash deploy/setup-relay.sh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN_PATH="/usr/local/bin/wuse-relay"
UNIT_PATH="/etc/systemd/system/wuse-relay.service"

if ! command -v go >/dev/null 2>&1; then
  echo "Error: go >= 1.24 is required on the host to build relay/." >&2
  exit 1
fi

echo "==> Building wuse-relay static binary..."
(
  cd "$ROOT_DIR/relay"
  CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o "${BIN_PATH}.next" .
)
chmod 755 "${BIN_PATH}.next"
mv -f "${BIN_PATH}.next" "$BIN_PATH"

echo "==> Installing systemd unit ${UNIT_PATH}..."
cp "$ROOT_DIR/deploy/wuse-relay.service" "$UNIT_PATH"
systemctl daemon-reload
systemctl enable wuse-relay
systemctl restart wuse-relay
systemctl status wuse-relay --no-pager -l | head -n 12

echo "==> Checking local health after restart..."
for _ in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:8787/healthz; then
    echo ""
    break
  fi
  sleep 0.25
done
curl -fsS http://127.0.0.1:8787/healthz >/dev/null
echo "Next: enable the /api/byoa/ proxy block in your Nginx site config (see deploy/nginx-site.conf) and run 'nginx -t && systemctl reload nginx'."
