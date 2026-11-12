#!/usr/bin/env bash
#
# Copy a theme into a running local WordPress container and activate it.
#
# Usage:
#   preview-sync.sh <theme-dir> <container> [--slug <slug>] [--dry-run]
#
# --dry-run prints the commands it would run without touching the container,
# which is also how the behaviour is tested.
#
# JSON to stdout, progress to stderr. Exit 0 ok, 2 usage/validation, 1 failure.

set -uo pipefail

usage() {
	printf 'usage: preview-sync.sh <theme-dir> <container> [--slug <slug>] [--dry-run]\n' >&2
	exit 2
}

[ $# -ge 2 ] || usage

THEME_DIR="$1"
shift
CONTAINER="$1"
shift

SLUG=""
DRY_RUN="false"

while [ $# -gt 0 ]; do
	case "$1" in
		--slug)
			SLUG="${2:-}"
			shift 2
			;;
		--dry-run)
			DRY_RUN="true"
			shift
			;;
		*)
			printf 'unknown argument: %s\n' "$1" >&2
			usage
			;;
	esac
done

if [ ! -d "$THEME_DIR" ]; then
	printf 'not a directory: %s\n' "$THEME_DIR" >&2
	exit 2
fi

if [ -z "$SLUG" ]; then
	SLUG="$(basename "$(cd "$THEME_DIR" && pwd)")"
fi

if ! printf '%s' "$SLUG" | grep -Eq '^[a-z0-9][a-z0-9-]*$'; then
	printf 'invalid theme slug: %s\n' "$SLUG" >&2
	exit 2
fi

DEST="/var/www/html/wp-content/themes/${SLUG}"

# --allow-root: WP-CLI refuses to run as root, which is how most Docker
# WordPress images run it. The flag is accepted (and ignored) when it is not
# needed, so it is always passed.
COMMANDS=(
	"docker cp ${THEME_DIR}/. ${CONTAINER}:${DEST}"
	"docker exec ${CONTAINER} chown -R www-data:www-data ${DEST}"
	"docker exec ${CONTAINER} wp theme activate ${SLUG} --allow-root"
	"docker exec ${CONTAINER} wp cache flush --allow-root"
)

if [ "$DRY_RUN" = "true" ]; then
	json_commands=""
	for cmd in "${COMMANDS[@]}"; do
		[ -n "$json_commands" ] && json_commands="${json_commands},"
		json_commands="${json_commands}$(printf '"%s"' "$(printf '%s' "$cmd" | sed 's/\\/\\\\/g; s/"/\\"/g')")"
	done
	printf '{"ok":true,"dryRun":true,"container":"%s","slug":"%s","destination":"%s","commands":[%s]}\n' \
		"$CONTAINER" "$SLUG" "$DEST" "$json_commands"
	exit 0
fi

for cmd in "${COMMANDS[@]}"; do
	printf '  %s\n' "$cmd" >&2
	if ! eval "$cmd"; then
		printf '{"ok":false,"error":"command failed","command":"%s"}\n' "$cmd"
		exit 1
	fi
done

printf '{"ok":true,"dryRun":false,"container":"%s","slug":"%s","destination":"%s","url":"http://localhost:8080"}\n' \
	"$CONTAINER" "$SLUG" "$DEST"
