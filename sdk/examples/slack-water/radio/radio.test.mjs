import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { dice } from '../harbour/dice.mjs'
import { listen, SILENT } from './radio.mjs'
import { pass, quiet, ship } from '../testing/worlds.mjs'
import { MANNERS, NEWS, REMARK_LETTERS, SEES_NOTHING } from './voices.mjs'
import { createWatch, sweep } from '../harbour/world.mjs'

// Whole watches are played here; on a busy machine that takes a while.
vi.setConfig({ testTimeout: 60_000 })

const HARBOUR = join(import.meta.dirname, '..', 'harbour')
const SPEEDS = ['STOP', 'SLOW', 'HALF', 'FULL']
const TOLD = { 0: /STOP/, 1: /SLOW/, 2: /HALF/, 3: /FULL/ }
const manners = Object.entries(MANNERS)
const remarks = manners.flatMap(([, { remarks: list }]) => list)

/** A whole watch with some orders, and what was on the radio after each sweep. */
function hear(seed) {
  let world = createWatch(seed)
  let radio = SILENT
  const steps = []
  while (!world.over) {
    const roll = dice(seed, 'hand', world.sweep)
    const one = world.ships[Math.floor(roll() * world.ships.length)]
    const orders = one && roll() < 0.4 ? { [one.letter]: { course: Math.floor(roll() * 360), ...(roll() < 0.5 && { speed: Math.floor(roll() * 4) }) } } : {}
    const { world: next, events } = sweep(world, orders)
    const heard = listen(radio, next, events)
    steps.push({ world: next, events, orders, said: heard.lines.slice(radio.lines.length) })
    world = next
    radio = heard
  }
  return { steps, radio }
}
const WATCHES = Array.from({ length: 200 }, (_, index) => hear(index + 1))

