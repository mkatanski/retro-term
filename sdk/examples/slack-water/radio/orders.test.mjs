import { describe, expect, it } from 'vitest'
import { readOrder } from './orders.mjs'
import { quiet, ship } from '../testing/worlds.mjs'

const world = quiet([ship('K', { course: 100 }), ship('H', { x: 5, course: 10 }), ship('S', { x: -5 })])
const read = (line, pending = {}) => readOrder(line, world, pending)

describe('SW-20 orders', () => {
  it.each([
    ['K 270', { ship: 'K', course: 270 }],
    ['K 000', { ship: 'K', course: 0 }],
    ['K 90', { ship: 'K', course: 90 }],
    ['K 359', { ship: 'K', course: 359 }],
    ['K +20', { ship: 'K', course: 120 }],
    ['K -20', { ship: 'K', course: 80 }],
    ['H -20', { ship: 'H', course: 350 }],
    ['K STOP', { ship: 'K', speed: 0 }],
    ['K SLOW', { ship: 'K', speed: 1 }],
    ['K HALF', { ship: 'K', speed: 2 }],
    ['K FULL', { ship: 'K', speed: 3 }],
    ['K 270 SLOW', { ship: 'K', course: 270, speed: 1 }],
    ['K +20 STOP', { ship: 'K', course: 120, speed: 0 }],
    ['K SLOW 270', { ship: 'K', course: 270, speed: 1 }],
    ['H HALF', { ship: 'H', speed: 2 }],
    ['S SLOW', { ship: 'S', speed: 1 }],
    ['HORN', { command: 'horn' }],
    ['PAUSE', { command: 'pause' }],
    ['HELP', { command: 'help' }],
    ['QUIT', { command: 'quit' }],
  ])('reads %s, also in lower case, without spaces and with too many', (line, order) => {
    expect([read(line), read(line.toLowerCase()), read(line.replaceAll(' ', '')), read(`  ${line.replaceAll(' ', '   ')} `)]).toEqual([order, order, order, order])
  })

  it('counts a turn from the course the ship was told last, so that several add up', () => {
    const turning = quiet([ship('K', { course: 100, wanted: { course: 200, speed: 2 } })])
    expect(readOrder('K +10', turning, {})).toEqual({ ship: 'K', course: 210 })
    expect(readOrder('K +10', turning, { K: { course: 210 } })).toEqual({ ship: 'K', course: 220 })
    expect(readOrder('K +10', turning, { K: { speed: 1 } })).toEqual({ ship: 'K', course: 210 })
  })

  it('takes an order to the echo while it is there', () => {
    const echo = { x: 1, y: 5, course: 0, from: 0, until: 9, isSeen: false }
    expect(readOrder('* 270', { ...world, echo }, {})).toEqual({ ship: '*', course: 270 })
    expect(readOrder('* +20 slow', { ...world, echo }, {})).toMatchObject({ ship: '*', speed: 1 })
  })
})

describe('SW-23 a line that names no ship', () => {
  it.each([
    ['270', { ship: 'K', course: 270 }],
    ['+20', { ship: 'K', course: 120 }],
    ['SLOW', { ship: 'K', speed: 1 }],
    ['270 SLOW', { ship: 'K', course: 270, speed: 1 }],
    ['SLOW 270', { ship: 'K', course: 270, speed: 1 }],
    // Another ship, although every one of these could begin with the letter of one.
    ['H HALF', { ship: 'H', speed: 2 }],
    ['S SLOW', { ship: 'S', speed: 1 }],
    ['HORN', { command: 'horn' }],
    ['X 270', { problem: 'NO SHIP X' }],
  ])('%s, with K selected', (line, order) => {
    expect(readOrder(line, world, {}, 'K')).toEqual(order)
  })
})

describe('SW-21 what cannot be read is answered', () => {
  it.each([
    ['X 270', 'NO SHIP X'],
    ['X', 'NO SHIP X'],
    ['* 270', 'NO SHIP *'],
    ['K 360', 'COURSE IS 000 TO 359'],
    ['K 999 SLOW', 'COURSE IS 000 TO 359'],
    ['K 1000', 'COURSE IS 000 TO 359'],
    // Half a circle has no shorter way: nobody could say whether it goes to port or to starboard.
    ['K +180', 'A TURN IS 0 TO 179 DEGREES'],
    ['K -999', 'A TURN IS 0 TO 179 DEGREES'],
    ['K', 'WHAT SHALL K DO? TRY K 270'],
    ['270', 'WHICH SHIP? TRY K 270'],
    ['SLOW', 'WHICH SHIP? TRY K SLOW'],
    ['K 27O', 'SAY AGAIN? TRY K 270 SLOW'],
    ['K 270 270', 'COURSE IS 000 TO 359'],
    ['K SLOW FULL', 'SAY AGAIN? TRY K 270 SLOW'],
    ['K FAST', 'SAY AGAIN? TRY K 270 SLOW'],
    ['K +', 'SAY AGAIN? TRY K 270 SLOW'],
    ['Ł 270', 'SAY AGAIN? TRY K 270 SLOW'],
    ['HELLO', 'SAY AGAIN? TRY K 270 SLOW'],
    ['\u{1f6a2}', 'SAY AGAIN? TRY K 270 SLOW'],
  ])('%s: %s', (line, problem) => {
    const before = JSON.stringify(world)
    expect(read(line)).toEqual({ problem })
    expect(read(line.toLowerCase())).toEqual({ problem })
    expect(JSON.stringify(world)).toBe(before)
    expect(problem.length).toBeLessThanOrEqual(36)
  })

  it('says that the horn is not ready', () => {
    expect(readOrder('horn', { ...world, heat: 50 }, {})).toEqual({ problem: 'THE HORN IS NOT READY' })
  })
})
