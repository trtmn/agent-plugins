---
name: context-window
description: Set or fix the context window Claude Code assumes for a model, including gateway, proxy, Ollama, LM Studio, and custom ANTHROPIC_BASE_URL model ids (CLAUDE_CODE_MAX_CONTEXT_TOKENS). Use this whenever the context window looks wrong — the status line or /context claims 1M tokens for a 128k model, auto-compact fires far too early or too late, Claude Code warns that it doesn't recognize a model, or the user asks to adjust, override, declare, or correct a model's context size, context length, token window, token limit, or auto-compact threshold. Trigger even when the user doesn't name the env var, e.g. "the model only has 128k", "it thinks the window is a million", "compaction triggers at the wrong point", "make Claude Code use the real context size for this model", or "configure the window for this Ollama/gateway model".
allowed-tools:
  - Bash(ollama:*)
  - Bash(python3:*)
  - Bash(claude -p:*)
---

# Adjust the context window for a model

Claude Code infers a context window from the model id. For ids it does not know —
gateway models, proxies, Ollama/LM Studio models, custom `ANTHROPIC_BASE_URL` targets —
it falls back to a guess: **1,000,000 tokens** by default, or **200,000** when 1M is
disabled. When the guess is wrong, `/context` and the status line report a bogus total
and auto-compact fires at the wrong point.

The override is the documented `CLAUDE_CODE_MAX_CONTEXT_TOKENS` env var, written into a
settings file's `"env"` object. Two properties drive everything below:

- It is **process-wide, not keyed by model id**. It applies to whichever model the
  session actually calls.
- It is read **at process start**. The change never affects the session that wrote it.

Full resolution rules and the evidence behind them: `references/resolution.md`.

## 1. Get the real window — never guess

Use the number the provider actually serves:

- **Ollama:** let the script read it — `detect --model <model>` runs `ollama show`,
  prefers `num_ctx` (the effective runtime window) over `context length`, and prints
  the number. Pass `--ollama-bin <path>` when `ollama` is not on `PATH`. It errors
  rather than guessing when neither value is present.
- **Ollama without the script:** `ollama show <model>`; the `context length` line is
  the architecture maximum, while the `num_ctx` parameter is what Ollama actually
  serves at runtime. Prefer `num_ctx` when present.
- **Gateway / proxy / hosted model:** use the provider's documented context length.
  If the gateway exposes a models endpoint, read it from there.
- **A Claude model id:** do not set this variable at all unless the user explicitly
  wants to override the catalog (see step 4).

If you cannot establish the real number, ask the user. Do not invent one. Too large a
window means compaction never fires and requests fail at the provider; too small throws
away context the model can actually use.

## 2. Choose the settings file

| Where | Command | When |
|---|---|---|
| This project (default) | *(no flag)* | Local work; `./.claude/settings.local.json` |
| All projects | `--scope user` | A machine-wide default (`~/.claude/settings.json`) |

Default to the project file. Reach for `--scope user` only when the user wants this
everywhere. `--settings <path>` targets an exact file instead.

## 3. Write it

Path note: the commands below resolve the script through
`${CLAUDE_PLUGIN_ROOT}`, which is set by Claude Code inside a live session and
points at the plugin root. If you are running outside a plugin-install context
(for example, a bare `skills.sh` checkout), substitute that directory instead.

```bash
# explicit number
python3 ${CLAUDE_PLUGIN_ROOT}/skills/context-window/scripts/context_window.py set \
  --model '<model-id>' --tokens 131072

# Ollama: omit --tokens and let the script read it from `ollama show`
python3 ${CLAUDE_PLUGIN_ROOT}/skills/context-window/scripts/context_window.py set \
  --model 'gemma4:12b'
```

- `--tokens` is a **plain integer**; `128k` is rejected because Claude Code parses this
  variable as an int. Omit it to auto-detect an Ollama model; `--ollama-bin <path>`
  overrides the binary lookup. Detection failures exit non-zero and tell you to pass
  `--tokens` — never fall back to a guess.
- Add `--dry-run --json` first when the user wants to preview the change.
- The output records `tokens_source` (`explicit` or `ollama:<field>`) so you can tell
  which path supplied the number.
