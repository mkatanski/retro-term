import { describe, expect, it, vi } from 'vitest'
import { SILENT } from '../radio/radio.mjs'
import { flaws, textOf, texts } from '../testing/pages.mjs'
import { pass, quiet, ship } from '../testing/worlds.mjs'
import { createWatch, sweep } from '../harbour/world.mjs'
import { draw } from './draw.mjs'
import { HELP } from './help.mjs'

// Whole watches are played here; on a busy machine that takes a while.
vi.setConfig({ testTimeout: 60_000 })

const view = (world, given = {}) => ({ world, radio: SILENT, pending: {}, selected: null, typed: '', note: null, calm: false, cover: null, columns: 80, rows: 24, ...given })
const page = (world, given) => draw(view(world, given))
const shoals = [{ x: -6, y: -1, radius: 1 }, { x: 4, y: -5, radius: 1 }]
/** The world of the picture in the PRD. */
const harbour = quiet([
  ship('K', { name: 'KITTIWAKE', x: -3.47, y: -5.14, course: 34 }), ship('M', { name: 'MARGIT', x: -3.89, y: -3.15, course: 146 }),
  ship('B', { name: 'BRANTA', x: 9.19, y: 1.95, course: 80, speed: 3, to: 90 }), ship('T', { name: 'TERN', x: -2.74, y: 3.05, course: 140, speed: 1 }),
  ship('O', { name: 'OLD ANNA', x: 2.41, y: 11.35, course: 190 }),
], { shoals, sweep: 74, echo: { x: 6.68, y: 5.41, course: 0, from: 70, until: 99, isSeen: false }, tally: { ...createWatch(1).tally, handled: 9, near: 1 } })

describe('SW-30 the page of a watch', () => {
  it('has everything of the picture in the PRD at 80 by 24', () => {
    const lines = page(harbour, { radio: { ...SILENT, lines: [{ sweep: 71, text: 'T: SLOW. NO HURRY, STATION' }, { sweep: 74, text: 'NEW CONTACT, OLD ANNA' }] }, typed: 'K 340' })
    const text = textOf(lines)
    expect(flaws(lines, 80, 24)).toEqual([])
    for (const part of [
      'SLACK WATER   02:14   LEFT 0:46   HANDLED 9   NEAR 1   INCIDENTS 0 OF 3', 'SHIP        BRG  RNG  CRS SPD  TO',
      'K KITTIWAKE 214  6.2  034 HALF MOUTH', 'B BRANTA    078  9.4  080 FULL 090', 'O OLD ANNA  012 11.6  190 HALF MOUTH', '* -------   051  8.6  --- ---- -----',
      '02:11 T: SLOW. NO HURRY, STATION', '02:14 NEW CONTACT, OLD ANNA', 'GENERATOR  35 %', 'HORN READY', '> K 340_',
    ]) expect(text).toContain(part)
  })

  it('has the ships, the echo, the station and the shoals where they are, north up', () => {
    const rows = texts(page(harbour))
    const at = (letter) => {
      const row = rows.findIndex((line, index) => index > 0 && line.slice(0, 43).includes(letter))
      return [rows[row].indexOf(letter), row]
    }
    expect(at('+')).toEqual([21, 11])
    const [k, m, b, t, o, echo] = ['K', 'M', 'B', 'T', 'O', '*'].map(at)
    expect([k[0] < 21 && k[1] > 11, m[0] < 21 && m[1] > 11, b[0] > 34 && b[1] < 11, t[0] < 21 && t[1] < 11, o[0] > 21 && o[1] < 3, echo[0] > 30 && echo[1] < 9]).toEqual(Array(6).fill(true))
    expect(rows[12].slice(8, 14)).toContain('###')
  })

  it('shows ships that are in the same place side by side', () => {
    const rows = texts(page(quiet([ship('K', { x: 3, y: 6 }), ship('M', { x: 3.1, y: 6 }), ship('T', { x: 3, y: 6.1 })])))
    expect(rows.map((line) => line.slice(0, 43)).join('')).toMatch(/KMT/)
  })

  it('has room for eight ships and the echo, with radio, generator and horn', () => {
    const eight = [...'ABCDEFGH'].map((letter, index) => ship(letter, { x: index - 4, y: 8 }))
    const lines = Array.from({ length: 9 }, (_, index) => ({ sweep: index, text: `LINE ${index}` }))
    const text = textOf(page({ ...harbour, ships: eight }, { radio: { ...SILENT, lines } }))
    for (const letter of 'ABCDEFGH') expect(text).toContain(`${letter} ${letter}-SHIP`)
    expect(text).toMatch(/\* -------/)
    // The latest lines, the oldest of them on top.
    expect(text.match(/LINE \d/g)).toEqual(['LINE 4', 'LINE 5', 'LINE 6', 'LINE 7', 'LINE 8'])
    expect(text).toContain('GENERATOR  44 %')
  })

  it('gives a larger window to the radar and to the radio', () => {
    const width = (columns, rows) => texts(page(harbour, { columns, rows })).find((line) => line.includes('SHIP  ')).indexOf('SHIP')
    expect([width(80, 24), width(80, 50), width(200, 24)]).toEqual([44, 44, 44])
    expect(width(140, 50)).toBeGreaterThan(90)
  })

  it('cuts nothing off at any width', () => {
    const wrong = []
    for (let columns = 80; columns <= 240; columns += 1) {
      const rows = texts(page(harbour, { columns, rows: 110, radio: { ...SILENT, lines: [{ sweep: 1, text: `${'X'.repeat(29)}Y` }] } }))
      const isWhole = [/MOUTH *$/, /\[=+ *\] *$/, /X{29}Y *$/].every((end) => rows.some((row) => end.test(row)))
      if (!isWhole) wrong.push(columns)
    }
    expect(wrong).toEqual([])
  })

  it('shows the orders that were sent last, when they are too many for the line', () => {
    const pending = Object.fromEntries([...'ABCDEF'].map((letter) => [letter, { course: 90, speed: 1 }]))
    expect(texts(page(harbour, { pending })).at(-1)).toMatch(/SENT F 090 SLOW, E 090 SLOW/)
  })

  it('says in a window that is too small which size it needs, and shows no ship', () => {
    for (const [columns, rows] of [[79, 24], [80, 23], [30, 5]]) {
      const text = textOf(page(harbour, { columns, rows }))
      expect(text).toContain('80 BY 24')
      expect(text).toContain(`${columns} BY ${rows}`)
      expect(text).not.toContain('KITTIWAKE')
    }
  })
})

