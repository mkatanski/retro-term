import { describe, expect, it } from 'vitest'
import { EXIT, PILOTS, RIM, TRACK } from '../harbour/rules.mjs'
import { wayAhead } from '../harbour/ships.mjs'
import { bearing, turn } from '../harbour/ways.mjs'
import { createWatch, sweep } from '../harbour/world.mjs'
import { createMonitor } from '../testing/monitors.mjs'
import { quiet, ship, viewOf } from '../testing/worlds.mjs'
import { radarScene } from './radar.mjs'

const AREA = { col: 0, row: 1, cols: 43, rows: 21 }
const sceneOf = (world, given) => radarScene(viewOf(world, given), AREA)
const find = ({ elements }, id) => elements.find((element) => element.id === id)
const sonarOf = (scene) => find(scene, 'sonar')
/** Where the sonar shows these miles, worked out as docs/api.md has it: everything else has to be in the same places. */
function ruler() {
  const { center: [x0, y0], radius } = sonarOf(sceneOf(quiet([])))
  return ({ x, y }) => [x0 + (x / RIM) * radius, y0 - (y / RIM) * radius].map((value) => expect.closeTo(value, 6))
}

describe('SW-43 a turning beam, echoes with names, shoals as surfaces', () => {
  it('has the beam turn as fast as the sweeps, and every ship where it is', () => {
    const world = quiet([ship('K', { x: 6, y: 0 }), ship('M', { x: 0, y: -12, to: 90 })])
    const sonar = sonarOf(sceneOf(world))
    expect(sonar).toMatchObject({ type: 'sonar', sweep: 4 })
    expect(sonar.echoes).toMatchObject([{ bearing: 90, distance: 0.5, label: 'K' }, { bearing: 180, distance: 1, label: 'M' }])
    expect(sonarOf(sceneOf(world, { calm: true })).sweep).toBe(8)
  })

  it('takes a ship that comes later under the same letter for another one', () => {
    const [first, second] = ['KITTIWAKE', 'KAROLINE'].map((name) => sonarOf(sceneOf(quiet([ship('K', { name })]))).echoes[0].id)
    expect(first).not.toBe(second)
  })

  it('has a surface for each shoal that is nowhere smaller than the shoal', () => {
    const at = ruler()
    const shoals = [{ x: 5, y: -4, radius: 1 }, { x: -3, y: 5, radius: 0.9 }]
    const drawn = sceneOf(quiet([], { shoals })).elements.filter(({ type }) => type === 'polygon')
    expect(drawn).toHaveLength(2)
    drawn.forEach(({ fill, points }, index) => {
      expect(fill).toBeGreaterThan(0)
      const [cx, cy] = at(shoals[index]).map(({ sample }) => sample)
      const [rx] = at({ x: shoals[index].x + shoals[index].radius, y: 0 }).map(({ sample }) => sample - cx)
      points.forEach(([x, y], corner) => {
        const [nx, ny] = points[(corner + 1) % points.length]
        const distance = Math.abs((nx - x) * (y - cy) - (x - cx) * (ny - y)) / Math.hypot(nx - x, ny - y)
        expect(distance).toBeGreaterThanOrEqual(rx)
        expect(Math.hypot(x - cx, y - cy)).toBeLessThan(rx * 1.4)
      })
    })
  })

  it('marks the ships that a warning speaks of, as the text does, and no others', () => {
    const at = ruler()
    const ships = [ship('K', { x: 3, y: 3 }), ship('M', { x: 4, y: 3 }), ship('T', { x: -4, y: 3 })]
    const world = quiet(ships, { warnings: [{ kind: 'near', ships: ['K', 'M'], in: 3, miles: 0.8, aground: false }, { kind: 'incident', ships: ['K', 'M'], in: 4, aground: false }] })
    const marks = sceneOf(world).elements.filter(({ id }) => id.startsWith('danger'))
    expect(marks.map(({ center }) => center)).toEqual([at(ships[0]), at(ships[1])])
    // Large enough to go around the echo, small enough to be around it only.
    for (const { radius } of marks) expect(radius).toSatisfy((units) => units >= 3 && units <= 6)
    expect(sceneOf(quiet(ships)).elements.filter(({ id }) => id.startsWith('danger'))).toEqual([])
  })
})

describe('SW-43 the way of the selected ship', () => {
  it('SW-23 goes from the ship through all places where it will be, with the orders that are not sent yet', () => {
    const at = ruler()
    const world = quiet([ship('K', { x: 0, y: 8, course: 180 }), ship('M', { x: 5, y: 5 })])
    const way = (given) => find(sceneOf(world, given), 'way')
    expect(way({})).toBeUndefined()
    const [k] = world.ships
    expect(way({ selected: 'K' }).points).toEqual([k, ...wayAhead(k, TRACK)].map(at))
    const told = { ...k, wanted: { course: 270, speed: 3 } }
    expect(way({ selected: 'K', pending: { K: { course: 270, speed: 3 } } }).points).toEqual([k, ...wayAhead(told, TRACK)].map(at))
  })

  it('SW-23 is not there when the ship is at its goal with the next sweep', () => {
    const world = quiet([ship('K', { x: 0, y: 0.6, course: 180, speed: 1 })])
    expect(find(sceneOf(world, { selected: 'K' }), 'way')).toBeUndefined()
  })
})

