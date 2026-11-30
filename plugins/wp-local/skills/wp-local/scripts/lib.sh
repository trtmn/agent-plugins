#!/usr/bin/env bash
# Shared helpers, sourced by the other scripts. Not meant to be run directly.

SITES_DIR="$HOME/wordpress-sites"

# validate_name <name>: exit 1 with a JSON error unless <name> is a plain
# lowercase-alphanumeric/hyphen slug (no slashes, dots, or leading/trailing hyphens).
validate_name() {
    local name="$1"
    if [[ ! "$name" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?$ ]]; then
        printf '{"ok":false,"message":"Site name must be lowercase alphanumeric with optional hyphens (e.g. my-demo). No leading/trailing hyphens."}\n'
        exit 1
    fi
}

# require_site_dir <name>: validate the name, then confirm the resolved site
# directory is a real directory (not a symlink) directly inside $SITES_DIR and
# holds a docker-compose.yml. Sets SITE_DIR. Run before any start/stop/destroy.
require_site_dir() {
    local name="$1" base resolved
    validate_name "$name"
    SITE_DIR="$SITES_DIR/$name"
    if [ -L "$SITE_DIR" ] || [ ! -f "$SITE_DIR/docker-compose.yml" ]; then
        printf '{"ok":false,"name":"%s","message":"Site not found in %s"}\n' "$name" "$SITES_DIR"
        exit 1
    fi
    base=$(cd "$SITES_DIR" && pwd -P)
    resolved=$(cd "$SITE_DIR" && pwd -P)
    if [ "$(dirname "$resolved")" != "$base" ] || [ "$(basename "$resolved")" != "$name" ]; then
        printf '{"ok":false,"name":"%s","message":"Refusing: site path is not directly inside %s"}\n' "$name" "$SITES_DIR"
        exit 1
    fi
}