describe('SW-23 what the selected ship will do', () => {
  const radar = (world, given) => texts(page(world, given)).slice(1, 22).map((line) => line.slice(0, 43))
  const marks = (world, given) => radar(world, given).flatMap((line, row) => [...line].flatMap((letter, column) => (letter === ':' ? [[column, row]] : [])))
  const alone = quiet([ship('K', { x: -8, y: 0, course: 90 }), ship('M', { x: 5, y: 8 })])

  it('is a row of marks on the radar, for this ship only', () => {
    expect(marks(alone)).toEqual([])
    const ahead = marks(alone, { selected: 'K' })
    // Ten sweeps at HALF are four miles, a third of the way from the station to the rim.
    expect(ahead.length).toBeGreaterThanOrEqual(6)
    for (const [column, row] of ahead) expect([column > 7 && column <= 14, row]).toEqual([true, 10])
  })

  it('bends as soon as an order is given, before the sweep ends', () => {
    const ahead = marks(alone, { selected: 'K', pending: { K: { course: 180 } } })
    expect(ahead.some(([, row]) => row > 11)).toBe(true)
    expect(ahead).not.toEqual(marks(alone, { selected: 'K' }))
    expect(marks(alone, { selected: 'K', pending: { M: { course: 180 } } })).toEqual(marks(alone, { selected: 'K' }))
  })

  it('hides no shoal and no ship, and ends at the rim', () => {
    const count = (world, given, letter) => radar(world, given).join('').split(letter).length
    const blocked = { ...alone, shoals: [{ x: -5.5, y: 0, radius: 1 }], ships: [...alone.ships, ship('T', { x: -7, y: 0 })] }
    for (const letter of ['#', 'T', 'M', '+']) expect(count(blocked, { selected: 'K' }, letter)).toBe(count(blocked, {}, letter))
    const leaving = quiet([ship('K', { x: 11, y: 0, course: 90, speed: 3 })])
    expect(marks(leaving, { selected: 'K' }).length).toBeLessThanOrEqual(2)
    // Nothing gets into the column beside the radar, except the words about the ship.
    const beside = (given) => texts(page(leaving, given)).slice(0, 23).filter((_line, row) => row !== 11).map((line) => line.slice(44))
    expect(beside({ selected: 'K' })).toEqual(beside({}))
  })

  it('ends at the station if the pilots will take the ship, and goes past it if it is too fast for them', () => {
    const past = (speed, to) => marks(quiet([ship('K', { x: -1, y: 0, course: 90, speed, to })]), { selected: 'K' }).filter(([column]) => column > 21).length
    expect([past(1, null), past(2, null) > 2, past(1, 90) > 0]).toEqual([0, true, true])
  })

  it('is in words below the table, with the course that leads to where it wants to go', () => {
    const below = (given) => texts(page(harbour, given))[11].slice(44).trimEnd()
    expect(below({ selected: 'K' })).toBe('K STEERS 034 HALF, MOUTH IS ON 034')
    expect(below({ selected: 'B' })).toBe('B STEERS 080 FULL, EXIT b IS ON 125')
    expect(below({ selected: 'K', pending: { K: { course: 20, speed: 1 } } })).toBe('K STEERS 020 SLOW, MOUTH IS ON 034')
    expect(below({})).toBe('TAB OR A LETTER SELECTS A SHIP')
  })

  it('gives the whole order when a ship is close to the station: whoever is faster than SLOW goes past the pilots', () => {
    const below = (miles, to) => texts(page(quiet([ship('K', { x: -miles, y: 0, course: 80, to })]), { selected: 'K' }))[11].slice(44).trimEnd()
    expect([below(2.1, null), below(1.9, null), below(1.9, 90)]).toEqual(['K STEERS 080 HALF, MOUTH IS ON 090', 'K STEERS 080 HALF, MOUTH: 090 SLOW', 'K STEERS 080 HALF, EXIT k IS ON 090'])
  })

  it('comes with the keys that change it, unless there is something else to say', () => {
    const last = (given) => texts(page(harbour, given)).at(-1).slice(44).trimEnd()
    expect(last({ selected: 'K' })).toBe('ARROWS STEER K. OR TYPE 270 SLOW')
    expect(last({ selected: 'K', pending: { K: { course: 20 } } })).toBe('SENT K 020')
    expect(last({ selected: 'K', note: 'NO SHIP X' })).toBe('NO SHIP X')
    expect(last({})).toBe('')
  })
})

