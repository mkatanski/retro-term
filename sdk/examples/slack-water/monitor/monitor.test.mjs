import { describe, expect, it, vi } from 'vitest'
import { createGame } from '../game.mjs'
import { generator, hornReady } from '../harbour/generator.mjs'
import { careful, lineOf, readWorld } from '../testing/operators.mjs'
import { createMonitor, named } from '../testing/monitors.mjs'
import { textOf } from '../testing/pages.mjs'
import { draw, placesOf } from '../text/draw.mjs'
import { equip } from './monitor.mjs'

// Whole watches are played here; on a busy machine that takes a while.
vi.setConfig({ testTimeout: 60_000 })

const SWEEP = 4000

/** A game with a monitor, brought together as in main.mjs. */
function open({ seed = 4711, state } = {}) {
  let next = seed
  const game = createGame({ seeds: () => next++, columns: 80, rows: 24 })
  const monitor = createMonitor(state)
  const given = []
  const show = () => station.show(game.view(), placesOf(game.view()))
  const station = equip(monitor, (line) => {
    given.push(line)
    game.give(line)
    show()
  })
  const press = (name, text) => { game.press({ name, text }); show() }
  const type = (line) => { for (const letter of line) press(letter === ' ' ? 'space' : letter.toLowerCase(), letter); press('return') }
  /** One sweep; gives what has happened. */
  const pass = () => {
    const events = game.pass(SWEEP)
    if (events) { show(); station.play(events) }
    return events
  }
  show()
  return { game, monitor, given, press, type, pass, view: game.view, world: () => game.view().world }
}

/** The scenes that are to be seen now, from all calls until now. */
function scenesOf(calls) {
  const shown = new Set()
  for (const [method, params] of calls) {
    if (method === 'scene.show' && params.place !== 'idle') shown.add(params.id)
    if (method === 'scene.remove') shown.delete(params.id)
  }
  return [...shown].sort()
}

describe('SW-43 each page has its own light', () => {
  it('has radar and dial in a watch, a chart in the report, and nothing over the help', () => {
    const { monitor, press, pass, view } = open()
    expect(scenesOf(monitor.calls)).toEqual([])
    press('return')
    expect(scenesOf(monitor.calls)).toEqual(['dial', 'radar'])
    while (view().cover === null) pass()
    expect(view().cover).toBe('report')
    expect(scenesOf(monitor.calls)).toEqual(['report'])
    press('return')
    expect(scenesOf(monitor.calls)).toEqual(['dial', 'radar'])
    press('h', 'h'); press('e', 'e'); press('l', 'l'); press('p', 'p'); press('return')
    expect(scenesOf(monitor.calls)).toEqual([])
  })

  it('SW-23 has the way of a ship as soon as its letter is typed, and another one with each arrow', () => {
    const { monitor, press, world } = open()
    press('return')
    monitor.take()
    const { letter } = world().ships[0]
    const ways = () => named(monitor.take(), 'scene.update').flatMap(({ set }) => set).filter(({ id }) => id === 'way')
    press(letter.toLowerCase(), letter)
    const [first] = ways()
    expect(first.points.length).toBeGreaterThan(5)
    press('right')
    const [second] = ways()
    expect(second.points).not.toEqual(first.points)
    press('up')
    expect(ways()).toHaveLength(1)
  })
})

describe('SW-18 a pause', () => {
  it('leaves no ship, no warning and no horn on the monitor, and takes no order from its keys', () => {
    // A seed whose first sweeps have a warning when nobody does anything.
    const { monitor, press, pass, view, world, game } = open()
    press('return')
    while (world().warnings.length === 0) pass()
    expect(hornReady(world())).toBe(true)
    monitor.take()
    press('space')
    const calls = monitor.take()
    expect(named(calls, 'scene.remove').map(({ id }) => id).sort()).toEqual(['dial', 'radar'])
    expect(named(calls, 'lamps.set')).toEqual([{ fault: 0 }])
    expect(named(calls, 'keys.set')).toEqual([{ 5: { legend: 'HORN', light: 0 } }])
    expect(named(calls, 'monitor.set')).toEqual([{ load: null, idleMinutes: null }])
    expect(named(calls, 'idle.set')).toEqual([{ on: true }])
    const before = JSON.stringify(world())
    for (const key of [1, 2, 3, 4, 5]) monitor.emit('key', { key, action: 'press' })
    for (let sweeps = 0; sweeps < 5; sweeps += 1) game.pass(SWEEP)
    expect(view()).toMatchObject({ cover: 'pause', pending: {}, note: 'NO ORDERS IN A PAUSE' })
    expect(JSON.stringify(world())).toBe(before)
    expect(monitor.take()).toEqual([])
    press('space')
    expect(scenesOf(monitor.take())).toEqual(['dial', 'radar'])
  })
})

