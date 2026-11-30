#!/usr/bin/env python3
"""Extract ONLY the person's own typed prompts from a Claude Code transcript (.jsonl).

Tool results, assistant text, sub-agent turns, hook/system injections, and meta
messages are dropped. The review agent reads this file instead of the raw
transcript, so text that arrived via tool output, web pages, or repo files
(possible prompt injection) never reaches the learning sweep.

Usage: extract-user-turns.py <transcript.jsonl>   (prints plain text to stdout)
"""

import json
import re
import sys

MAX_TURN = 2000
MAX_TOTAL = 60_000
TAG_BLOCK = re.compile(
    r"<(system-reminder|command-[a-z-]+|local-command-[a-z-]+|"
    r"task-notification|user-prompt-submit-hook)>.*?</\1>",
    re.DOTALL,
)


def user_text(msg: dict) -> str:
    content = msg.get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        # A tool_result block means this "user" record is tool output, not the person.
        if any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content):
            return ""
        return "\n".join(
            b.get("text", "")
            for b in content
            if isinstance(b, dict) and b.get("type") == "text"
        )
    return ""


def main() -> int:
    if len(sys.argv) != 2:
        return 2
    out, total = [], 0
    try:
        fh = open(sys.argv[1], encoding="utf-8", errors="replace")  # noqa: SIM115
    except OSError:
        return 1
    with fh:
        for line in fh:
            try:
                rec = json.loads(line)
            except ValueError:
                continue
            if not isinstance(rec, dict) or rec.get("type") != "user":
                continue
            if (
                rec.get("isMeta")
                or rec.get("isSidechain")
                or rec.get("toolUseResult") is not None
            ):
                continue
            msg = rec.get("message")
            if not isinstance(msg, dict) or msg.get("role") != "user":
                continue
            text = TAG_BLOCK.sub("", user_text(msg)).strip()
            if not text or text.startswith("[Request interrupted"):
                continue
            text = text[:MAX_TURN]
            total += len(text)
            if total > MAX_TOTAL:
                break
            out.append(f"--- user turn ---\n{text}\n")
    sys.stdout.write("\n".join(out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
