import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

const last = atom({ plugin: 'last-message', key: 'text' } as const, null)

// Model- and paste-controlled text is shown in the terminal UI: drop C0/C1
// control characters (ESC, OSC 52/8 sequences, etc.) and cap the length.
const MAX = 300
const sanitize = (s: string) =>
  s
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX)

export const register: Register = on => {
  on('prompt.submit', async ($, e, next) => {
    const text = e.text.trim()
    // Only the person's own prompts: not task notifications, peers or schedules.
    const isPerson = e.origin?.kind === 'composer' || e.origin?.kind === 'bridge'
    if (isPerson && text && !text.startsWith('/')) {
      await update($, last, () => text)
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const text = await read($, last)
    if (text === null || e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box>
        <Text bold color="black" backgroundColor="yellow" wrap="truncate-end">
          {' > '}
          {sanitize(text)}{' '}
        </Text>
      </Box>
    )
  })
}
