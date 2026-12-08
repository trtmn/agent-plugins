#!/usr/bin/env python3
"""Declare a model's real context window to Claude Code.

Claude Code infers a context window per model id. For gateway/custom ids it
guesses (1,000,000 by default; 200,000 if 1M is disabled), which makes
auto-compact and the status line wrong. This script writes the documented
override into a settings file:

  CLAUDE_CODE_MAX_CONTEXT_TOKENS   integer, the window Claude Code should believe
  CLAUDE_CODE_AUTO_COMPACT_WINDOW  optional, when to compact (min 100,000)
  CLAUDE_CODE_DISABLE_1M_CONTEXT   needed to lower a model id carrying [1m]
  DISABLE_COMPACT                  needed for ids that resolve to catalog models

Values go in settings.json's "env" object and must be strings; Claude Code
reads them at process start, so a restart is required.

Exit codes: 0 ok, 2 usage/validation, 3 unreadable or invalid settings file.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

MAX_KEY = "CLAUDE_CODE_MAX_CONTEXT_TOKENS"
AUTOCOMPACT_KEY = "CLAUDE_CODE_AUTO_COMPACT_WINDOW"
DISABLE_1M_KEY = "CLAUDE_CODE_DISABLE_1M_CONTEXT"
DISABLE_COMPACT_KEY = "DISABLE_COMPACT"

AUTOCOMPACT_MIN = 100_000
AUTOCOMPACT_MAX = 1_000_000
SMALL_WINDOW = 32_000
ABSURD_WINDOW = 10_000_000
OLLAMA_TIMEOUT = 30


class UsageError(Exception):
    pass


class SettingsError(Exception):
    pass


# ---------------------------------------------------------------------------
# settings file handling
# ---------------------------------------------------------------------------
def resolve_settings(args) -> tuple[Path, str]:
    if args.settings:
        if args.scope:
            raise UsageError("Use either --settings or --scope, not both.")
        return Path(args.settings).expanduser(), "custom"
    scope = args.scope or "project"
    if scope == "user":
        return Path.home() / ".claude" / "settings.json", "user"
    return Path.cwd() / ".claude" / "settings.local.json", "project"


def load_settings(path: Path) -> dict:
    if not path.exists():
        return {}
    try:
        raw = path.read_text()
    except OSError as exc:
        raise SettingsError(f"Cannot read {path}: {exc}") from exc
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise SettingsError(
            f"Refusing to modify {path}: it is not valid JSON ({exc})."
        ) from exc
    if not isinstance(data, dict):
        raise SettingsError(f"Refusing to modify {path}: top level is not an object.")
    env = data.get("env")
    if env is not None and not isinstance(env, dict):
        raise SettingsError(
            f"Refusing to modify {path}: its \"env\" value is not an object."
        )
    return data


def write_settings(path: Path, data: dict, scope: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    existing_mode = None
    if path.exists():
        existing_mode = path.stat().st_mode & 0o777
        shutil.copyfile(path, Path(str(path) + ".bak"))
    fd, tmp_name = tempfile.mkstemp(dir=str(path.parent), prefix=".settings-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w") as tmp:
            json.dump(data, tmp, indent=2)
            tmp.write("\n")
        mode = existing_mode if existing_mode is not None else (0o600 if scope == "user" else 0o644)
        os.chmod(tmp_name, mode)
        os.replace(tmp_name, path)
    except BaseException:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def env_of(data: dict) -> dict:
    env = data.setdefault("env", {})
    if not isinstance(env, dict):  # guarded in load_settings, kept for safety
        raise SettingsError('settings "env" is not an object.')
    return env


# ---------------------------------------------------------------------------
# parsing / validation
# ---------------------------------------------------------------------------
def parse_tokens(value: str) -> int:
    text = value.strip()
    if not re.fullmatch(r"\d+", text):
        raise UsageError(
            f"--tokens must be a positive integer with no suffix (got {value!r}); "
            "Claude Code parses CLAUDE_CODE_MAX_CONTEXT_TOKENS as an int."
        )
    tokens = int(text)
    if tokens <= 0:
        raise UsageError(f"--tokens must be a positive integer (got {value!r}).")
    return tokens


def parse_autocompact(value: str) -> int | None:
    text = value.strip().lower()
    if text == "auto":
        return None
    match = re.fullmatch(r"(\d+)([km]?)", text)
    if not match:
        raise UsageError(
            f"--autocompact must be 'auto', an integer, or a size like 200k (got {value!r})."
        )
    number = int(match.group(1))
    suffix = match.group(2)
    tokens = number * {"": 1, "k": 1_000, "m": 1_000_000}[suffix]
    if tokens < AUTOCOMPACT_MIN:
        raise UsageError(
            f"--autocompact must be at least {AUTOCOMPACT_MIN} tokens "
            f"({AUTOCOMPACT_MIN}); got {value!r}."
        )
    if tokens > AUTOCOMPACT_MAX:
        raise UsageError(
            f"--autocompact is capped at {AUTOCOMPACT_MAX} tokens; got {value!r}."
        )
    return tokens


# ---------------------------------------------------------------------------
# Ollama auto-detection
# ---------------------------------------------------------------------------
SECTION_HEADER = re.compile(r"^  (\S.*?)\s*$")


def parse_ollama_show(text: str) -> dict | None:
    """Extract the served window from `ollama show <model>` output.

    `context length` is the architecture maximum; `num_ctx` is what Ollama
    actually serves at runtime. Prefer num_ctx when the model sets it.

    Parsing is scoped to the Model and Parameters sections and stops at
    License, because a model's license text is arbitrary and can contain
    lookalike lines.
    """
    context_length = None
    num_ctx = None
    section = None
    for line in text.splitlines():
        header = SECTION_HEADER.match(line)
        if header:
            section = header.group(1).lower()
            if section == "license":
                break
            continue
        if section == "model":
            match = re.match(r"^\s*context length\s+(\d+)\s*$", line)
            if match:
                context_length = int(match.group(1))
        elif section == "parameters":
            match = re.match(r"^\s*num_ctx\s+(\d+)\s*$", line)
            if match:
                num_ctx = int(match.group(1))
    if num_ctx:
        return {
            "tokens": num_ctx,
            "source": "num_ctx",
            "context_length": context_length,
            "num_ctx": num_ctx,
        }
    if context_length:
        return {
            "tokens": context_length,
            "source": "context length",
            "context_length": context_length,
            "num_ctx": None,
        }
    return None


def detect_ollama_window(model: str, ollama_bin: str | None) -> dict:
    if not model:
        raise UsageError(
            "--model <ollama-model> is required to detect a context window."
        )
    if model.startswith("-"):
        raise UsageError(
            f"Refusing model id {model!r}: a leading '-' would be parsed as an "
            "ollama flag rather than a model name."
        )
    binary = ollama_bin or shutil.which("ollama")
    if not binary:
        raise UsageError(
            "ollama was not found on PATH. Install Ollama, pass --ollama-bin, "
            "or give the real window explicitly with --tokens."
        )
    if ollama_bin:
        path = Path(binary).expanduser()
        if not path.is_file():
            raise UsageError(
                f"--ollama-bin {binary!r} is not a file. Fix the path, or give "
                "the real window explicitly with --tokens."
            )
        binary = str(path)
    try:
        proc = subprocess.run(
            [binary, "show", model],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=OLLAMA_TIMEOUT,
        )
    except OSError as exc:
        raise UsageError(
            f"Could not run {binary!r}: {exc}. Fix --ollama-bin, or give the "
            "real window explicitly with --tokens."
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise UsageError(
            f"`ollama show {model}` timed out after {OLLAMA_TIMEOUT}s. If this "
            "is not an Ollama model, give the real window with --tokens."
        ) from exc
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout).strip()
        suffix = f": {detail}" if detail else f" (exit {proc.returncode})."
        raise UsageError(
            f"`ollama show {model}` failed{suffix} If this is not an Ollama "
            "model, give the real window with --tokens."
        )
    parsed = parse_ollama_show(proc.stdout)
    if parsed is None:
        raise UsageError(
            f"Could not find a context window in `ollama show {model}` output. "
            "Give the real window explicitly with --tokens."
        )
    parsed["ollama_bin"] = binary
    return parsed


# ---------------------------------------------------------------------------
# warnings
# ---------------------------------------------------------------------------
def build_warnings(model: str, tokens: int | None, autocompact: int | None,
                   disable_1m: bool, disable_compact: bool) -> list[str]:
    warnings = [
        f"{MAX_KEY} is process-wide, not keyed by model id: it applies to whatever "
        "model this session actually calls, including subagents.",
        "Settings env vars are read at process start; restart Claude Code (or open a "
        "new session) before the new window takes effect.",
    ]
    if model and "[1m]" in model.lower() and not disable_1m:
        if tokens is None or tokens < 1_000_000:
            warnings.append(
                f"Model id {model!r} contains [1m]: Claude Code assumes at least "
                "1,000,000 tokens and ignores CLAUDE_CODE_MAX_CONTEXT_TOKENS unless "
                "CLAUDE_CODE_DISABLE_1M_CONTEXT=1 is also set (pass --disable-1m)."
            )
    if disable_1m:
        warnings.append(
            f"{DISABLE_1M_KEY}=1 affects every model in this session, not just {model!r}."
        )
    if model and model.lower().startswith("claude-"):
        suffix = "" if disable_compact else (
            " unless DISABLE_COMPACT=1 is also set (pass --disable-compact)"
        )
        warnings.append(
            f"If {model!r} resolves to a model in Claude Code's catalog, that "
            "catalog window wins and CLAUDE_CODE_MAX_CONTEXT_TOKENS is ignored"
            f"{suffix}. Confirm with /context after restarting."
        )
    if disable_compact:
        warnings.append(
            "DISABLE_COMPACT=1 turns off auto-compaction; a long session can hit the "
            "context limit instead of compacting."
        )
    if tokens is not None:
        if tokens < SMALL_WINDOW:
            warnings.append(
                f"{tokens} tokens is unusually small; double-check the model's real "
                "context length before relying on it."
            )
        if tokens > ABSURD_WINDOW:
            warnings.append(
                f"{tokens} tokens is implausibly large; Claude Code will believe it."
            )
        if autocompact is not None and autocompact > tokens:
            warnings.append(
                "The auto-compact window is larger than the declared context window "
                "and will be clamped to it."
            )
    return warnings


# ---------------------------------------------------------------------------
# commands
# ---------------------------------------------------------------------------
def cmd_set(args) -> int:
    path, scope = resolve_settings(args)
    detection = None
    if args.tokens is None:
        detection = detect_ollama_window(args.model, args.ollama_bin)
        tokens = detection["tokens"]
        tokens_source = f"ollama:{detection['source']}"
    else:
        tokens = parse_tokens(args.tokens)
        tokens_source = "explicit"
    autocompact_given = args.autocompact is not None
    autocompact = parse_autocompact(args.autocompact) if autocompact_given else None
    data = load_settings(path)
    env = env_of(data)

    previous = {
        MAX_KEY: env.get(MAX_KEY),
        AUTOCOMPACT_KEY: env.get(AUTOCOMPACT_KEY),
        DISABLE_1M_KEY: env.get(DISABLE_1M_KEY),
        DISABLE_COMPACT_KEY: env.get(DISABLE_COMPACT_KEY),
    }

    env[MAX_KEY] = str(tokens)
    if autocompact_given:
        if autocompact is None:
            env.pop(AUTOCOMPACT_KEY, None)
        else:
            env[AUTOCOMPACT_KEY] = str(autocompact)
    if args.disable_1m:
        env[DISABLE_1M_KEY] = "1"
    if args.disable_compact:
        env[DISABLE_COMPACT_KEY] = "1"

    changed = any(env.get(k) != v for k, v in previous.items())
    warnings = build_warnings(
        args.model, tokens, autocompact, args.disable_1m, args.disable_compact
    )

    if changed and not args.dry_run:
        write_settings(path, data, scope)

    result = {
        "command": "set",
        "settings_path": str(path),
        "scope": scope,
        "model": args.model,
        "changed": changed,
        "dry_run": bool(args.dry_run),
        "exists": path.exists(),
        "previous": previous,
        "values": current_values(env),
        "tokens": tokens,
        "tokens_source": tokens_source,
        "detection": detection,
        "warnings": warnings,
    }
    emit(args, result)
    if not args.json:
        print_change(result)
    return 0


def cmd_unset(args) -> int:
    path, scope = resolve_settings(args)
    data = load_settings(path)
    env = env_of(data)
    previous = env.get(MAX_KEY)
    changed = MAX_KEY in env
    if changed and not args.dry_run:
        del env[MAX_KEY]
        write_settings(path, data, scope)
    result = {
        "command": "unset",
        "settings_path": str(path),
        "scope": scope,
        "model": args.model,
        "changed": changed,
        "dry_run": bool(args.dry_run),
        "exists": path.exists(),
        "previous": {MAX_KEY: previous},
        "values": current_values(env),
        "warnings": [
            "Restart Claude Code for the change to take effect.",
        ],
    }
    emit(args, result)
    if not args.json:
        if changed:
            print(f"{'Would remove' if args.dry_run else 'Removed'} {MAX_KEY} from {path}")
        else:
            print(f"{MAX_KEY} is not set in {path}; nothing to do.")
    return 0


def cmd_show(args) -> int:
    path, scope = resolve_settings(args)
    data = load_settings(path)
    env = env_of(data)
    warnings = build_warnings(args.model or "", None, None, False, False)
    result = {
        "command": "show",
        "settings_path": str(path),
        "scope": scope,
        "model": args.model,
        "changed": False,
        "dry_run": False,
        "exists": path.exists(),
        "previous": {},
        "values": current_values(env),
        "warnings": warnings,
    }
    emit(args, result)
    if not args.json:
        state = "" if path.exists() else " (not found)"
        print(f"Settings: {path}{state}")
        for key, value in current_values(env).items():
            print(f"  {key}: {value if value is not None else '(unset)'}")
    return 0


def cmd_detect(args) -> int:
    detection = detect_ollama_window(args.model, args.ollama_bin)
    result = {
        "command": "detect",
        "model": args.model,
        "ollama_bin": detection["ollama_bin"],
        "tokens": detection["tokens"],
        "source": detection["source"],
        "context_length": detection["context_length"],
        "num_ctx": detection["num_ctx"],
    }
    emit(args, result)
    if not args.json:
        print(f"{args.model}: {detection['tokens']} tokens "
              f"(from {detection['source']})")
        if detection["num_ctx"] is not None and \
                detection["context_length"] is not None:
            print(f"  context length {detection['context_length']}, "
                  f"num_ctx {detection['num_ctx']}")
    return 0


def current_values(env: dict) -> dict:
    return {key: env.get(key) for key in (
        MAX_KEY, AUTOCOMPACT_KEY, DISABLE_1M_KEY, DISABLE_COMPACT_KEY
    )}


def emit(args, result: dict) -> None:
    if args.json:
        print(json.dumps(result, indent=2))


def print_change(result: dict) -> None:
    verb = "Would update" if result["dry_run"] else "Updated"
    if not result["changed"]:
        print(f"{MAX_KEY} is already set to {result['values'][MAX_KEY]} "
              f"in {result['settings_path']}.")
    else:
        print(f"{verb} {result['settings_path']}:")
        old = result["previous"][MAX_KEY]
        print(f"  {MAX_KEY}: {old if old is not None else '(unset)'} -> "
              f"{result['values'][MAX_KEY]}")
        for key in (AUTOCOMPACT_KEY, DISABLE_1M_KEY, DISABLE_COMPACT_KEY):
            new = result["values"][key]
            if new is not None:
                print(f"  {key}: {new}")
    source = result.get("tokens_source") or ""
    if source.startswith("ollama:"):
        print(f"  window auto-detected from `ollama show {result['model']}` "
              f"({source.split(':', 1)[1]})")
    if result["warnings"]:
        print("Warnings:")
        for warning in result["warnings"]:
            print(f"  - {warning}")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def add_common(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--json", action="store_true", help="emit machine-readable JSON")
    parser.add_argument("--model", default="",
                        help="model id this window is for (used for warnings)")
    parser.add_argument("--settings", help="explicit settings file to edit")
    parser.add_argument("--scope", choices=("project", "user"),
                        help="project = ./.claude/settings.local.json (default); "
                             "user = ~/.claude/settings.json")
    parser.add_argument("--ollama-bin",
                        help="path to the ollama binary for auto-detection "
                             "(default: first `ollama` on PATH)")
    parser.add_argument("--dry-run", action="store_true", help="report without writing")


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(
        description="Declare a model's real context window to Claude Code."
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_set = sub.add_parser("set", help="set the context window for a model")
    add_common(p_set)
    p_set.add_argument("--tokens",
                       help="real context window in tokens, integer only "
                            "(e.g. 131072); omit to auto-detect an Ollama model "
                            "via `ollama show`")
    p_set.add_argument("--autocompact", nargs="?", const="auto",
                       help="auto-compact size: auto, integer, or 200k; minimum 100000")
    p_set.add_argument("--disable-1m", action="store_true",
                       help="also set CLAUDE_CODE_DISABLE_1M_CONTEXT=1 (needed for [1m] ids)")
    p_set.add_argument("--disable-compact", action="store_true",
                       help="also set DISABLE_COMPACT=1 (needed for catalog model ids)")

    p_unset = sub.add_parser("unset", help="remove the context window override")
    add_common(p_unset)

    p_show = sub.add_parser("show", help="show the configured values")
    add_common(p_show)

    p_detect = sub.add_parser(
        "detect",
        help="read an Ollama model's real window from `ollama show`",
    )
    p_detect.add_argument("--json", action="store_true",
                          help="emit machine-readable JSON")
    p_detect.add_argument("--model", required=True,
                          help="Ollama model id (e.g. llama3.3:70b)")
    p_detect.add_argument("--ollama-bin",
                          help="path to the ollama binary "
                               "(default: first `ollama` on PATH)")

    args = parser.parse_args(argv)
    try:
        return {
            "set": cmd_set,
            "unset": cmd_unset,
            "show": cmd_show,
            "detect": cmd_detect,
        }[args.command](args)
    except UsageError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    except SettingsError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 3


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
