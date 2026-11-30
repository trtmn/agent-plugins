#!/bin/bash
set -euo pipefail
# Run cowsay with custom text. Usage: cowsay.sh "message"
# Uses a pinned uvx cowsay so the package runs without installing or conflicting with a local cowsay/ dir.
# The message is passed as a single quoted argv element via --text=VALUE, so it is never
# interpreted by a shell and a leading "-" cannot be mistaken for an option.
MSG="${1:-Hello!}"
exec uvx cowsay@6.1 "--text=$MSG"
