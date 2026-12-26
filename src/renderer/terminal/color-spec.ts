const SCALED = /^rgb:([\da-f]{1,4})\/([\da-f]{1,4})\/([\da-f]{1,4})$/i
const UPPER_DIGITS = /^#(?:[\da-f]{3}){1,4}$/i

const joined = ([red = 0, green = 0, blue = 0]: readonly number[]): number => (red << 16) | (green << 8) | blue

/** `f`, `ff`, `fff` and `ffff` all mean full light. */
const scaled = (digits: string): number => Math.round((Number.parseInt(digits, 16) / (16 ** digits.length - 1)) * 255)

/** Missing digits are zeros, those beyond 8 bits are dropped. */
const upper = (digits: string): number => Number.parseInt(digits.slice(0, 2).padEnd(2, '0'), 16)

/** 0xRRGGBB of a colour as XParseColor takes it, but without names and other colour spaces; null for anything else (COLOR-07). */
export function parseColorSpec(spec: string): number | null {
  const parts = SCALED.exec(spec)
  if (parts !== null) return joined(parts.slice(1).map(scaled))
  if (!UPPER_DIGITS.test(spec)) return null
  const size = (spec.length - 1) / 3
  return joined([0, 1, 2].map((part) => upper(spec.slice(1 + part * size, 1 + (part + 1) * size))))
}
