import type { Register } from 'claude-code'

// FNV-1a: tiny, stable across machines and sessions.
export const hashHost = (host: string): number => {
  let h = 0x811c9dc5
  for (let i = 0; i < host.length; i++) {
    h ^= host.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

const hslToRgb = (h: number, s: number, l: number): [number, number, number] => {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return [f(0), f(8), f(4)].map(v => Math.round(v * 255)) as [number, number, number]
}

const isHex = (v: string | undefined): v is string => !!v && /^#[0-9a-f]{6}$/i.test(v)

// The `overrides` option: comma-separated `host=#bg` or `host=#bg:#fg` (fg defaults to black).
// Keys are lowercase short hostnames.
export const parseOverrides = (raw: string): Record<string, { bg: string; fg: string }> => {
  const out: Record<string, { bg: string; fg: string }> = {}
  for (const entry of raw.split(',')) {
    const [name, colors] = entry.split('=').map(part => part.trim())
    const [bg, fg = '#000000'] = (colors ?? '').split(':').map(part => part.trim())
    if (name && isHex(bg) && isHex(fg)) {
      out[name.toLowerCase()] = { bg, fg }
    }
  }
  return out
}

// Same hostname, same color, everywhere: hue from the hash. Lightness is fixed low so
// white text always clears WCAG AAA (7:1) against every hue.
export const stripeColors = (
  host: string,
  overrides: Record<string, { bg: string; fg: string }> = {},
): { bg: string; fg: string } => {
  const hue = hashHost(host) % 360
  const override = overrides[host.toLowerCase()]
  if (override) {
    return override
  }
  const [r, g, b] = hslToRgb(hue, 0.7, 0.21)
  const hex = (n: number) => n.toString(16).padStart(2, '0')
  return { bg: `#${hex(r)}${hex(g)}${hex(b)}`, fg: '#ffffff' }
}

export const register: Register = (on, options) => {
  const overrides = parseOverrides(String(options?.overrides ?? ''))
  let host: string | null = null

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    if (host === null) {
      // Short name: stays stable when the network suffix (.local, .lan) changes.
      const { exitCode, stdout } = await $.process.run(['hostname', '-s'])
      host = exitCode === 0 && stdout.trim() ? stdout.trim() : 'unknown-host'
    }

    const { bg, fg } = stripeColors(host, overrides)
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box width="100%" justifyContent="center" backgroundColor={bg}>
        <Text bold color={fg} backgroundColor={bg}>
          {host}
        </Text>
      </Box>
    )
  })
}
