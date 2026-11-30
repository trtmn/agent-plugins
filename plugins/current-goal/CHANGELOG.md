# Changelog

## [0.1.1] — 2026-11-30

### Security
- `hooks/register.tsx`: the goal text (model-proposed `ProposeGoal.condition` or `/goal` args) is now stripped of C0/C1 control characters (ESC, OSC 52 clipboard writes, OSC 8 hyperlinks, etc.) and capped at 300 characters before it is rendered, preventing terminal escape injection.

## [0.1.0] — 2026-10-07
Initial release. Shows the session's current goal in light blue, under the last-message line above the prompt input. Tracks goals set with `/goal <condition>` or proposed by the model; `/goal clear` (also off, none, reset, stop, cancel) removes it. Goals set before the mod loaded are not visible.
