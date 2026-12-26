// What is in the station itself: the radio, the generator, the horn.
import { generator, hornReady } from '../harbour/generator.mjs'
import { GENERATOR } from '../harbour/rules.mjs'
import { clock } from './page.mjs'

/** Rows at the bottom that the generator and the horn take, with a blank one above them. */
export const MACHINES = 5

function hornOf({ world, pending }) {
  if (pending.horn) return 'HORN SOUNDS WHEN THE SWEEP ENDS'
  return hornReady(world) ? 'HORN READY' : `HORN WAITS FOR LESS THAN ${GENERATOR.ready} %`
}

/** From row `top` to the one before `bottom`. The radio gets what the machines leave, and shows its latest lines. */
export function drawStation(page, view, { top, bottom, left, width }) {
  const { world, radio } = view
  radio.lines.slice(top - bottom + MACHINES).forEach(({ sweep, text }, index) => page.put(top + index, left, `${clock(sweep)} ${text}`))

  const percent = generator(world)
  const bar = '='.repeat(Math.round((percent / 100) * (width - 2)))
  page.put(bottom - 4, left, `GENERATOR ${String(percent).padStart(3)} %`)
  page.put(bottom - 3, left, `[${bar.padEnd(width - 2)}]`)
  page.put(bottom - 1, left, hornOf(view))
}