describe('SW-16 what is said on the radio', () => {
  it.each(manners)('%s answers every kind of order with what it will do, in at most 27 letters', (_name, { answers }) => {
    for (const [speed, name] of SPEEDS.entries()) {
      for (const say of answers.speed[name]) expect(say).toMatch(TOLD[speed])
      for (const say of answers.both) expect(say.replace('{COURSE}', '270').replace('{SPEED}', name)).toMatch(TOLD[speed])
    }
    for (const say of [...answers.course, ...answers.both]) expect(say).toContain('{COURSE}')
    const longest = [...Object.values(answers.speed).flat(), ...answers.course, ...answers.both]
      .map((say) => say.replaceAll('{COURSE}', '270').replaceAll('{SPEED}', 'SLOW'))
    for (const say of longest) expect(say, say).toMatch(/^[A-Z0-9 .,?'!-]{3,27}$/)
  })

  it('has five manners, and all of them are on the radio', () => {
    expect(manners.map(([name]) => name)).toEqual(['brisk', 'oldHand', 'worried', 'formal', 'tired'])
    const said = WATCHES.flatMap(({ radio }) => radio.said)
    for (const [name, { remarks: list }] of manners) expect(list.some((one) => said.includes(one)), name).toBe(true)
  })

  it('answers every order once, in the manner of the ship, with the course and the speed it was told', () => {
    let answered = 0
    const wrong = []
    for (const { steps } of WATCHES) {
      for (const { world, events, orders, said } of steps) {
        for (const [letter, { course, speed }] of Object.entries(orders)) {
          answered += 1
          const lines = said.filter(({ text }) => text.startsWith(`${letter}: `) && !remarks.includes(text.slice(3)) && text.slice(3) !== SEES_NOTHING)
          const text = lines[0]?.text ?? ''
          const isRight = lines.length === 1 && text.includes(String(course).padStart(3, '0')) && (speed === undefined || TOLD[speed].test(text))
          if (!isRight) wrong.push(`${world.seed} ${world.sweep} ${letter} ${course} ${speed}: ${lines.map((line) => line.text).join('|')}`)
        }
        if (events.filter(({ type }) => type === 'order').length !== Object.keys(orders).length) wrong.push('an order was lost')
      }
    }
    expect(wrong).toEqual([])
    expect(answered).toBeGreaterThan(1000)
  })

  it('keeps remarks to their limits: 27 letters, 8 sweeps apart, never with a warning, never twice', () => {
    for (const one of remarks) expect(one, one).toMatch(new RegExp(`^[A-Z0-9 .,?'!-]{4,${REMARK_LETTERS}}$`))
    expect(REMARK_LETTERS).toBe(27)
    expect(new Set(remarks).size).toBe(remarks.length)
    const wrong = []
    let heard = 0
    for (const { steps } of WATCHES) {
      const said = steps.flatMap(({ world, said: lines }) => lines.filter(({ text }) => remarks.includes(text.slice(3))).map(({ text }) => ({ text: text.slice(3), world })))
      heard += said.length
      said.forEach(({ world, text }, index) => {
        if (index > 0 && world.sweep - said[index - 1].world.sweep < 8) wrong.push(`${world.seed} ${world.sweep} too soon`)
        if (world.warnings.length > 0) wrong.push(`${world.seed} ${world.sweep} during a warning`)
        if (said.findIndex((one) => one.text === text) !== index) wrong.push(`${world.seed} ${world.sweep} twice: ${text}`)
      })
    }
    expect(wrong).toEqual([])
    // Now and then: neither silence nor chatter.
    expect(heard / WATCHES.length).toBeGreaterThan(1)
    expect(heard / WATCHES.length).toBeLessThan(12)
  })

  it('has a stream of its own: the world never sees the radio, and the same watch says the same', () => {
    expect(hear(12)).toEqual(hear(12))
    // A new line can change the traffic only if the world knows of the radio. What it imports, and what that imports:
    const known = new Set(['world.mjs'])
    for (const name of known) {
      for (const [, other] of readFileSync(join(HARBOUR, name), 'utf8').matchAll(/from '(?:\.\/)?(\.*[^']+)'/g)) known.add(other)
    }
    expect([...known].sort()).toEqual([
      'dice.mjs', 'echo.mjs', 'generator.mjs', 'names.mjs', 'rules.mjs', 'sail.mjs', 'ships.mjs', 'tally.mjs', 'traffic.mjs', 'warnings.mjs', 'ways.mjs', 'world.mjs',
    ])
  })

  it('has no remark that sounds like a report of what a ship does', () => {
    for (const one of remarks) expect(one).not.toMatch(/HOLDING|TURNING|STEERING|SLOW|HALF|FULL|STOP|COURSE|\d/)
  })

  it('tells the news of the harbour in the room that the column has', () => {
    const long = { name: 'CORMORANT', letter: 'C', to: 90 }
    const events = [
      { type: 'contact', ship: long }, { type: 'leaving', ship: long }, { type: 'handled', ship: long }, { type: 'handled', ship: { ...long, to: null } },
      { type: 'strayed', ship: long }, { type: 'near', ships: ['K', 'M'], miles: 0.48 }, { type: 'incident', ships: ['K', 'M'], names: ['KITTIWAKE', 'MARGIT'], aground: false },
      { type: 'incident', ships: ['C'], names: ['CORMORANT'], aground: true }, { type: 'horn', stopped: 8 }, { type: 'horn', stopped: 1 }, { type: 'silence' },
    ]
    const { lines } = listen(SILENT, quiet([]), events)
    expect(lines.map(({ text }) => text)).toEqual([
      'NEW CONTACT, CORMORANT', 'CORMORANT CASTS OFF FOR 090', 'CORMORANT IS OUT AND AWAY', 'CORMORANT IS IN', 'CORMORANT HAS STRAYED',
      'NEAR MISS, K AND M', 'K AND M HAVE COLLIDED', 'CORMORANT IS AGROUND', 'HORN. 8 SHIPS STOP', 'HORN. 1 SHIP STOPS', '* NO ANSWER',
    ])
    for (const { text } of lines) expect(text.length).toBeLessThanOrEqual(30)
  })
})

describe('SW-17 the echo on the radio', () => {
  it('is seen by nobody, once', () => {
    const echo = { x: 0, y: 3, course: 90, from: 0, until: 30, isSeen: false }
    const { world, events } = pass(quiet([ship('K', { x: 0.5, y: 3, speed: 0 })], { echo, sweep: 1 }), 5)
    const { lines } = listen(SILENT, world, events)
    expect(lines.filter(({ text }) => text === `K: ${SEES_NOTHING}`)).toHaveLength(1)
    expect(SEES_NOTHING).toBe('WE SEE NOTHING THERE')
  })

  it('is explained by no voice', () => {
    const all = JSON.stringify([MANNERS, NEWS]).replaceAll('* NO ANSWER', '')
    expect(all).not.toMatch(/\*|ECHO|GHOST|UNKNOWN|NO NAME/)
  })
})