- The script is idempotent, preserves every unrelated setting, refuses to touch a file
  that is not valid JSON, writes atomically, and keeps the previous version beside the
  file as `<settings>.bak`.

If the model id contains `[1m]` or looks like a Claude catalog model, the script prints
the relevant caveat — act on it per step 4.

## 4. Add a companion flag only when it applies

| Situation | Flag | Why |
|---|---|---|
| Id contains `[1m]` (any casing) and the real window is under 1M | `--disable-1m` | A `[1m]` id forces a ≥1M window; `CLAUDE_CODE_DISABLE_1M_CONTEXT=1` is the only way to lower it. |
| The id resolves to a model in Claude Code's catalog (`claude-…`) | `--disable-compact` | The catalog window wins; the env var is honoured only when `DISABLE_COMPACT=1`. |
| Anything else | *(nothing)* | The env var applies directly. |

Both flags are session-wide and have side effects: `--disable-1m` also drops 1M for
other models in the session, and `--disable-compact` turns auto-compaction off
entirely. Prefer changing the model id or accepting the catalog window over reaching
for `--disable-compact`; only use it on explicit request.

## 5. Verify, then restart

The setting is read at process start, so the running session cannot see it. Confirm it
without disturbing the user's session:

```bash
# the window Claude Code believes
claude -p 'ok' --model '<id>' --output-format json
# -> .modelUsage["<id>"].contextWindow

# the session budget and compaction threshold
claude -p '/context' --model '<id>'
# -> "Tokens: used / window"
```

When an auto-compact window is configured, the `/context` **denominator is the
auto-compact window, not the declared context window**. A declared 1M with compaction
at 400k correctly shows `/400k`; the 1M is still visible as `contextWindow` in the JSON.
Do not "fix" that mismatch.

The headless child needs the same endpoint and auth as the user's session. For a local
Ollama endpoint, prefix with `ANTHROPIC_AUTH_TOKEN=ollama`; otherwise it fails with
"Not logged in" before reporting anything.

Then tell the user plainly that a restart is required for their own session. After
restarting, `/context` should show the auto-compact denominator (or the declared window
when none is configured), and the "doesn't recognize the model … assumes a context
window of N tokens" notice should be gone.

To inspect the file without starting a session:

```bash
python3 ${CLAUDE_PLUGIN_ROOT}/skills/context-window/scripts/context_window.py show --settings <path>
```

To read an Ollama model's real window (prefers `num_ctx` over `context length`):

```bash
python3 ${CLAUDE_PLUGIN_ROOT}/skills/context-window/scripts/context_window.py detect \
  --model '<id>' [--json] [--ollama-bin <path>]
```

## Change or remove it

```bash
# change the window
python3 ${CLAUDE_PLUGIN_ROOT}/skills/context-window/scripts/context_window.py set \
  --model '<id>' --tokens 200000

# remove the override
python3 ${CLAUDE_PLUGIN_ROOT}/skills/context-window/scripts/context_window.py unset \
  --model '<id>'
```

`unset` removes only `CLAUDE_CODE_MAX_CONTEXT_TOKENS`. Companion flags are left in
place; pass them as `set` flags again, or remove them deliberately.

## Optional companion knob: when to compact

The declared window and the compaction threshold are separate. To compact earlier than
the real window (useful for a model that degrades well before its limit):

```bash
python3 ${CLAUDE_PLUGIN_ROOT}/skills/context-window/scripts/context_window.py set \
  --model '<id>' --tokens 131072 --autocompact 200k
```

`--autocompact` accepts `auto`, a plain integer, or a `200k`-style size; the minimum is
100,000 and it is clamped to the declared window. `--autocompact auto` removes the
override. The in-session equivalent is `/autocompact`; the CLI equivalent is
`claude --autocompact <auto|tokens>`.

## Do not

- Do not set a token count you have not confirmed. This is the one place guessing
  causes real breakage.
- Do not claim the setting is active now — it is not until restart.
- Do not hand-edit settings JSON when the script covers the change; the script is the
  one that validates and backs up.
- Do not use `--tokens 200k`; the variable takes an integer.
- Do not set a window *larger* than reality to "give the model more room". It will not
  expand the model — it will defeat compaction and cause provider-side failures.
