import { describe, expect, it, vi } from 'vitest'
import { dice } from './dice.mjs'
import { named, pass, quiet, ship } from '../testing/worlds.mjs'
import { hasEcho } from './echo.mjs'
import { generator, hornReady } from './generator.mjs'
import { onward } from './ships.mjs'
import { forecast } from './warnings.mjs'
import { createWatch, sweep } from './world.mjs'

// Whole watches are played here; on a busy machine that takes a while.
vi.setConfig({ testTimeout: 60_000 })

const SEEDS = Array.from({ length: 200 }, (_, index) => index + 1)
const range = ({ x, y }) => Math.hypot(x, y)
const bearingOf = ({ x, y }) => (Math.atan2(x, y) * 180 / Math.PI + 360) % 360
const between = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const letters = (world) => world.ships.map(({ letter }) => letter).join('')

/** A hand that gives orders without sense, to stir the ships. */
function wild(seed, world) {
  const roll = dice(seed, 'wild', world.sweep)
  if (world.ships.length === 0 || roll() < 0.3) return {}
  const { letter } = world.ships[Math.floor(roll() * world.ships.length)]
  return { [letter]: { course: Math.floor(roll() * 360), speed: Math.floor(roll() * 4) } }
}

/** Orders until a sweep that differs from seed to seed, and then silence. */
const silenceOf = (seed) => (seed * 7) % 100

/** The watches of 200 seeds with a wild hand: every world, and what happened on the way there. Played once for all tests. */
const WATCHES = SEEDS.map((seed) => {
  const steps = [{ world: createWatch(seed), events: [] }]
  while (!steps.at(-1).world.over) {
    const { world } = steps.at(-1)
    steps.push(sweep(world, world.sweep < silenceOf(seed) ? wild(seed, world) : {}))
  }
  return { seed, steps }
})