describe('SW-22 the keys of the monitor', () => {
  it('give a line with their press and nothing with their release, and the radar shows the new way at once', () => {
    const { monitor, given, press, view } = open()
    press('return')
    press('tab')
    const { selected } = view()
    monitor.take()
    monitor.emit('key', { key: 1, action: 'press' })
    monitor.emit('key', { key: 1, action: 'release' })
    expect(given).toEqual([`${selected} -10`])
    expect(view().pending[selected].course).toBeTypeOf('number')
    expect(named(monitor.take(), 'scene.update').flatMap(({ set }) => set.map(({ id }) => id))).toContain('way')
  })
})

describe('SW-44 the hand of the user', () => {
  it('keeps the tube that the user has chosen until the next watch', async () => {
    const { monitor, press, pass, view } = open()
    press('return')
    await monitor.answer()
    monitor.emit('values', { values: { ...monitor.state.values, phosphor: 'green', load: generator(view().world) / 100, idleMinutes: 0 } })
    monitor.take()
    while (view().cover === null) {
      pass()
      await monitor.answer()
    }
    const during = named(monitor.take(), 'monitor.set')
    expect(during.length).toBeGreaterThan(3)
    expect(during.filter((values) => 'phosphor' in values)).toEqual([])
    press('return')
    expect(named(monitor.take(), 'monitor.set')).toEqual([expect.objectContaining({ phosphor: 'p7' })])
  })
})

describe('SW-18 the idle screen', () => {
  it('pauses a watch when the user brings it on the tube, since it says so', () => {
    const { monitor, press, view, game } = open()
    press('return')
    monitor.emit('idle', { idle: true })
    expect(view().cover).toBe('pause')
    monitor.emit('idle', { idle: false })
    expect(view().cover).toBe('pause')
    press('space')
    expect(view().cover).toBeNull()
    expect(game.pass(SWEEP)).not.toBeNull()
  })
})

describe('SW-41 the glass says no more than the text', () => {
  it('has what will happen only for the most urgent warning, and the names of the others', () => {
    // In these watches a warning comes while a worse one is there already.
    let others = 0
    for (let seed = 1; seed <= 40; seed += 1) {
      const { monitor, press, pass, view } = open({ seed })
      press('return')
      while (view().cover === null) {
        monitor.take()
        pass()
        const text = textOf(draw(view()))
        for (const { label, value } of named(monitor.take(), 'osd.show')) {
          if (value === undefined) others += 1
          if (view().cover === null) expect(text).toContain(value === undefined ? label.replace('ALSO ', '') : `! ${label} ${value.replace(/^(?=\d)/, 'PASS AT ')}`)
          expect(value === undefined).toBe(label.startsWith('ALSO '))
        }
      }
    }
    expect(others).toBeGreaterThan(5)
  })
})

describe('SW-45 another channel is on the tube', () => {
  it('pauses a watch, and goes on only when the player says so', () => {
    const { monitor, given, press, view, game, world } = open()
    press('return')
    monitor.emit('shown', { shown: false })
    expect(view().cover).toBe('pause')
    for (let sweeps = 0; sweeps < 5; sweeps += 1) expect(game.pass(SWEEP)).toBeNull()
    monitor.emit('shown', { shown: true })
    expect(view().cover).toBe('pause')
    expect(world().sweep).toBe(0)
    expect(given).toEqual(['PAUSE'])
    press('space')
    expect(view().cover).toBeNull()
  })

  it('says nothing when there is no watch that could go on', () => {
    const { monitor, given, press, view, pass } = open()
    monitor.emit('shown', { shown: false })
    monitor.emit('shown', { shown: true })
    expect(view()).toMatchObject({ cover: 'help', note: null })
    press('return')
    while (view().cover === null) pass()
    monitor.emit('shown', { shown: false })
    expect(view()).toMatchObject({ cover: 'report', note: null })
    expect(given).toEqual([])
  })
})

describe('SW-47 it asks for little', () => {
  it('makes at most 5 calls in a sweep in which nothing happens, over whole watches', () => {
    let [most, quietSweeps] = [0, 0]
    for (const seed of [4711, 1, 2, 3, 4]) {
      const { monitor, press, type, pass, view, world } = open({ seed })
      const decide = careful()
      press('return')
      monitor.take()
      while (view().cover === null) {
        const [order] = Object.entries(decide(readWorld(world())))
        if (order) type(lineOf(order))
        // What the hand of the player asks for comes on top; it is no matter of the sweep.
        monitor.take()
        const events = pass()
        const calls = monitor.take().length
        if (events.length > 0) continue
        quietSweeps += 1
        most = Math.max(most, calls)
      }
    }
    expect(quietSweeps).toBeGreaterThan(100)
    expect(most).toBeLessThanOrEqual(5)
  })
})
