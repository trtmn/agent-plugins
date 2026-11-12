#!/usr/bin/env bash
#
# Check the toolchain the theme orchestra needs.
#
# Prints a single JSON object to stdout. Human-readable status goes to stderr.
# Exit 0 when every required tool is present, 1 otherwise.
#
# Why this exists: a missing binary halfway through a build surfaces as a
# confusing "command not found" from a subagent. Naming it up front is cheap.
# This matters more in Claude Desktop, which does not inherit ~/.zshrc.

set -euo pipefail

have() { command -v "$1" >/dev/null 2>&1; }

json_escape() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }

declare -a missing=()
declare -a missing_required=()

probe_required() {
	local name="$1" hint="$2" version=""
	if have "$name"; then
		version="$("$name" --version 2>/dev/null | head -1 | tr -d '\r' || true)"
	else
		missing+=("$name")
		missing_required+=("$name")
		version=""
	fi
	PROBE_NAME="$name"
	PROBE_VERSION="$version"
	PROBE_HINT="$hint"
}

probe_optional() {
	local name="$1" hint="$2" version=""
	if have "$name"; then
		version="$("$name" --version 2>/dev/null | head -1 | tr -d '\r' || true)"
	else
		missing+=("$name")
		version=""
	fi
	PROBE_NAME="$name"
	PROBE_VERSION="$version"
	PROBE_HINT="$hint"
}

entries=""
add_entry() {
	local name="$1" version="$2" hint="$3" required="$4" found="false"
	[ -n "$version" ] && found="true"
	[ "$found" = "false" ] && [ -z "$hint" ] && hint="required"
	local entry
	entry=$(printf '{"name":"%s","found":%s,"version":"%s","install":"%s"}' \
		"$(json_escape "$name")" "$found" "$(json_escape "$version")" "$(json_escape "$hint")")
	if [ -n "$entries" ]; then entries="$entries,"; fi
	entries="$entries$entry"
	printf '  %-14s %s\n' "$name" "${version:-MISSING}" >&2
}

probe_required node "https://nodejs.org/ or: brew install node"
add_entry "$PROBE_NAME" "$PROBE_VERSION" "$PROBE_HINT" true

probe_required php "brew install php"
add_entry "$PROBE_NAME" "$PROBE_VERSION" "$PROBE_HINT" true

probe_required wp "https://wp-cli.org/#installing"
add_entry "$PROBE_NAME" "$PROBE_VERSION" "$PROBE_HINT" true

probe_required agent-browser "npm i -g agent-browser"
add_entry "$PROBE_NAME" "$PROBE_VERSION" "$PROBE_HINT" true

probe_optional docker "https://docs.docker.com/get-docker/ (needed only for local preview)"
add_entry "$PROBE_NAME" "$PROBE_VERSION" "$PROBE_HINT" false

probe_optional npx "ships with node (used for ajv schema validation)"
add_entry "$PROBE_NAME" "$PROBE_VERSION" "$PROBE_HINT" false

ok="true"
[ "${#missing_required[@]}" -gt 0 ] && ok="false"

missing_json=""
for m in "${missing[@]+"${missing[@]}"}"; do
	if [ -n "$missing_json" ]; then missing_json="$missing_json,"; fi
	missing_json="$missing_json\"$(json_escape "$m")\""
done

required_missing_json=""
for m in "${missing_required[@]+"${missing_required[@]}"}"; do
	if [ -n "$required_missing_json" ]; then required_missing_json="$required_missing_json,"; fi
	required_missing_json="$required_missing_json\"$(json_escape "$m")\""
done

if [ "$ok" = "false" ]; then
	printf 'Missing required tools: %s\n' "${missing_required[*]}" >&2
fi

printf '{"ok":%s,"tools":[%s],"missing":[%s],"missingRequired":[%s]}\n' \
	"$ok" "$entries" "$missing_json" "$required_missing_json"

[ "$ok" = "true" ] || exit 1