describe('SW-24 where every ship wants to go', () => {
  const radar = (world, given) => texts(page(world, given)).slice(1, 22).map((line) => line.slice(0, 43))
  /** Where a small letter stands on the radar, without the word below the station. */
  const goals = (world, letter, given) => radar(world, given).flatMap((line, row) => [...line.replace('mouth', '     ')].flatMap((one, column) => (one === letter ? [[column, row]] : [])))
  const out = (letter, to, given = {}) => ship(letter, { x: 1, y: 2, to, ...given })

  it('is on the radar in small letters: the mouth below the station, and a letter on the rim for each ship that leaves', () => {
    const world = quiet([out('B', 90), out('K', 0, { x: -3 }), ship('M', { x: 5, y: 5 })])
    expect(radar(world)[11].slice(19, 24)).toBe('mouth')
    expect(goals(world, 'b')).toEqual([[42, 10]])
    expect(goals(world, 'k')).toEqual([[21, 0]])
    expect(goals(world, 'm')).toEqual([])
  })

  it('is as wide as the ship may miss it, once the ship is selected', () => {
    const world = quiet([out('B', 90), out('K', 0, { x: -3 })])
    const gate = goals(world, 'b', { selected: 'B' })
    // 15 degrees to either side are three miles: 2.6 rows of the radar.
    expect([...new Set(gate.map(([, row]) => row))]).toEqual([7, 8, 9, 10, 11, 12, 13])
    for (const [column] of gate) expect(column).toBeGreaterThanOrEqual(40)
    expect(goals(world, 'k', { selected: 'B' })).toHaveLength(1)
  })

  it('is there for each of several ships with the same goal, and never in the column beside the radar', () => {
    for (let to = 0; to < 360; to += 10) {
      const world = quiet([...'ABCD'].map((letter, index) => out(letter, to, { x: index })))
      for (const letter of 'abcd') expect(goals(world, letter), `${letter} on ${to}`).toHaveLength(1)
      expect(texts(page(world)).slice(1, 22).every((line) => line[43] === ' ')).toBe(true)
    }
  })

  it('hides no ship and no shoal', () => {
    const at = { x: 11.9, y: 0 }
    expect(radar(quiet([out('B', 90, at)])).join('')).toContain('B')
    const count = (world) => radar(world).join('').split('#').length
    expect(count({ ...harbour, ships: [] })).toBe(count(harbour))
  })

  it('stands in the table with the same letter, and in the words below it', () => {
    const lines = texts(page(harbour, { selected: 'B' })).map((line) => line.slice(44).trimEnd())
    expect(lines).toContain('B BRANTA    078  9.4  080 FULL 090 b')
    expect(lines).toContain('K KITTIWAKE 214  6.2  034 HALF MOUTH')
    expect(lines[11]).toBe('B STEERS 080 FULL, EXIT b IS ON 125')
  })

  it('is what the help begins with', () => {
    const text = HELP.join('\n')
    expect(text).toMatch(/EVERY SHIP HAS A GOAL OF ITS OWN.*\n.*SMALL LETTERS/)
    expect(HELP.find((line) => line.startsWith('TO 090 k'))).toMatch(/RIM AT k/)
  })
})

