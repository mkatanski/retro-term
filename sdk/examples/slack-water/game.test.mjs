import { describe, expect, it, vi } from 'vitest'
import { createGame } from './game.mjs'
import { draw } from './text/draw.mjs'
import { HELP } from './text/help.mjs'
import { flaws, textOf } from './testing/pages.mjs'
import { createWatch } from './harbour/world.mjs'

// Whole watches are played here; on a busy machine that takes a while.
vi.setConfig({ testTimeout: 60_000 })

const SWEEP = 4000

/** A game with its watch begun, and a hand to play it. */
function open(options = {}) {
  let seed = options.seed ?? 11
  const game = createGame({ seeds: () => seed++, columns: 80, rows: 24, ...options })
  const press = (...names) => { for (const name of names) game.press(name.length === 1 ? { name, text: name } : { name }) }
  const type = (line) => { press(...[...line].map((letter) => (letter === ' ' ? 'space' : letter)), 'return') }
  const page = () => textOf(draw(game.view()))
  const sweeps = (count) => { for (let index = 0; index < count; index += 1) game.pass(SWEEP) }
  if (!options.isNew) press('return')
  const letter = (index = 0) => game.view().world.ships[index].letter
  return { game, press, type, page, sweeps, letter, world: () => game.view().world }
}

describe('SW-14 the first page', () => {
  it('explains the game while the night stands still, and Enter begins the watch', () => {
    const { game, page, press, sweeps, world } = open({ isNew: true })
    for (const line of HELP) expect(page()).toContain(line.trimEnd())
    sweeps(5)
    expect(world().sweep).toBe(0)
    press('return')
    expect(game.view().cover).toBeNull()
    sweeps(1)
    expect(world().sweep).toBe(1)
  })
})

describe('SW-20 typing', () => {
  it('shows what is typed, takes letters back, and sends it with Enter', () => {
    const { game, page, press, type, letter, sweeps, world } = open()
    const ship = letter()
    press(ship.toLowerCase(), 'space', '2', '7', '1')
    expect(page()).toContain(`> ${ship} 271_`)
    press('backspace')
    expect(page()).toContain(`> ${ship} 27_`)
    press('0', 'return')
    expect(game.view()).toMatchObject({ typed: '', pending: { [ship]: { course: 270 } } })
    expect(page()).toContain(`SENT ${ship} 270`)
    type(`${ship} slow`)
    expect(game.view().pending).toEqual({ [ship]: { course: 270, speed: 1 } })
    sweeps(1)
    expect(world().ships[0].wanted).toEqual({ course: 270, speed: 1 })
    expect(game.view().pending).toEqual({})
    expect(page()).not.toContain('SENT')
  })

  it('does not take more than fits, nor what is no letter', () => {
    const { game, press } = open()
    press(...'K'.repeat(60))
    expect(game.view().typed.length).toBeLessThanOrEqual(24)
    game.press({ name: 'f5', text: undefined })
    game.press({ name: undefined, text: '\x1b[200~' })
    game.press({ name: undefined, text: '\u{1f6a2}' })
    game.press({ name: 'k', text: '\x0b', ctrl: true })
    expect(game.view().typed).toMatch(/^K+$/)
  })

  it('sounds the horn', () => {
    const { game, type, sweeps, page } = open()
    type('horn')
    expect(game.view().pending).toEqual({ horn: true })
    sweeps(1)
    expect(page()).toContain('HORN. ')
    type('horn')
    expect(page()).toContain('THE HORN IS NOT READY')
    expect(game.view().pending).toEqual({})
  })

  it('goes home with quit', () => {
    const { game, type } = open()
    expect(game.isOver).toBe(false)
    type('quit')
    expect(game.isOver).toBe(true)
    // It may take a moment until the monitor has let go. Nothing happens in it any more.
    expect(game.pass(SWEEP)).toBeNull()
    expect(game.view().world.sweep).toBe(0)
  })
})