describe('SW-43 where the ships want to go', () => {
  it('SW-24 has the mouth, and a letter and a place on the rim for each ship that leaves, the selected one wider', () => {
    const world = quiet([ship('K', { to: 90 }), ship('M'), ship('T', { to: 270 })])
    const scene = sceneOf(world, { selected: 'T' })
    const words = scene.elements.filter(({ type }) => type === 'text').map(({ text }) => text)
    expect(words.sort()).toEqual(['k', 'mouth', 't'])
    const arcs = scene.elements.filter(({ type }) => type === 'arc').map(({ from, to }) => [(from + to) / 2, (to - from) / 2])
    expect(arcs).toEqual([[90, expect.any(Number)], [270, EXIT]])
    expect(arcs[0][1]).toBeLessThan(EXIT / 2)
    const { center, radius } = sonarOf(scene)
    for (const arc of scene.elements.filter(({ type }) => type === 'arc')) expect(arc).toMatchObject({ center, radius })
    // The harbour is as large as the pilots reach, and its name below it, as in the text.
    expect(find(scene, 'harbour')).toMatchObject({ center, radius: expect.closeTo((PILOTS / RIM) * radius) })
    expect(find(scene, 'mouth').at[0]).toBe(center[0])
    expect(find(scene, 'mouth').at[1]).toBeGreaterThan(center[1] + (PILOTS / RIM) * radius)
    expect(find(scene, 'mouth').at[1]).toBeLessThan(center[1] + radius / 4)
  })

  it('SW-24 has the letters around the rim, not on it, whatever the bearing', () => {
    // At 80 by 24 the radar has 43 by 21 cells of 10 by 26.5 px, and the 100 units of the scene are as wide as it is.
    const [wide, high] = [100 / 43, 100 / 43 * 2.65]
    const above = (21 * high - 100) / 2
    for (let to = 0; to < 360; to += 10) {
      const scene = sceneOf(quiet([ship('K', { to })]))
      const { center: [x0, y0], radius } = sonarOf(scene)
      const [x, y] = scene.elements.find(({ text }) => text === 'k').at
      const [col, row] = [Math.floor(x / wide), Math.floor((y + above) / high)]
      expect(col).toBeLessThan(43)
      // A small letter fills the lower part of its cell. Its point that is closest to the middle:
      const [left, right] = [col * wide, (col + 0.9) * wide]
      const [top, bottom] = [(row + 0.3) * high - above, (row + 0.85) * high - above]
      const [near, nearest] = [Math.max(left, Math.min(x0, right)) - x0, Math.max(top, Math.min(y0, bottom)) - y0]
      expect(Math.hypot(near, nearest), `bearing ${to}`).toBeGreaterThan(radius + 2)
      // And it is on the bearing of the ship: a letter is some 5 degrees wide out there.
      expect(Math.abs(turn(bearing(x - x0, y0 - y), to)), `bearing ${to}`).toBeLessThan(5)
    }
  })

  it('SW-24 has all letters when several ships have the same goal', () => {
    const { elements } = sceneOf(quiet([ship('K', { to: 90 }), ship('T', { to: 90 })]))
    const letters = elements.filter(({ type, text }) => type === 'text' && text !== 'mouth')
    // Where two stand in the same place, both say both.
    for (const { text } of letters) expect(text).toBe('kt')
  })
})

describe('SW-43 the echo that does not answer', () => {
  it('SW-17 is on the radar while it is there, dimmer than all the others, and nothing else tells of it', () => {
    const echo = { x: 0, y: 6, course: 90, from: 20, until: 40, isSeen: false }
    const others = [ship('K'), ship('M', { x: 5 })]
    const echoes = (now) => sonarOf(sceneOf(quiet(others, { echo, sweep: now }))).echoes
    expect(echoes(19).map(({ label }) => label)).toEqual(['K', 'M'])
    expect(echoes(41).map(({ label }) => label)).toEqual(['K', 'M'])
    const [k, m, unknown] = echoes(20)
    expect(unknown).toMatchObject({ bearing: 0, distance: 0.5, label: '*' })
    expect(unknown.light).toBeLessThan(Math.min(k.light, m.light))
  })
})

describe('SW-43 the radar', () => {
  it('lies over the radar of letters, and the app takes it in every sweep of a watch', () => {
    const { tell } = createMonitor()
    for (let seed = 1; seed <= 20; seed += 1) {
      for (let world = createWatch(seed); !world.over; world = sweep(world).world) {
        const scene = sceneOf(world, { selected: world.ships[0]?.letter ?? null })
        expect(scene).toMatchObject({ area: AREA, opaque: true })
        expect(new Set(scene.elements.map(({ id }) => id)).size).toBe(scene.elements.length)
        // Throws when the parser of the app refuses it.
        tell('scene.show', { id: 'radar', ...scene })
      }
    }
  })
})