describe('SW-10 the rules of a watch', () => {
  it('gives the same watch for the same seed and orders, sweep for sweep', () => {
    const play = () => {
      let world = createWatch(4711)
      const all = [world]
      while (!world.over) {
        world = sweep(world, wild(9, world)).world
        all.push(world)
      }
      return all
    }
    expect(play()).toEqual(play())
    expect(createWatch(1)).not.toEqual(createWatch(2))
  })

  it('changes nothing of the world it is given', () => {
    const world = createWatch(5)
    const before = JSON.stringify(world)
    sweep(world, { [world.ships[0].letter]: { course: 10, speed: 0 }, horn: true })
    expect(JSON.stringify(world)).toBe(before)
  })

  it('has 120 sweeps', () => {
    const { world, events } = pass(quiet([]), 120)
    expect([world.sweep, world.over]).toEqual([120, 'DONE'])
    expect(events.at(-1)).toEqual({ type: 'end', over: 'DONE' })
    expect(sweep(world)).toEqual({ world, events: [] })
  })

  it('turns a ship by 15 degrees a sweep, the shorter way', () => {
    const turned = (from, to, sweeps) => pass(quiet([ship('K', { course: from })]), sweeps, { K: { course: to } }).world.ships[0].course
    expect([turned(10, 60, 1), turned(10, 60, 3), turned(10, 60, 4), turned(10, 350, 1), turned(10, 350, 2)]).toEqual([25, 55, 60, 355, 350])
  })

  it('changes the speed by one step a sweep', () => {
    let { world } = pass(quiet([ship('K', { speed: 3 })]), 1, { K: { speed: 0 } })
    const speeds = [world.ships[0].speed]
    for (let index = 0; index < 3; index += 1) speeds.push((world = sweep(world).world).ships[0].speed)
    expect(speeds).toEqual([2, 1, 0, 0])
  })

  it('takes over a ship within half a mile of the station at SLOW or slower', () => {
    const bound = (speed) => quiet([ship('K', { y: 0.7, course: 180, speed })])
    expect(named(pass(bound(1), 1).events, 'handled')).toMatchObject([{ ship: { letter: 'K' } }])
    expect(pass(bound(1), 1).world).toMatchObject({ ships: [], tally: { handled: 1 } })
    // Too fast: it runs through and out again.
    expect(pass(bound(2), 4).events).toEqual([])
    expect(range(pass(bound(2), 4).world.ships[0])).toBeGreaterThan(0.5)
  })

  it('lets a ship out within 15 degrees of its bearing, and counts it as strayed anywhere else', () => {
    const out = (to, given = {}) => pass(quiet([ship('K', { to, x: 11.9, y: 0, course: 90, ...given })]), 1)
    expect(named(out(90).events, 'handled')).toHaveLength(1)
    expect(named(out(105).events, 'handled')).toHaveLength(1)
    expect(named(out(110).events, 'strayed')).toMatchObject([{ ship: { letter: 'K' } }])
    expect(out(110).world.tally).toMatchObject({ handled: 0, strayed: ['K-SHIP'], incidents: [] })
    expect(named(out(null).events, 'strayed')).toHaveLength(1)
  })

  it('counts a near miss within a mile once, until the two have been a mile and a half apart', () => {
    const pair = quiet([ship('K', { x: 0, y: 6, course: 90, speed: 0 }), ship('M', { x: 0.7, y: 6, course: 90, speed: 0 })])
    const first = pass(pair, 5)
    expect(named(first.events, 'near')).toMatchObject([{ ships: ['K', 'M'] }])
    expect(first.world.tally.near).toBe(1)
    const comesBack = (world, sweeps) => {
      const [still, other] = world.ships
      return pass({ ...world, ships: [still, { ...other, course: 270, speed: 1, wanted: { course: 270, speed: 1 } }] }, sweeps)
    }
    const less = pass(first.world, 2, { M: { speed: 1 } })
    expect(named(comesBack(less.world, 2).events, 'near')).toEqual([])
    const away = pass(first.world, 5, { M: { speed: 1 } })
    expect(named(comesBack(away.world, 4).events, 'near')).toHaveLength(1)
  })

  it('takes both ships of a collision and the ship on a shoal off the radar', () => {
    const crash = pass(quiet([ship('K', { x: -1, y: 6, course: 90 }), ship('M', { x: 1, y: 6, course: 270 }), ship('T', { x: 5, y: 5 })]), 3)
    expect(named(crash.events, 'incident')).toMatchObject([{ ships: ['K', 'M'], aground: false }])
    expect(letters(crash.world)).toBe('T')
    const shoal = pass(quiet([ship('K', { x: 5, y: 3, course: 0 })], { shoals: [{ x: 5, y: 5, radius: 1 }] }), 4)
    expect(named(shoal.events, 'incident')).toMatchObject([{ ships: ['K'], aground: true }])
    expect(shoal.world.ships).toEqual([])
  })

  it('calls it an incident within half a mile, and a near miss above it', () => {
    const passing = (miles) => pass(quiet([ship('K', { x: -1, y: 6, course: 90 }), ship('M', { x: 1, y: 6 + miles, course: 270 })]), 4).events.map(({ type }) => type)
    expect([passing(0.45), passing(0.55), passing(0.95), passing(1.05)].map((types) => types.filter((type) => type !== 'warning')))
      .toEqual([['near', 'incident'], ['near'], ['near'], []])
  })

  it('relieves you at the third incident', () => {
    const aground = ['K', 'M', 'T'].map((letter, index) => ship(letter, { x: 5, y: 3 - 2 * index, course: 0 }))
    const { world, events } = pass(quiet(aground, { shoals: [{ x: 5, y: 5, radius: 1 }] }), 30)
    expect([world.over, world.tally.incidents.length]).toEqual(['RELIEVED', 3])
    expect(events.at(-1)).toEqual({ type: 'end', over: 'RELIEVED' })
    expect(world.sweep).toBeLessThan(30)
  })

  it('leaves ships near the station to the pilots', () => {
    const { events } = pass(quiet([ship('K', { x: 0, y: 0.1, speed: 0 }), ship('M', { x: 0.1, y: 0, speed: 0, to: 90 })]), 3)
    expect(events.filter(({ type }) => type !== 'handled')).toEqual([])
  })

  it('stops every ship within 4 miles at the sound of the horn', () => {
    const at = (letter, y) => ship(letter, { y, speed: 3, course: 90 })
    const { world, events } = pass(quiet([at('K', 2), at('M', 3.9), at('T', 5)]), 1, { horn: true, K: { speed: 2 } })
    expect(world.ships.map(({ speed }) => speed)).toEqual([0, 0, 3])
    expect(named(events, 'horn')).toEqual([{ type: 'horn', stopped: 2 }])
    // The answer tells what the ship will do, not what it was told.
    expect(named(events, 'order')).toMatchObject([{ ship: { letter: 'K' }, speed: 0 }])
    expect(pass(world, 5).world.ships.map(({ speed }) => speed)).toEqual([0, 0, 3])
  })

  it('works the generator: 20 %, 3 % a ship, 50 % for the horn, which goes down by 5 % a sweep', () => {
    const far = quiet(['K', 'M'].map((letter, index) => ship(letter, { x: 5 * index, y: 8, speed: 0 })))
    expect([generator(quiet([])), generator(far), hornReady(far)]).toEqual([20, 26, true])
    let { world } = sweep(far, { horn: true })
    const seen = [[generator(world), hornReady(world)]]
    for (let index = 0; index < 11; index += 1) {
      world = sweep(world).world
      seen.push([generator(world), hornReady(world)])
    }
    expect(seen.map(([percent]) => percent)).toEqual([76, 71, 66, 61, 56, 51, 46, 41, 36, 31, 26, 26])
    expect(seen.map(([, ready]) => ready).indexOf(true)).toBe(6)
    // Not ready: nothing stops, and nothing is added.
    const early = sweep(sweep(far, { horn: true }).world, { horn: true })
    expect([named(early.events, 'horn'), generator(early.world)]).toEqual([[], 71])
  })
})

