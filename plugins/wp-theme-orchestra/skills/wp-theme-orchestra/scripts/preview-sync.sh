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

# Commands run as a quoted argv (no eval), so a path or container name can
# never be re-parsed by the shell. The printable form is for display only.
if ! printf '%s' "$CONTAINER" | grep -Eq '^[A-Za-z0-9][A-Za-z0-9_.-]*$'; then
	printf 'invalid container name: %s\n' "$CONTAINER" >&2
	exit 2
fi

# A theme directory starting with "-" must not be read as a docker option.
THEME_SRC="${THEME_DIR%/}/."
case "$THEME_SRC" in
	-*) THEME_SRC="./${THEME_SRC}" ;;
esac

json_escape() {
	printf '%s' "$1" | tr '\n\r\t' '   ' | tr -d '\000-\037' | sed 's/\\/\\\\/g; s/"/\\"/g'
}

display_commands() {
	printf 'docker cp %q %q\n' "$THEME_SRC" "${CONTAINER}:${DEST}"
	printf 'docker exec %q chown -R www-data:www-data %q\n' "$CONTAINER" "$DEST"
	printf 'docker exec %q wp theme activate %q --allow-root\n' "$CONTAINER" "$SLUG"
	printf 'docker exec %q wp cache flush --allow-root\n' "$CONTAINER"
}

if [ "$DRY_RUN" = "true" ]; then
	json_commands=""
	while IFS= read -r cmd; do
		[ -n "$json_commands" ] && json_commands="${json_commands},"
		json_commands="${json_commands}\"$(json_escape "$cmd")\""
	done < <(display_commands)
	printf '{"ok":true,"dryRun":true,"container":"%s","slug":"%s","destination":"%s","commands":[%s]}\n' \
		"$(json_escape "$CONTAINER")" "$SLUG" "$(json_escape "$DEST")" "$json_commands"
	exit 0
fi

run_step() {
	printf '  %s\n' "$*" >&2
	if ! "$@"; then
		printf '{"ok":false,"error":"command failed","command":"%s"}\n' "$(json_escape "$*")"
		exit 1
	fi
}

# --allow-root: WP-CLI refuses to run as root, which is how most Docker
# WordPress images run it. The flag is accepted (and ignored) when it is not
# needed, so it is always passed.
run_step docker cp "$THEME_SRC" "${CONTAINER}:${DEST}"
run_step docker exec "$CONTAINER" chown -R www-data:www-data "$DEST"
run_step docker exec "$CONTAINER" wp theme activate "$SLUG" --allow-root
run_step docker exec "$CONTAINER" wp cache flush --allow-root

printf '{"ok":true,"dryRun":false,"container":"%s","slug":"%s","destination":"%s","url":"http://localhost:8080"}\n' \
	"$CONTAINER" "$SLUG" "$DEST"
