// The report at the end of a watch: its numbers, and how close ships came.
import { FAR_APART, RELIEVED } from '../harbour/rules.mjs'
import { tenths } from '../harbour/ways.mjs'
import { clock } from './page.mjs'

const BARS = '▁▂▃▄▅▆▇'
/** Where its first line begins. */
const [TOP, LEFT] = [2, 3]
/** Sweeps that share a bar. */
const TOGETHER = 2
/** Letters that a list of names may have. */
const ROOM = 56
const MORE = ' AND 99 MORE'.length

/** As many names as fit, and how many more there are. */
function list(names) {
  let count = names.length
  while (count > 0 && names.slice(0, count).join(', ').length > ROOM - MORE) count -= 1
  return names.slice(0, count).join(', ') + (count < names.length ? ` AND ${names.length - count} MORE` : '')
}

function barFor(miles) {
  if (miles === Infinity) return ' '
  return BARS[Math.max(0, Math.ceil((1 - miles / FAR_APART) * BARS.length) - 1)]
}

/** The taller a bar, the closer ships came. */
function chart(approaches) {
  let bars = ''
  for (let from = 0; from < approaches.length; from += TOGETHER) bars += barFor(Math.min(...approaches.slice(from, from + TOGETHER)))
  return bars
}

const row = (label, value, more = '') => `${label.padEnd(14)}${String(value).padStart(2)}${more}`

function incidentRow({ sweep, names, aground }) {
  return `   ${clock(sweep)}  ${names.join(' AND ')} ${aground ? 'RAN AGROUND' : 'COLLIDED'}`
}

function closestRow(closest) {
  if (closest === null) return 'CLOSEST        NO TWO SHIPS AT A TIME'
  return `CLOSEST       ${tenths(closest.miles)} MILES   ${closest.names.join(' AND ')}, ${clock(closest.sweep)}`
}

/** Where the bars stand: behind the time, with the free row above them. */
export function placeOfBars({ world: { tally } }) {
  return { col: LEFT + 6, row: TOP + 6 + tally.incidents.length, cols: Math.ceil(tally.approaches.length / TOGETHER), rows: 2 }
}

export function drawReport(page, { world, calm }) {
  const { tally, seed, sweep, over, ships, echo } = world
  const { names, handled, strayed, near, incidents, closest, approaches } = tally
  const lines = [
    row('HANDLED', handled, ` OF ${names.length}`),
    row('STRAYED', strayed.length, `   ${list(strayed)}`),
    row('NEAR MISSES', near),
    // The last sweep may have brought two at once.
    row('INCIDENTS', incidents.length, incidents.length > RELIEVED ? '' : ` OF ${RELIEVED}`),
    ...incidents.map(incidentRow),
    row('HANDED OVER', ships.length, `   ${list(ships.map(({ name }) => name))}`),
    closestRow(closest),
    '',
    `${clock(0)} ${chart(approaches)} ${clock(sweep)}`,
    '      HOW CLOSE SHIPS CAME. THE TALLER, THE CLOSER',
    '',
    ...(echo && echo.from <= sweep ? ['1 CONTACT, NO NAME', ''] : []),
    `SEED ${seed}${calm ? '   CALM' : ''}   PLAY IT AGAIN WITH --seed ${seed}`,
  ]
  const end = over === 'DONE' ? 'YOUR WATCH IS OVER' : `${incidents.length} INCIDENTS. YOU ARE RELIEVED`
  page.put(0, 1, `SLACK WATER   ${clock(sweep)}   ${end}`, 'b')
  lines.forEach((line, index) => page.put(TOP + index, LEFT, line))
}