describe('SW-10 the traffic', () => {
  it('starts with three ships, at about 7 and 10 miles and at the rim, clear of the shoals', () => {
    for (const seed of SEEDS) {
      const { ships, shoals } = createWatch(seed)
      const [near, middle, rim] = ships.map(range)
      expect([Math.abs(near - 7) < 0.6, Math.abs(middle - 10) < 0.6, Math.round(rim * 1000)]).toEqual([true, true, 12000])
      for (const one of ships) for (const shoal of shoals) expect(between(one, shoal)).toBeGreaterThan(shoal.radius + 1.5)
    }
  })

  it('has two shoals, 3.5 to 7.5 miles from the station and apart from each other', () => {
    const places = new Set()
    for (const seed of SEEDS) {
      const { shoals } = createWatch(seed)
      expect(shoals).toHaveLength(2)
      for (const shoal of shoals) {
        expect(range(shoal)).toBeGreaterThanOrEqual(3.5)
        expect(range(shoal)).toBeLessThanOrEqual(7.5)
        expect(shoal.radius).toBeCloseTo(1, 0)
      }
      expect(between(...shoals)).toBeGreaterThan(4)
      places.add(shoals[0].x)
    }
    expect(places.size).toBe(SEEDS.length)
  })

  it('brings ships at the pace of the rules, never more than 8, none in the last 30 sweeps', () => {
    const gaps = { first: [], second: [] }
    for (const seed of SEEDS.slice(0, 60)) {
      // Whoever comes is waved through at once, so that there is always room and nothing goes wrong.
      let world = { ...createWatch(seed), ships: [], shoals: [] }
      let last = 0
      while (!world.over) {
        const { world: next, events } = sweep(world)
        const come = events.filter(({ type }) => type === 'contact' || type === 'leaving')
        expect(come.length).toBeLessThanOrEqual(1)
        if (come.length > 0) {
          expect(next.sweep).toBeLessThanOrEqual(90)
          gaps[last < 60 ? 'first' : 'second'].push(next.sweep - last)
          last = next.sweep
        }
        world = { ...next, ships: [] }
      }
    }
    expect([Math.min(...gaps.first), Math.max(...gaps.first)]).toEqual([4, 7])
    expect([Math.min(...gaps.second), Math.max(...gaps.second)]).toEqual([2, 4])
  })

  it('brings them as the rules say: from the rim, or from the station with a bearing to leave on', () => {
    const seen = { contact: 0, leaving: 0 }
    const wrong = []
    const check = (isRight, ...what) => { if (!isRight) wrong.push(what.join(' ')) }
    for (const { seed, steps } of WATCHES) {
      for (const { world, events } of steps) {
        check(world.ships.length <= 8 && new Set(letters(world)).size === world.ships.length, seed, world.sweep, letters(world))
        for (const { type, ship: one } of events) {
          if (type !== 'contact' && type !== 'leaving') continue
          seen[type] += 1
          const others = world.ships.filter(({ letter }) => letter !== one.letter)
          const what = [seed, world.sweep, type, one.name]
          check(one.speed === 2 && one.since === world.sweep && Number.isInteger(one.course), ...what, 'starts wrongly')
          if (type === 'contact') {
            check(one.to === null && Math.round(range(one) * 1000) === 12000, ...what, 'is not at the rim')
            check(Math.abs(((one.course - bearingOf(one) + 720) % 360) - 180) <= 30.5, ...what, 'is too far off')
            check(others.every((other) => between(one, other) >= 3), ...what, 'has no room')
          } else {
            check(one.x === 0 && one.y === 0 && one.to % 10 === 0 && one.to < 360, ...what, 'is not at the station')
            check(others.every((other) => range(other) >= 1.2), ...what, 'leaves into somebody')
          }
        }
      }
      const { names } = steps.at(-1).world.tally
      check(new Set(names).size === names.length, seed, 'has a name twice')
    }
    expect(wrong).toEqual([])
    // About as many of one kind as of the other.
    expect(seen.contact / (seen.contact + seen.leaving)).toBeGreaterThan(0.4)
    expect(seen.leaving / (seen.contact + seen.leaving)).toBeGreaterThan(0.4)
  })
})