describe('SW-21 a wrong line', () => {
  it('is answered until the next line, and leaves the world as it was', () => {
    const { page, type, sweeps, letter, world } = open()
    const before = JSON.stringify(world())
    type('x 270')
    expect(page()).toContain('NO SHIP X')
    expect(JSON.stringify(world())).toBe(before)
    sweeps(1)
    expect(page()).toContain('NO SHIP X')
    type(`${letter()} 270`)
    expect(page()).not.toContain('NO SHIP X')
  })

  it('is not answered for longer than the answer is true', () => {
    const { press, type, page, sweeps } = open()
    press('left')
    expect(page()).toContain('NO SHIP SELECTED')
    press('tab')
    expect(page()).not.toContain('NO SHIP SELECTED')
    type('horn')
    sweeps(1)
    type('horn')
    expect(page()).toContain('THE HORN IS NOT READY')
    sweeps(3)
    expect(page()).not.toContain('THE HORN IS NOT READY')
  })

  it('is answered, too, when it is an arrow without a ship', () => {
    const { page, press } = open()
    press('left')
    expect(page()).toContain('NO SHIP SELECTED. TAB SELECTS ONE')
  })
})

describe('SW-22 one place for all orders', () => {
  it('selects the next ship with Tab, and with an order, never the echo', () => {
    const { game, press, type, letter, page } = open()
    press('tab')
    expect(game.view().selected).toBe(letter(0))
    expect(page()).toMatch(new RegExp(`>${letter(0)} [A-Z ]{9} \\d{3}`))
    press('tab', 'tab', 'tab')
    expect(game.view().selected).toBe(letter(0))
    type(`${letter(2)} 100`)
    expect(game.view().selected).toBe(letter(2))
  })

  it('makes the same order of an arrow, of a typed line and of a line given by somebody else', () => {
    const pendingAfter = (act) => {
      const all = open()
      all.press('tab')
      act(all)
      return all.game.view().pending
    }
    const course = open().world().ships[0].course
    const letter = open().letter()
    const right = pendingAfter(({ press }) => press('right', 'right', 'right', 'left'))
    expect(right).toEqual({ [letter]: { course: (course + 20) % 360 } })
    expect(pendingAfter(({ type }) => type(`${letter} +20`))).toEqual(right)
    expect(pendingAfter(({ game }) => game.give(`${letter} +20`))).toEqual(right)
    const faster = pendingAfter(({ press }) => press('up'))
    expect(faster).toEqual({ [letter]: { speed: 3 } })
    expect(pendingAfter(({ type }) => type(`${letter} full`))).toEqual(faster)
    expect(pendingAfter(({ press }) => press('up', 'up', 'up'))).toEqual(faster)
    expect(pendingAfter(({ press }) => press('down', 'down', 'down', 'down'))).toEqual({ [letter]: { speed: 0 } })
  })

  it('shows the latest order first, also when a ship is told something again', () => {
    const { type, letter, page } = open()
    for (const index of [0, 1, 2, 0]) type(`${letter(index)} 09${index}`)
    expect(page()).toContain(`SENT ${letter(0)} 090, ${letter(2)} 092, ${letter(1)} 091`)
  })

  it('forgets a selected ship that has gone', () => {
    const { game, press, sweeps } = open()
    press('tab')
    for (let index = 0; index < 119 && game.view().cover === null; index += 1) {
      sweeps(1)
      const { selected, world } = game.view()
      if (selected === null) break
      expect(world.ships.some(({ letter }) => letter === selected)).toBe(true)
    }
    expect(game.view().selected).toBeNull()
  })
})

