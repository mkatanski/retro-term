import { describe, expect, it } from 'vitest'
import { createGame } from '../game.mjs'
import { texts } from '../testing/pages.mjs'
import { draw, placesOf } from './draw.mjs'

const WINDOWS = [[80, 24], [81, 24], [80, 40], [100, 30], [143, 24], [200, 60]]
const SWEEP = 4000

function open([columns, rows], seed = 4711) {
  const game = createGame({ seeds: () => seed, columns, rows })
  const cut = ({ col, row, cols, rows: height }) => texts(draw(game.view())).slice(row, row + height).map((line) => line.slice(col, col + cols))
  const places = () => placesOf(game.view())
  return { game, places, cut, begin: () => game.press({ name: 'return' }) }
}

/** The game at the report of a watch in which nobody gave an order. */
function reported(window, seed) {
  const opened = open(window, seed)
  opened.begin()
  while (opened.game.view().cover === null) opened.game.pass(SWEEP)
  return opened
}

describe('SW-41 the places of a page are those of its text', () => {
  it.each(WINDOWS)('has the station in the middle of the radar at %i by %i', (...window) => {
    const { places, cut, begin } = open(window)
    begin()
    const radar = cut(places().radar)
    const [middle, half] = [(radar.length - 1) / 2, (radar[0].length - 1) / 2]
    expect(radar[middle][half]).toBe('+')
    // The rim touches all four sides, so nothing of the radar is outside.
    for (const line of [radar[0], radar.at(-1), radar.map((row) => row[0]).join(''), radar.map((row) => row.at(-1)).join('')]) expect(line).toContain('.')
    for (const line of radar) expect(line).not.toMatch(/SHIP|BRG|GENERATOR/)
  })

  it.each(WINDOWS)('has the generator and nothing of the radio at %i by %i', (...window) => {
    const { game, places, cut, begin } = open(window)
    begin()
    for (let sweeps = 0; sweeps < 25; sweeps += 1) game.pass(SWEEP)
    const [above, name, bar, below] = cut(places().generator)
    expect([above.trim(), below.trim()]).toEqual(['', ''])
    expect(name).toMatch(/^GENERATOR +\d+ % *$/)
    expect(bar).toMatch(/^\[=+ *\]$/)
    expect(cut(places().generator)).toHaveLength(4)
  })

  it.each([4711, 1, 2, 3, 4, 5, 6])('has the bars of the report below a free row, seed %i', (seed) => {
    for (const window of WINDOWS) {
      const { game, places, cut } = reported(window, seed)
      const [above, bars] = cut(places().bars)
      expect(above.trim()).toBe('')
      expect(bars).toMatch(/^[ ▁-▇]+$/)
      expect(bars.length).toBe(Math.ceil(game.view().world.tally.approaches.length / 2))
      // All of them: beside them stand the times.
      const { col, row, cols } = places().bars
      expect(cut({ col: col - 6, row: row + 1, cols: cols + 12, rows: 1 })[0]).toMatch(/^01:00 .* 0\d:\d\d$/)
    }
  })

  it('has the word that says that it is paused, and then neither radar nor generator', () => {
    const { places, cut, begin, game } = open([80, 24])
    begin()
    game.give('pause')
    expect(Object.keys(places())).toEqual(['pause'])
    expect(cut(places().pause)).toEqual([' PAUSED '])
  })

  it('has none in the help, nor in a window that is too small, whatever is going on', () => {
    const { places, begin, game } = open([80, 24])
    expect(places()).toEqual({})
    begin()
    expect(Object.keys(places())).toEqual(['radar', 'generator'])
    game.resize(79, 24)
    expect(places()).toEqual({})
    const { places: atTheEnd, game: ended } = reported([80, 24])
    expect(Object.keys(atTheEnd())).toEqual(['bars'])
    ended.resize(80, 23)
    expect(atTheEnd()).toEqual({})
  })
})
