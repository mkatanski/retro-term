import type { IParser } from '@xterm/headless'

/** Far more than any screen has, and still done within a frame. */
const MOST_REPEATS = 10_000
/** Scroll up and down, insert and delete lines, tab forward and back, repeat a character. */
const REPEATING = ['S', 'T', 'L', 'M', 'I', 'Z', 'b'] as const

/**
 * xterm runs these sequences as often as they ask, up to 2^31 times. A few bytes in a file or a log could stop
 * the terminal for minutes, so an absurd count is not obeyed at all (NFR-09).
 */
export function limitRepeats(parser: IParser): void {
  for (const final of REPEATING) {
    parser.registerCsiHandler({ final }, ([count]) => typeof count === 'number' && count > MOST_REPEATS)
  }
}
