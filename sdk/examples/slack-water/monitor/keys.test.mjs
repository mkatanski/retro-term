import { describe, expect, it } from 'vitest'
import { createGame } from '../game.mjs'
import { quiet, ship, viewOf } from '../testing/worlds.mjs'
import { keysFor, lineFor } from './keys.mjs'

const [PORT, STBD, SLOW, STOP, HORN] = [1, 2, 3, 4, 5]
const world = quiet([ship('K'), ship('M', { x: 4 })])

describe('SW-43 five keys', () => {
  it('are PORT, STBD, SLOW, STOP and HORN, as short as the monitor engraves them', () => {
    const legends = Object.values(keysFor(viewOf(world))).map(({ legend }) => legend)
    expect(legends).toEqual(['PORT', 'STBD', 'SLOW', 'STOP', 'HORN'])
  })

  it('has light in HORN while the text says that it is ready, and in no other', () => {
    const lights = (given, more) => Object.values(keysFor(viewOf({ ...world, ...given }, more))).map(({ light = 0 }) => light)
    expect(lights({})).toEqual([0, 0, 0, 0, 1])
    expect(lights({ heat: 30 })).toEqual([0, 0, 0, 0, 0])
    expect(lights({}, { pending: { horn: true } })).toEqual([0, 0, 0, 0, 0])
    for (const cover of ['help', 'pause', 'report']) expect(lights({}, { cover })).toEqual([0, 0, 0, 0, 0])
  })
})

describe('SW-22 a key of the monitor gives a line that could have been typed', () => {
  /** A game in its watch, and what is told to its ships by keys or by the monitor. */
  function open() {
    const game = createGame({ seeds: () => 11, columns: 80, rows: 24 })
    const press = (name, text) => game.press({ name, text })
    press('return')
    const [first, second] = game.view().world.ships.map(({ letter }) => letter)
    return { game, press, first, second, push: (key) => game.give(lineFor(key, game.view())) }
  }

  it.each([[PORT, 'left'], [STBD, 'right']])('key %i turns the ship as the arrow %s does', (key, arrow) => {
    const [one, other] = [open(), open()]
    for (const { press } of [one, other]) press('tab')
    for (let times = 0; times < 3; times += 1) {
      one.push(key)
      other.press(arrow)
    }
    expect(Object.keys(one.game.view().pending)).toEqual([one.first])
    expect(one.game.view().pending).toEqual(other.game.view().pending)
  })

  it.each([[SLOW, 'slow'], [STOP, 'stop'], [HORN, 'horn']])('key %i is the word %s', (key, word) => {
    const [one, other] = [open(), open()]
    for (const { press } of [one, other]) press('tab')
    one.push(key)
    other.game.give(word)
    expect(one.game.view().pending).toEqual(other.game.view().pending)
    expect(one.game.view().pending).not.toEqual({})
  })

  it('is for the ship whose letter has just been typed, since the radar shows its way', () => {
    const { game, press, second, push } = open()
    press('tab')
    press(second.toLowerCase(), second)
    push(PORT)
    expect(Object.keys(game.view().pending)).toEqual([second])
  })

  it('leaves nothing of the letter behind, as an arrow does, so that the next one is for the next ship', () => {
    const [one, other] = [open(), open()]
    for (const { press, first, second, push } of [one, other]) {
      for (const letter of [first, second]) {
        press(letter.toLowerCase(), letter)
        if (one.press === press) push(PORT)
        else press('left')
      }
    }
    expect(Object.keys(one.game.view().pending)).toEqual([one.first, one.second])
    expect(one.game.view()).toEqual(other.game.view())
    // An order that is being typed stays.
    one.press('2', '2')
    one.push(PORT)
    expect(one.game.view().typed).toBe('2')
  })

  it('is answered like a line when no ship is selected', () => {
    const { game, push } = open()
    push(STOP)
    expect(game.view()).toMatchObject({ pending: {}, note: expect.stringContaining('WHICH SHIP?') })
  })

  it('SW-18 is no order in a pause', () => {
    const { game, press, push } = open()
    press('tab')
    game.give('pause')
    for (const key of [PORT, STBD, SLOW, STOP, HORN]) {
      push(key)
      expect(game.view()).toMatchObject({ pending: {}, cover: 'pause', note: 'NO ORDERS IN A PAUSE' })
    }
  })
})
