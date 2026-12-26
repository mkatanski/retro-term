// The whole game as lines of text, in any terminal: `draw(game.view())`. Here it is decided which page is to be seen.
import { RELIEVED, SMALLEST, WATCH } from '../harbour/rules.mjs'
import { drawHelp } from './help.mjs'
import { clock, createPage, hours } from './page.mjs'
import { drawReport, placeOfBars } from './report.mjs'
import { drawWatch, placesOfWatch } from './watch.mjs'

/** Where an answer to the player stands while there is no watch to be seen. */
const ANSWER = 44
const PAUSED = ' PAUSED '

const isTooSmall = ({ columns, rows }) => columns < SMALLEST.columns || rows < SMALLEST.rows

function drawTooSmall(page, { columns, rows }) {
  const lines = ['SLACK WATER', `NEEDS ${SMALLEST.columns} BY ${SMALLEST.rows}`, `HAS ${columns} BY ${rows}`, 'PAUSED']
  lines.forEach((line, row) => page.put(row, 0, line))
}

function drawState(page, { world }) {
  const { handled, near, incidents } = world.tally
  const left = hours(WATCH - world.sweep)
  page.put(0, 1, `SLACK WATER   ${clock(world.sweep)}   LEFT ${left}   HANDLED ${handled}   NEAR ${near}   INCIDENTS ${incidents.length} OF ${RELIEVED}`, 'b')
}

const placeOfPause = ({ columns, rows }) => ({ col: Math.floor((columns - PAUSED.length) / 2), row: Math.floor(rows / 2) - 1, cols: PAUSED.length, rows: 1 })

function drawPaused(page, view) {
  const { row, col } = placeOfPause(view)
  page.put(row, col, PAUSED, 'i')
}

/** What Enter does while there is a cover. */
function wayOn({ cover, world }) {
  if (cover === 'report') return 'ENTER: ANOTHER WATCH   QUIT: GO HOME'
  return cover === 'help' && world.sweep === 0 ? 'ENTER: YOUR WATCH BEGINS' : 'SPACE OR ENTER: GO ON   HELP   QUIT'
}

/**
 * What stands on this page, and where, in cells: `{ radar, generator }`, `{ bars }` or `{ pause }`. It is for whoever lays
 * something over the text, as main.mjs does with the light of a monitor. What has no place here is not to be seen.
 */
export function placesOf(view) {
  if (isTooSmall(view) || view.cover === 'help') return {}
  if (view.cover === 'report') return { bars: placeOfBars(view) }
  return view.cover === 'pause' ? { pause: placeOfPause(view) } : placesOfWatch(view)
}

/** As many lines as the window has, each as wide as it is. */
export function draw(view) {
  const { typed, note, cover, columns, rows } = view
  const page = createPage(columns, rows)
  if (isTooSmall(view)) {
    drawTooSmall(page, view)
    return page.lines()
  }

  let [left, beside] = [ANSWER, '']
  if (cover === 'report') drawReport(page, view)
  else drawState(page, view)
  if (cover === 'help') drawHelp(page, view)
  if (cover === 'pause') drawPaused(page, view)
  if (cover === null) ({ left, beside } = drawWatch(page, view))
  else page.put(rows - 2, 0, wayOn(view))

  page.put(rows - 1, 0, `> ${typed}_`)
  page.put(rows - 1, left, note ?? beside)
  return page.lines()
}
