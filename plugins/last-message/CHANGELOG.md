# Changelog

## [0.1.2] — 2026-11-30

### Security
- `hooks/register.tsx`: the displayed last message is now stripped of C0/C1 control characters and capped at 300 characters before rendering, preventing terminal escape injection from pasted text.

## [0.1.1] — 2026-10-07
Fix: only the person's own prompts (`composer`, `bridge`) are recorded. Background-task notifications, peer-session messages and scheduled triggers no longer replace the last message.

## [0.1.0] — 2026-10-07
Initial release. Shows your last submitted message, highlighted, just above the prompt input.