describe('SW-12 warnings', () => {
  const key = ({ kind, type, ships }) => `${kind ?? type} ${ships.join()}`

  it('names what comes, the worst first and then the soonest', () => {
    const world = quiet([ship('K', { x: -2, y: 6, course: 90, speed: 1 }), ship('M', { x: -1.6, y: 6.6, course: 90, speed: 1 }), ship('T', { x: 5, y: 2.9, course: 0 })],
      { shoals: [{ x: 5, y: 5, radius: 1 }] })
    expect(forecast({ ...world, near: {} })).toMatchObject([{ kind: 'incident', ships: ['T'], aground: true, in: 3 }, { kind: 'near', ships: ['K', 'M'], in: 1 }])
    const meeting = quiet([ship('K', { x: -2, y: 6, course: 90 }), ship('M', { x: 1, y: 6.7, course: 270 })])
    expect(forecast(meeting)).toMatchObject([{ kind: 'near', ships: ['K', 'M'], in: 3 }])
    expect(forecast(meeting)[0].miles).toBeCloseTo(0.7)
  })

  it('counts on the orders that ships have taken already', () => {
    const world = pass(quiet([ship('K', { x: 5, y: 2, course: 0 })], { shoals: [{ x: 5, y: 5, radius: 1 }] }), 1, { K: { course: 90 } }).world
    expect(world.warnings).toEqual([])
  })

  it('tells of each once as an event, and keeps it in the world while it holds', () => {
    const { world, events } = pass(quiet([ship('K', { x: 5, y: 1, course: 0 })], { shoals: [{ x: 5, y: 5, radius: 1 }] }), 5)
    expect(named(events, 'warning')).toHaveLength(1)
    expect(world.warnings).toMatchObject([{ ships: ['K'] }])
  })

  it('comes true if nobody acts, and nothing happens without one, over 200 seeds', () => {
    let warned = 0
    let happened = 0
    const wrong = []
    for (const { seed, steps } of WATCHES) {
      const silence = silenceOf(seed)
      const happenings = steps.flatMap(({ world, events }) =>
        events.filter(({ type }) => type === 'near' || type === 'incident').map(({ type, ships }) => ({ ships, type, key: key({ type, ships }), when: world.sweep })))
      const end = steps.at(-1).world.sweep
      for (const { world } of steps.slice(silence)) {
        for (const warning of world.warnings) {
          warned += 1
          const due = world.sweep + warning.in
          // A ship that was not there yet may have taken one of the two away, or a third incident ended the watch.
          const isDisturbed = due > end || happenings.some(({ type, ships, key: other, when }) =>
            type === 'incident' && when <= due && other !== key(warning) && ships.some((letter) => warning.ships.includes(letter)))
          const isTrue = happenings.some((one) => one.key === key(warning) && one.when === due)
          if (!isTrue && !isDisturbed) wrong.push(`${seed}: warned at ${world.sweep} of ${key(warning)} in ${warning.in}`)
        }
      }
      for (const event of happenings.filter(({ when }) => when >= silence + 5)) {
        const there = letters(steps[event.when - 5].world)
        const arrived = steps.at(event.when - 5).world.ships.filter(({ letter }) => event.ships.includes(letter))
        const isSame = arrived.every(({ letter, name }) => steps[event.when - 1].world.ships.find((one) => one.letter === letter)?.name === name)
        if (!event.ships.every((letter) => there.includes(letter)) || !isSame) continue
        happened += 1
        for (const ago of [1, 2, 3, 4, 5]) {
          const isTold = steps[event.when - ago].world.warnings.some((one) => key(one) === event.key && one.in === ago)
          if (!isTold) wrong.push(`${seed}: ${event.key} at ${event.when}, not told ${ago} before`)
        }
      }
    }
    expect(wrong).toEqual([])
    expect(warned).toBeGreaterThan(500)
    expect(happened).toBeGreaterThan(150)
  })
})