describe('SW-23 a ship is picked by its letter', () => {
  /** A watch that begins with a ship S, which is not the first one. */
  const withS = () => {
    const letters = (seed) => createWatch(seed).ships.map(({ letter }) => letter)
    return open({ seed: Array.from({ length: 999 }, (_, index) => index + 1).find((seed) => letters(seed).indexOf('S') > 0) })
  }

  it('marks the ship as soon as the letter is typed, and the arrows steer that one', () => {
    const { game, press, page, letter, world } = open()
    press('tab', letter(1).toLowerCase())
    expect(game.view().selected).toBe(letter(1))
    expect(page()).toContain(`>${letter(1)} `)
    press('right', 'right', 'down')
    expect(game.view()).toMatchObject({ typed: '', selected: letter(1), pending: { [letter(1)]: { course: (world().ships[1].course + 20) % 360, speed: 1 } } })
    expect(Object.keys(game.view().pending)).toEqual([letter(1)])
  })

  it('goes on with Tab from the ship whose letter is typed', () => {
    const { game, press, letter } = open()
    press(letter(1), 'tab')
    expect(game.view()).toMatchObject({ typed: '', selected: letter(2) })
  })

  it('keeps an order that has been begun when an arrow comes in between', () => {
    const { game, press, letter } = open()
    press(letter(1), 'space', '2', 'right')
    expect(game.view().typed).toBe(`${letter(1)} 2`)
    expect(Object.keys(game.view().pending)).toEqual([letter(1)])
  })

  it('picks it with Enter, too, and says how to go on', () => {
    const { game, type, page, letter } = open()
    type(letter(2).toLowerCase())
    expect(game.view()).toMatchObject({ selected: letter(2), pending: {} })
    expect(page()).toContain(`WHAT SHALL ${letter(2)} DO? TRY ${letter(2)} 270`)
  })

  it('sends a line without a letter to the selected ship, and asks for one if there is none', () => {
    const { game, press, type, page, letter } = open()
    type('270 slow')
    expect(page()).toContain('WHICH SHIP? TRY K 270SLOW')
    press('tab')
    type('270 slow')
    type('+20')
    expect(game.view().pending).toEqual({ [letter()]: { course: 290, speed: 1 } })
  })

  it('takes the word SLOW for a speed, not for ship S', () => {
    const { game, press, letter } = withS()
    press('tab', 's')
    expect(game.view().selected).toBe('S')
    press('l')
    expect(game.view().selected).toBe(letter())
    press('o', 'w', 'return')
    expect(game.view()).toMatchObject({ selected: letter(), pending: { [letter()]: { speed: 1 } } })
  })
})

describe('SW-18 a pause stops everything', () => {
  const names = (world) => world.ships.map(({ name }) => name)

  it.each([['pause', ({ type }) => type('pause')], ['Space', ({ press }) => press('space')], ['help', ({ type }) => type('help')], ['a small window', ({ game }) => { game.resize(60, 20); game.resize(80, 24) }]])(
    'with %s: no sweep, no order, no ship to be seen', (_name, stop) => {
      const all = open()
      const { game, press, type, page, sweeps, letter, world } = all
      sweeps(12)
      const before = world()
      stop(all)
      expect(game.view().cover).not.toBeNull()
      sweeps(50)
      for (const line of [`${letter()} 270`, 'horn', '* 5']) type(line)
      press('tab', 'left', 'right', 'up', 'down')
      game.give(`${letter()} stop`)
      game.give('horn')
      expect(world()).toBe(before)
      expect(game.view().pending).toEqual({})
      for (const name of names(before)) expect(page()).not.toContain(name)
      expect(page()).not.toMatch(/NEW CONTACT|GENERATOR +\d|^!/m)
      press('return')
      expect(game.view().cover).toBeNull()
      expect(page()).toContain(names(before)[0])
      sweeps(1)
      expect(world().sweep).toBe(13)
    })

  it('says PAUSED, and takes help and quit', () => {
    const { game, press, type, page } = open()
    press('space')
    expect(page()).toContain('PAUSED')
    type('nonsense')
    expect(page()).toContain('PAUSED')
    type('help')
    expect(page()).toContain('STARBOARD')
    press('space')
    expect(game.view().cover).toBeNull()
    press('space')
    type('quit')
    expect(game.isOver).toBe(true)
  })

  it('keeps what was typed of an order', () => {
    const { game, press, letter } = open()
    press(letter(), 'space', '2')
    game.resize(60, 20)
    game.resize(80, 24)
    expect(game.view().typed).toBe('')
    press('return')
    expect(game.view().typed).toBe(`${letter()} 2`)
  })

  it('types a space into an order that has been begun', () => {
    const { game, press } = open()
    press('K', 'space')
    expect(game.view()).toMatchObject({ cover: null, typed: 'K ' })
  })

  it('gives nobody more time to look: the rest of a sweep is the rest of it', () => {
    const { game, press, world } = open()
    game.pass(SWEEP - 100)
    for (let index = 0; index < 5; index += 1) {
      press('space')
      game.pass(60_000)
      press('space')
      game.pass(10)
      expect(world().sweep).toBe(0)
    }
    game.pass(50)
    expect(world().sweep).toBe(1)
  })

  it('does not go on while the window is too small', () => {
    const { game, press, page } = open()
    game.resize(79, 24)
    press('return', 'space')
    expect(page()).toContain('80 BY 24')
    game.resize(80, 23)
    press('return')
    expect(page()).toContain('80 BY 24')
    game.resize(120, 40)
    expect(page()).toContain('PAUSED')
  })
})

