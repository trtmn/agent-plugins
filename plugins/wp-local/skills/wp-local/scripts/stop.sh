#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

NAME="${1:-}"
if [ -z "$NAME" ]; then
    printf '{"ok":false,"message":"Usage: stop.sh <site-name>"}\n'
    exit 1
fi

require_site_dir "$NAME"

cd "$SITE_DIR"
docker compose --project-name "$NAME" stop >/dev/null 2>&1

printf '{"ok":true,"name":"%s","message":"Site stopped"}\n' "$NAME"