describe('SW-23 the way ahead of a ship', () => {
  it('is the one that it sails, turn and change of speed included', () => {
    const order = { course: 200, speed: 3 }
    let { world } = pass(quiet([ship('K', { x: -8, y: 6, course: 90, speed: 1 })]), 0)
    let ahead = { ...world.ships[0], wanted: order }
    for (let sweeps = 0; sweeps < 10; sweeps += 1) {
      world = sweep(world, sweeps === 0 ? { K: order } : {}).world
      ahead = onward(ahead)
      const [{ x, y, course, speed }] = world.ships
      expect(ahead).toMatchObject({ x, y, course, speed })
    }
  })
})

describe('SW-17 the echo that does not answer', () => {
  it('comes once in each of 200 seeds, between 01:20 and 02:10, for 20 to 35 sweeps', () => {
    for (const seed of SEEDS) {
      let world = { ...createWatch(seed), ships: [], next: Infinity }
      const track = []
      for (; !world.over; world = sweep(world).world) if (hasEcho(world)) track.push({ ...world.echo, sweep: world.sweep })
      const first = track[0]
      expect(first.sweep).toBeGreaterThanOrEqual(20)
      expect(first.sweep).toBeLessThanOrEqual(70)
      expect(track.at(-1).sweep - first.sweep + 1).toBe(track.length)
      expect(track.length).toBeGreaterThanOrEqual(20)
      expect(track.length).toBeLessThanOrEqual(35)
      expect(range(first)).toBeCloseTo(12)
      const step = { x: track[1].x - first.x, y: track[1].y - first.y }
      expect(Math.hypot(step.x, step.y)).toBeCloseTo(0.2)
      const isStraight = track.every((place, index) => Math.hypot(place.x - first.x - step.x * index, place.y - first.y - step.y * index) < 1e-6)
      expect([isStraight, track.every((place) => range(place) < 12.001)]).toEqual([true, true])
      const past = Math.abs(first.x * step.y - first.y * step.x) / 0.2
      expect(past).toBeGreaterThanOrEqual(3)
      expect(past).toBeLessThanOrEqual(6)
    }
  })

  it('leaves the watch of the ships as it is, sweep for sweep', () => {
    const wrong = []
    for (const { seed, steps } of WATCHES) {
      let without = { ...createWatch(seed), echo: null }
      for (const { world } of steps.slice(1)) {
        without = sweep(without, without.sweep < silenceOf(seed) ? wild(seed, without) : {}).world
        if (JSON.stringify([world.ships, world.next, world.heat, world.warnings]) !== JSON.stringify([without.ships, without.next, without.heat, without.warnings])) wrong.push(`${seed} ${world.sweep}`)
      }
      if (JSON.stringify({ ...steps.at(-1).world, echo: null }) !== JSON.stringify(without)) wrong.push(`${seed} at the end`)
    }
    expect(wrong).toEqual([])
  })

  it('may be spoken to, which changes nothing', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      let [world, spoken] = [createWatch(seed), createWatch(seed)]
      while (!world.over) [world, spoken] = [sweep(world).world, sweep(spoken, { '*': {} }).world]
      expect(spoken).toEqual(world)
    }
  })

  it('does not answer, does not stop, and is nobody for the generator and the warnings', () => {
    const echo = { x: 0, y: 3, course: 90, from: 0, until: 30, isSeen: false }
    const alone = quiet([], { echo, sweep: 1 })
    expect(generator(alone)).toBe(20)
    const { world, events } = pass(alone, 2, { '*': {}, horn: true })
    expect(named(events, 'silence')).toHaveLength(1)
    expect(named(events, 'horn')).toEqual([{ type: 'horn', stopped: 0 }])
    expect(world.echo.x).toBeCloseTo(0.4)
    const met = pass(quiet([ship('K', { x: 0.5, y: 3, speed: 0 }), ship('M', { x: 1.6, y: 3, speed: 0 })], { echo, sweep: 1 }), 6)
    expect(met.world.warnings).toEqual([])
    expect(met.events).toEqual([{ type: 'nothing', ship: met.world.ships[0] }])
  })
})