describe('SW-10 the clock of the game', () => {
  it('makes one sweep of a night that the laptop slept through', () => {
    const { game, world } = open()
    game.pass(3_600_000)
    expect(world().sweep).toBe(1)
    game.pass(SWEEP - 1)
    expect(world().sweep).toBe(1)
  })
})

describe('SW-19 --calm', () => {
  it('gives the same watch at half the pace, and says so in the report', () => {
    const [quick, calm] = [open(), open({ calm: true })]
    quick.game.pass(SWEEP)
    calm.game.pass(SWEEP)
    expect([quick.world().sweep, calm.world().sweep]).toEqual([1, 0])
    calm.game.pass(SWEEP)
    while (quick.world().over === null) {
      const order = `${quick.letter()} ${(quick.world().sweep * 37) % 360}`
      for (const each of [quick, calm]) if (each.world().ships.length > 0) each.type(order)
      quick.sweeps(1)
      calm.sweeps(2)
      expect(calm.world()).toEqual(quick.world())
    }
    expect([quick.page().includes('CALM'), calm.page().includes('CALM')]).toEqual([false, true])
  })
})

describe('SW-13 the end of a watch', () => {
  const finish = (all) => { while (all.world().over === null) all.sweeps(1) }

  it('shows the report, and Enter begins another watch with another seed', () => {
    const all = open({ seed: 41 })
    finish(all)
    expect(all.game.view().cover).toBe('report')
    expect(all.page()).toContain('SEED 41')
    all.press('space')
    expect(all.game.view().cover).toBe('report')
    all.type('help')
    expect(all.page()).toContain('STARBOARD')
    all.press('return')
    expect(all.page()).toContain('SEED 41')
    all.press('return')
    expect(all.game.view()).toMatchObject({ cover: null, selected: null, pending: {}, radio: { lines: [] } })
    expect(all.world()).toEqual(createWatch(42))
    finish(all)
    all.type('quit')
    expect(all.game.isOver).toBe(true)
  })

  it('is not skipped by the Enter of an order that was being typed', () => {
    const all = open()
    all.press('K', 'space', '2')
    finish(all)
    all.press('7', '0', 'return')
    expect(all.game.view().cover).toBe('report')
    expect(all.page()).toContain('THE WATCH IS OVER')
    all.press('return')
    expect(all.world().sweep).toBe(0)
  })
})

describe('SW-30 any window', () => {
  it('is filled exactly, in every state of the game and down to 1 by 1', () => {
    const all = open({ isNew: true })
    const wrong = []
    const look = () => {
      for (const [columns, rows] of [[80, 24], [81, 25], [80, 60], [100, 30], [132, 43], [200, 60], [300, 24], [79, 24], [40, 10], [1, 1]]) {
        wrong.push(...flaws(draw({ ...all.game.view(), columns, rows }), columns, rows))
      }
    }
    look()
    all.press('return')
    for (let index = 0; index < 6; index += 1) { all.sweeps(7); all.type(`${all.letter()} 90`); all.type('zzz'); look() }
    all.press('space')
    look()
    all.press('space')
    finishAll(all)
    look()
    expect(wrong).toEqual([])
  })
  const finishAll = (all) => { while (all.world().over === null) all.sweeps(1) }
})