describe('SW-31 nothing is told by the look alone', () => {
  it('says every warning in words with a !, the worst first', () => {
    const near = pass(quiet([ship('K', { x: -2.8, y: 6, course: 90 }), ship('M', { x: 1, y: 6.74, course: 270 }), ship('T', { x: 5, y: 5 })]), 1).world
    const last = (world) => texts(page(world)).at(-2).trimEnd()
    expect(last(near)).toBe('! K AND M PASS AT 0.7 MILES IN 3 SWEEPS')
    const crash = pass(quiet([ship('K', { x: -1.6, y: 6, course: 90 }), ship('M', { x: 0.8, y: 6, course: 270 })]), 1).world
    expect(last(crash)).toBe('! K AND M COLLIDE IN 2 SWEEPS')
    const both = pass(quiet([ship('K', { x: -2, y: 6, course: 90 }), ship('M', { x: 1, y: 6.74, course: 270 }), ship('T', { x: 5, y: 2.9 })], { shoals: [{ x: 5, y: 5, radius: 1 }] }), 1).world
    expect(last(both)).toBe('! T RUNS AGROUND IN 2 SWEEPS   ALSO K AND M')
    expect(last(pass(both, 1).world)).toBe('! T RUNS AGROUND IN 1 SWEEP   ALSO K AND M')
    expect(last(harbour)).toBe('')
  })

  it('names two ships once, although their near miss comes before their collision', () => {
    const { world } = pass(quiet([ship('K', { x: -1.2, y: 6, course: 90, speed: 1 }), ship('M', { x: 0.8, y: 6, course: 270, speed: 1 })]), 1)
    expect(world.warnings).toHaveLength(2)
    expect(texts(page(world)).at(-2).trimEnd()).toBe('! K AND M COLLIDE IN 3 SWEEPS')
  })

  it('has the rows of a warning inverse, and the selected ship marked by a letter, too', () => {
    const { world } = pass(quiet([ship('K', { x: -2, y: 6, course: 90 }), ship('M', { x: 1, y: 6.4, course: 270 }), ship('T', { x: 5, y: 5 })]), 1)
    const lines = page(world, { selected: 'T' })
    const row = (letter) => lines.find(({ text }) => text.slice(44).startsWith(`${letter} `))
    expect([row('K'), row('M'), row('T')].map(({ look }) => look[44])).toEqual(['i', 'i', 'b'])
    expect([row('K'), row('M'), row('T')].map(({ text }) => text[43])).toEqual([' ', ' ', '>'])
  })
})