describe('SW-13 the tally', () => {
  it('is that of what has happened', () => {
    for (const { steps } of WATCHES.slice(0, 60)) {
      const events = steps.flatMap((step) => step.events)
      const { tally, ships } = steps.at(-1).world
      expect(tally.handled).toBe(named(events, 'handled').length)
      expect(tally.near).toBe(named(events, 'near').length)
      expect(tally.incidents.length).toBe(named(events, 'incident').length)
      expect(tally.strayed).toEqual(named(events, 'strayed').map(({ ship: one }) => one.name))
      const lost = tally.incidents.reduce((sum, { names }) => sum + names.length, 0)
      expect(tally.handled + tally.strayed.length + lost + ships.length).toBe(tally.names.length)
      expect(tally.approaches).toHaveLength(steps.length - 1)
      expect(tally.closest?.miles ?? Infinity).toBe(Math.min(...tally.approaches))
    }
  })

  it('remembers which two came closest, and when', () => {
    const { world } = pass(quiet([ship('K', { x: -2, y: 6, course: 90 }), ship('M', { x: 1, y: 6.7, course: 270 })]), 10)
    expect(world.tally.closest).toMatchObject({ names: ['K-SHIP', 'M-SHIP'], sweep: 4 })
    expect(world.tally.closest.miles).toBeCloseTo(0.7)
  })
})
