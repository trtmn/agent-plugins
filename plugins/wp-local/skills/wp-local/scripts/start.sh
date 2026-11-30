#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

NAME="${1:-}"
if [ -z "$NAME" ]; then
    printf '{"ok":false,"message":"Usage: start.sh <site-name>"}\n'
    exit 1
fi

require_site_dir "$NAME"

cd "$SITE_DIR"
docker compose --project-name "$NAME" start >/dev/null 2>&1

PORT=""
[ -f .env ] && PORT=$(grep '^WP_PORT=' .env 2>/dev/null | cut -d= -f2 || true)

printf '{"ok":true,"name":"%s","url":"http://localhost:%s","message":"Site started"}\n' "$NAME" "$PORT"
