# How Claude Code resolves a context window

Verified against Claude Code **v2.1.336** (the bundled JavaScript in
`~/.local/share/claude/versions/2.1.336`) and the docs section
<https://code.claude.com/docs/en/model-config#correct-the-window-for-a-gateway-or-custom-model-id>.
Claude Code changes often; re-check the binary or the docs after a major upgrade.

## Precedence, in order

Let `MAX = CLAUDE_CODE_MAX_CONTEXT_TOKENS`, `NO_1M = CLAUDE_CODE_DISABLE_1M_CONTEXT`,
and `NO_COMPACT = DISABLE_COMPACT`.

1. **`NO_COMPACT=1` and `MAX` is a positive integer** → `MAX` wins, for *any* model.
   This is the escape hatch for catalog models.
2. **The id resolves to a model in this version's catalog** (directly, via alias, or via
   an override) → the catalog window wins. `MAX` is ignored unless step 1 applies.
   A `claude-` prefix is a decent heuristic but not the rule: an unknown `claude-…` id
   is still unknown.
3. **The id contains `[1m]` (case-insensitive) and 1M is not disabled** → the window is
   at least 1,000,000. `MAX` can raise it further but cannot lower it. Set
   `NO_1M=1` to leave this path.
4. **The id is unknown** → `MAX` if it is a positive integer; otherwise **1,000,000**
   normally, or **200,000** when `NO_1M` is set.
5. **A known id with no catalog window** → **200,000**.

Consequences worth remembering:

- For an unknown/gateway id (the usual Ollama or proxy case), writing `MAX` is enough.
- For a catalog Claude id, writing `MAX` alone does nothing. `--disable-compact` (step 1)
  makes it apply, at the cost of turning auto-compaction off.
- For an id ending in `[1m]`, lower values need `--disable-1m` as well.

`MAX` has no upper clamp: Claude Code believes whatever positive integer you give it.
It is parsed as an integer (`128k` is not accepted).

## Defaults

| Constant | Value |
|---|---|
| Unknown-model window | 1,000,000 |
| Unknown-model window, 1M disabled | 200,000 |
| Known-model fallback window | 200,000 |
| Default max output tokens, unknown ids | 32,000 |
| Minimum auto-compact window | 100,000 |
| Maximum auto-compact window | 1,000,000 |

## The auto-compact threshold is separate

`CLAUDE_CODE_AUTO_COMPACT_WINDOW` controls *when* compaction fires, not what window
Claude Code believes. In this build it accepts a size (`200k`, `200000`) and is:

- clamped to the context window;
- required to be at least 100,000 (below that, Claude Code warns and uses 100,000);
- capped at 1,000,000;
- given precedence over a per-model setting value, which in turn precedes the default.

Setting it does **not** fix a wrong `/context` total; setting `MAX` does not change
when compaction fires. Use both when the real window and the desired compaction point
differ.

In-session: `/autocompact`. On the command line: `claude --autocompact <auto|tokens>`
(also at least 100k).

## Related variables

| Variable | Effect |
|---|---|
| `CLAUDE_CODE_MAX_CONTEXT_TOKENS` | The window Claude Code believes for the active model. |
| `CLAUDE_CODE_AUTO_COMPACT_WINDOW` | Auto-compact trigger, clamped to the window. |
| `CLAUDE_CODE_DISABLE_1M_CONTEXT` | Drops the 1M and `[1m]` paths; model-wide, not per-id. |
| `DISABLE_COMPACT` | Disables auto-compaction and lets `MAX` win for catalog models. |
| `CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT` | Restores the old wait-for-the-API behaviour for unknown models instead of enforcing the assumed window. |
| `CLAUDE_CODE_MAX_OUTPUT_TOKENS` | Output cap; defaults to 32,000 for unknown ids. |

## Where settings live

- Project: `./.claude/settings.local.json`
- User: `~/.claude/settings.json`
- Values go under the top-level `"env"` object and **must be strings**; Claude Code
  validates non-string values and rejects them.
- Env vars are read at process start, so a running session never picks up a change.

## Verifying a change

1. Restart Claude Code with the model.
2. Run `/context`; the denominator is the **auto-compact window** when one is set,
   otherwise the declared window. A declared 1M with compaction at 400k displays as
   `used / 400k`; that is correct, not a failure to apply the 1M.
3. With `MAX` correctly set for an unknown id, the "doesn't recognize the model …
   assumes a context window of N tokens" notice no longer appears.

A one-shot headless session can report both values without touching the user's session:

```bash
claude -p 'ok' --model <id> --output-format json   # .modelUsage["<id>"].contextWindow
claude -p '/context' --model <id>                  # "Tokens: used / autocompact-window"
```

A custom endpoint needs the same auth the interactive session uses; local Ollama
accepts a dummy token (`ANTHROPIC_AUTH_TOKEN=ollama`).

The helper can also read the file directly:

```bash
python3 scripts/context_window.py show --settings <path>
```

## Ollama auto-detection

`scripts/context_window.py detect --model <id>` shells out to `ollama show <id>` and
reads two lines from the two-column output:

- `context length` — the architecture maximum in the Model block.
- `num_ctx` — the runtime parameter, when the model sets one.

`num_ctx` wins when nonzero, matching what Ollama actually serves at runtime; otherwise
`context length` is used. Parsing is scoped to the Model and Parameters sections and
stops at License, since license text is arbitrary and can contain lookalike lines.
Every failure mode — binary missing or not a file, nonzero exit, 30s timeout, a
flag-like model id, or neither value present — is a usage error that tells the caller
to pass an explicit `--tokens` value. There is no guessed fallback. `set` without
`--tokens` calls the same detector.

Verified against Ollama 0.40.x: a model reporting only `context length 262144` detects
262144, and a model reporting `context length 262144` alongside `num_ctx 2048` detects
2048.

## Model-override machinery (not used by this skill)

Managed/enterprise settings expose `modelOverrides`, `availableModels`, and model-picker
`behavesAs` mappings. These are for organizations mapping provider ids to known models;
they are not the user-facing path for declaring a window and are out of scope here.
