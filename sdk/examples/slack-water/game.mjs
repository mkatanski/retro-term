// The game between two sweeps: what the player types, the pause, the help, the report. It knows no terminal and no monitor.
// Whoever shows it needs three things:
//
//   game.give(line)   the one place for orders: a typed line, an arrow key, a key of a monitor
//   game.pass(ms)     lets time pass; gives what has happened when a sweep has ended
//   game.view()       all that is to be seen at this moment
import { CALM, SMALLEST, SWEEP_MS } from './harbour/rules.mjs'
import { shipAsTold } from './harbour/ships.mjs'
import { createWatch, sweep } from './harbour/world.mjs'
import { lineFor, readOrder } from './radio/orders.mjs'
import { listen, SILENT } from './radio/radio.mjs'
import { shipIn, typeKey } from './radio/typing.mjs'

/** For so many sweeps an answer stays, unless something else is typed. */
const ANSWER = 2
const ARROWS = ['left', 'right', 'up', 'down']

/** `seeds` gives the seed of the next watch. The game opens with its help; Enter begins the watch. */
export function createGame({ seeds, calm = false, sweepMs = SWEEP_MS, columns, rows }) {
  const length = sweepMs * (calm ? CALM : 1)
  let world, radio
  /** What will be sent when the sweep ends, by the letters of the ships, as `sweep` takes it. */
  let pending
  /** The letter of the selected ship, or null. */
  let selected
  /** How much of this sweep is over, in ms. */
  let passed
  /** What lies over the radar and stops the night: 'help', 'pause', 'report' or null. */
  let cover = 'help'
  /** The order that is being typed, and what is typed while there is a cover. */
  let line = ''
  let aside = ''
  /** An answer to the player, and the sweep in which it was given. */
  let note = null
  let noted = 0
  let isOver = false

  function begin() {
    world = createWatch(seeds())
    radio = SILENT
    pending = {}
    selected = null
    passed = 0
  }
  begin()

  const isSmall = () => columns < SMALLEST.columns || rows < SMALLEST.rows
  const isThere = (letter) => world.ships.some((ship) => ship.letter === letter)

  function say(text) {
    note = text
    noted = world.sweep
  }

  function stop(by) {
    cover = by
    note = null
  }

  function goOn() {
    if (isSmall()) return
    if (cover === 'report') begin()
    stop(cover === 'help' && world.over ? 'report' : null)
  }

  /** During a pause only words that belong to it are taken. */
  function giveAside(word) {
    if (word === '') goOn()
    else if (word === 'help') stop('help')
    else if (word === 'quit') isOver = true
    else say(cover === 'report' ? 'THE WATCH IS OVER' : 'NO ORDERS IN A PAUSE')
  }

  function give(text) {
    const word = text.trim().toLowerCase()
    if (cover !== null) {
      giveAside(word)
      return
    }
    if (isThere(word.toUpperCase())) selected = word.toUpperCase()
    const { problem = null, command, ship, ...order } = readOrder(text, world, pending, selected)
    say(problem)
    if (command === 'quit') isOver = true
    else if (command === 'horn') pending = { ...pending, horn: true }
    else if (command !== undefined) stop(command)
    else if (ship !== undefined) {
      // The latest stands last, also when the ship had an order before.
      const { [ship]: before, ...others } = pending
      pending = { ...others, [ship]: { ...before, ...order } }
      if (ship !== '*') selected = ship
      // Its letter alone has done its work, whoever gave the order. The next letter is for the next ship.
      if (line.trim() === ship) line = ''
    }
  }

  /** A letter selects its ship while it is being typed. */
  const aimed = () => (isThere(shipIn(line)) ? shipIn(line) : selected)

  /** Tab and the arrows are for the ship whose letter has just been typed, or else for the selected one. */
  function select() {
    selected = aimed()
    if (line.trim() === selected) line = ''
  }

  function selectNext() {
    select()
    const index = world.ships.findIndex(({ letter }) => letter === selected)
    selected = world.ships[(index + 1) % world.ships.length]?.letter ?? null
    note = null
  }

  function steer(arrow) {
    select()
    const ship = shipAsTold(world, selected, pending)
    if (ship) give(lineFor(arrow, ship))
    else say('NO SHIP SELECTED. TAB SELECTS ONE')
  }

  function pressInWatch(key) {
    const typed = line
    if (key.name === 'return' || key.name === 'enter') {
      line = ''
      if (typed.trim() !== '') give(typed)
    } else if (key.name === 'space' && line === '') stop('pause')
    else if (key.name === 'tab') selectNext()
    else if (ARROWS.includes(key.name)) steer(key.name)
    else line = typeKey(line, key)
  }

  function pressUnderCover(key) {
    const typed = aside
    if (key.name === 'return' || key.name === 'enter') {
      aside = ''
      give(typed)
    } else if (key.name === 'space' && aside === '') { if (cover !== 'report') goOn() }
    else aside = typeKey(aside, key)
  }

  /** A key as `node:readline` tells it: `{ name, text, ctrl }`. */
  const press = (key) => (cover === null ? pressInWatch(key) : pressUnderCover(key))

  /** Gives the events of world.mjs when a sweep has ended, and null otherwise. */
  function pass(ms) {
    if (cover !== null || isOver) return null
    // Not more than one sweep, also when the machine has slept for hours.
    passed = Math.min(length, passed + ms)
    if (passed < length) return null
    passed = 0
    const { world: next, events } = sweep(world, pending)
    world = next
    radio = listen(radio, world, events)
    pending = {}
    if (!isThere(selected)) selected = null
    if (world.sweep - noted > ANSWER) note = null
    if (world.over) {
      // What was being typed goes along, so that its Enter does not skip the report.
      aside = line
      line = ''
      stop('report')
    }
    return events
  }

  function resize(newColumns, newRows) {
    columns = newColumns
    rows = newRows
    if (isSmall() && cover === null) stop('pause')
  }

  const view = () => ({ world, radio, pending, selected: aimed(), typed: cover === null ? line : aside, note, calm, cover, columns, rows })

  return { press, give, pass, resize, view, get isOver() { return isOver } }
}