describe('SW-13 the report', () => {
  const tally = {
    names: Array.from({ length: 20 }, (_, index) => `SHIP ${index}`), handled: 13, strayed: ['TERN', 'WENCKE'], near: 4,
    incidents: [{ names: ['KITTIWAKE', 'MARGIT'], aground: false, sweep: 71 }, { names: ['EIDER'], aground: true, sweep: 90 }],
    closest: { miles: 0.13, names: ['KITTIWAKE', 'MARGIT'], sweep: 71 }, approaches: Array.from({ length: 120 }, (_, index) => (index === 70 ? 0.13 : index < 4 ? Infinity : 6)),
  }
  const ended = quiet([ship('K'), ship('M')], { sweep: 120, over: 'DONE', seed: 4711, tally, echo: { x: 0, y: 0, course: 0, from: 30, until: 55, isSeen: true } })

  it('has the numbers of the watch', () => {
    const lines = page(ended, { cover: 'report' })
    const text = textOf(lines)
    expect(flaws(lines, 80, 24)).toEqual([])
    for (const part of [
      /03:00 +YOUR WATCH IS OVER/, /HANDLED +13 OF 20/, /STRAYED +2 +TERN, WENCKE/, /NEAR MISSES +4/, /INCIDENTS +2 OF 3/, /02:11 +KITTIWAKE AND MARGIT COLLIDED/, /02:30 +EIDER RAN AGROUND/,
      /HANDED OVER +2/, /CLOSEST +0\.1 MILES +KITTIWAKE AND MARGIT, 02:11/, /1 CONTACT, NO NAME/, /SEED 4711/, /ENTER/,
    ]) expect(text).toMatch(part)
    expect(text).not.toContain('CALM')
    expect(textOf(page(ended, { cover: 'report', calm: true }))).toContain('CALM')
  })

  it('draws how close ships came, over the whole watch', () => {
    const chart = /01:00 ([ ▁▂▃▄▅▆▇]+) 03:00/.exec(textOf(page(ended, { cover: 'report' })))[1]
    expect(chart).toHaveLength(60)
    expect([chart.slice(0, 2), chart[35], new Set(chart.slice(2)).size]).toEqual(['  ', '▇', 2])
  })

  it('says when you were relieved, and names no contact that has not come', () => {
    const incidents = [...tally.incidents, tally.incidents[1]]
    const text = textOf(page({ ...ended, sweep: 25, over: 'RELIEVED', tally: { ...tally, incidents, approaches: Array(25).fill(3) } }, { cover: 'report' }))
    expect(text).toMatch(/01:25 +3 INCIDENTS\. YOU ARE RELIEVED/)
    expect(text).toMatch(/01:00 .{13} 01:25/)
    expect(text).not.toContain('NO NAME')
  })

  it('counts right when the last sweep brought two incidents at once', () => {
    const incidents = [...tally.incidents, ...tally.incidents]
    const text = textOf(page({ ...ended, over: 'RELIEVED', tally: { ...tally, incidents } }, { cover: 'report' }))
    expect(text).toContain('4 INCIDENTS. YOU ARE RELIEVED')
    expect(text).toMatch(/INCIDENTS +4 *$/m)
  })

  it('has room for a night in which everything went wrong', () => {
    const names = Array.from({ length: 24 }, () => 'CORMORANT')
    const lines = page({ ...ended, tally: { ...tally, names, strayed: names, incidents: [...tally.incidents, tally.incidents[0]] } }, { cover: 'report', calm: true })
    expect(flaws(lines, 80, 24)).toEqual([])
    expect(textOf(lines)).toMatch(/STRAYED +24 +CORMORANT, .* AND \d+ MORE/)
    expect(textOf(lines)).toContain('ENTER')
  })

  it('belongs to the watches that are played', () => {
    for (let seed = 1; seed <= 12; seed += 1) {
      let world = createWatch(seed)
      while (!world.over) world = sweep(world).world
      const lines = page(world, { cover: 'report' })
      const text = textOf(lines)
      expect(flaws(lines, 80, 24)).toEqual([])
      expect(text).toMatch(new RegExp(`HANDLED +${world.tally.handled} OF ${world.tally.names.length}`))
      expect(text).toMatch(new RegExp(`HANDED OVER +${world.ships.length}\\b`))
    }
  })
})

describe('SW-14 the help', () => {
  it('says for both kinds of ships when they have made it, and what it is when they leave anywhere else', () => {
    const line = (label) => HELP.find((one) => one.startsWith(label))
    expect(line('TO MOUTH')).toMatch(/COMES IN.*STATION \+.*0\.5 MILES.*SLOW/)
    expect(line('TO 090')).toMatch(/GOES OUT.*RIM.*090.*15/)
    expect(line('STRAYED')).toMatch(/RIM ANYWHERE ELSE/)
  })

  it('fits on one page, gives every order, and says nothing of the echo', () => {
    const lines = page(harbour, { cover: 'help' })
    expect(flaws(lines, 80, 24)).toEqual([])
    const text = textOf(lines)
    for (const part of ['K 270', 'K +20', 'SLOW', 'HALF', 'FULL', 'STOP', 'HORN', 'PAUSE', 'HELP', 'QUIT', 'TAB', 'CTRL+C', 'MOUTH', '090', 'WITHIN 0.5 MILES', 'WITHIN 1.0 MILES', 'SHOAL']) expect(text).toContain(part)
    for (const line of HELP) expect(line.length, line).toBeLessThanOrEqual(80)
    expect(HELP.join('\n')).not.toMatch(/\*|ECHO|NO NAME|UNKNOWN/)
    expect(text).not.toContain('*')
  })
})
