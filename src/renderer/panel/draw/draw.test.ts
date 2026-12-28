import { COMMAND_IDS, commandInfo } from '@shared/commands'
import type { ShellList } from '@shared/ipc'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it, vi } from 'vitest'
import { CellFlag } from '../../contracts/cell-grid'
import { STROKE_FLOATS } from '../../contracts/pictures'
import { PAGE_IDS, rowOf } from '../catalog/rows'
import { HELP, IDLE_HELP, KEY_STATE_HELP, RECORDER_HELP } from '../catalog/words'
import { linesInView, panelLayout } from '../layout'
import { dialStops } from './dial'
import { draw, type Picture } from './draw'
import { COMMAND_LABEL_COLS } from './lines'
import { placeStops } from './stops'
import { Surface } from './surface'
import { FACTS, metricsOf, playerAt, textOf, viewOf } from './testing'
import { pageKey, type Player } from '../model/testing'

const SIZES = [[60, 16], [80, 18], [110, 20], [180, 24]] as const
const CHANGED = { brightness: 0.72, glass: 0.15, fontSize: 31.25, shortcuts: { degauss: 'Cmd+Shift+Y' } } as const

const pictureOf = (player: Player): Picture => draw(viewOf(player), metricsOf(player.state.size.cols, player.state.size.rows))
const shown = (player: Player): string => `\n${textOf(pictureOf(player).grid, true).join('\n')}\n`

interface Stroke { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number; readonly width: number; readonly light: number }
function strokesOf({ vectors }: Picture): Stroke[] {
  return Array.from({ length: vectors.count }, (_, index) => {
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, width = 0, light = 0] = vectors.strokes.subarray(index * STROKE_FLOATS, (index + 1) * STROKE_FLOATS)
    return { x0, y0, x1, y1, width, light }
  })
}
const [X, Y, CW, CH] = [36.5, 42, 10, 26.5]
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.01

/** Letters that leave the screen or land on other letters. */
function collisions(player: Player): string[] {
  const found: string[] = []
  const { cols, rows } = player.state.size
  const taken = new Map<number, string>()
  const write = vi.spyOn(Surface.prototype, 'text')
  pictureOf(player)
  for (const [col, row, text] of write.mock.calls) {
    ;[...text].forEach((char, offset) => {
      if (char === ' ') return
      const at = col + offset
      const cell = row * cols + at
      if (at < 0 || at >= cols || row < 0 || row >= rows) found.push(`${text} leaves the screen at ${at}, ${row}`)
      else if (taken.has(cell)) found.push(`${text} over ${taken.get(cell) ?? ''} at ${at}, ${row}`)
      taken.set(cell, text)
    })
  }
  write.mockRestore()
  return found
}

describe.each(SIZES)('PANEL-01 the picture at %i x %i cells', (cols, rows) => {
  it('shows PICTURE with a changed, focused slider', () => {
    expect(shown(playerAt(cols, rows, CHANGED).press('ArrowDown'))).toMatchSnapshot()
  })

  it('shows every other page', () => {
    for (const page of PAGE_IDS.slice(1)) {
      expect(shown(playerAt(cols, rows, CHANGED).press(pageKey(page))), page).toMatchSnapshot()
    }
  })

  it('shows the recorder asking, the restore question, find and a typed value', () => {
    expect(shown(playerAt(cols, rows).press(pageKey('keys')).send({ type: 'focus', row: 'key:degauss' }).press('Enter', 'Cmd+Shift+KeyE'))).toMatchSnapshot()
    expect(shown(playerAt(cols, rows).press(pageKey('window'), 'Enter', 'Ctrl+KeyC'))).toMatchSnapshot()
    expect(shown(playerAt(cols, rows, CHANGED).press(pageKey('service')).send({ type: 'focus', row: 'restore' }).press('Enter'))).toMatchSnapshot()
    expect(shown(playerAt(cols, rows, CHANGED).press('Slash', 'KeyG', 'KeyL'))).toMatchSnapshot()
    expect(shown(playerAt(cols, rows).press('ArrowDown', 'Enter', 'Digit4'))).toMatchSnapshot()
  })

  it('keeps every text and every area inside the screen and never writes one text over another', () => {
    for (const page of PAGE_IDS) {
      const player = playerAt(cols, rows, CHANGED).press(pageKey(page))
      for (let step = 0; step < 40; step += 1) {
        expect(collisions(player), `${page} ${player.focus}`).toEqual([])
        for (const area of pictureOf(player).areas) {
          if (area.target.kind === 'notch') continue
          expect(area.x, `${page} ${area.target.kind}`).toBeGreaterThanOrEqual(X - CW * 1.01)
          expect(area.x + area.width, `${page} ${area.target.kind}`).toBeLessThanOrEqual(X + (cols + 1) * CW)
        }
        player.press('ArrowDown')
      }
    }
    const asking = playerAt(cols, rows, CHANGED).press(pageKey('keys')).send({ type: 'focus', row: 'key:degauss' }).press('Enter', 'Cmd+Shift+KeyE')
    const refused = playerAt(cols, rows).press(pageKey('window'), 'Enter', 'Ctrl+KeyC')
    const restoring = playerAt(cols, rows, CHANGED).press(pageKey('service')).send({ type: 'focus', row: 'restore' }).press('Enter')
    for (const player of [asking, refused, restoring, playerAt(cols, rows, CHANGED).press('Slash', 'KeyG', 'KeyL')]) expect(collisions(player)).toEqual([])
  })
})

describe('what two judges found wrong in the mock-up', () => {
  it('parts all names on a scale by the same gap of two blanks or more, the pages too', () => {
    for (const cols of [55, 60, 74, 80, 104, 110, 180, 218]) {
      const { names, stops } = dialStops(cols)
      const gaps = stops.slice(1).map((stop, index) => stop.col - ((stops[index]?.col ?? 0) + (stops[index]?.cols ?? 0)))
      expect(new Set(gaps).size, `dial at ${cols}`).toBe(1)
      expect(gaps[0]).toBeGreaterThanOrEqual(2)
      expect((stops.at(-1)?.col ?? 0) + (names.at(-1)?.length ?? 0)).toBeLessThanOrEqual(cols)
    }
    // With ends as wide as half a gap at most, the stations span the scale.
    const { stops } = dialStops(104)
    expect(stops[0]?.col).toBeLessThanOrEqual(3)
    expect(104 - (stops.at(-1)?.col ?? 0) - (stops.at(-1)?.cols ?? 0)).toBeLessThanOrEqual(4)
    expect(placeStops(['50', '75', '100'], 24).map((stop) => stop.col)).toEqual([24, 28, 32])
    // Numbers go first, then the length of the names; all ten are there at any size.
    expect([106, 78, 74, 58, 55].map((cols) => dialStops(cols).names[0])).toEqual(['1 PICTURE', 'PICTURE', 'PICTURE', 'PICT', 'PICT'])
    for (const cols of [55, 78, 106]) expect(dialStops(cols).names).toHaveLength(PAGE_IDS.length)
  })

  it('cuts no default label in the overview from 104 columns on', () => {
    for (const cols of [104, 110, 127, 218]) {
      const text = textOf(pictureOf(playerAt(cols, 20).press(pageKey('keys'))).grid).join('\n')
      expect(text, `at ${cols}`).toContain('DROP DOWN FROM ANYWHERE  ')
      expect(text).not.toContain('…')
    }
  })

  it('draws the factory dot of a choice on the base line, clear of the letters and of the next row, and none under the chosen name', () => {
    const changed = strokesOf(pictureOf(playerAt(104, 20, { fontSize: 31.25 })))
    const row = panelLayout(playerAt(104, 20).state).controls.row + 6
    const base = Y + (row + 0.87) * CH
    const dots = changed.filter((stroke) => near(stroke.y0, base) && stroke.x0 === stroke.x1 && stroke.y0 === stroke.y1)
    expect(dots).toHaveLength(1)
    const [dot] = dots
    // Capitals and digits end 10 font pixels below the top of a row of 13.25.
    expect(base - (dot?.width ?? 0) / 2 - (Y + (row + 10 / 13.25) * CH)).toBeGreaterThanOrEqual(1.5)
    expect(Y + (row + 1) * CH - (base + (dot?.width ?? 0) / 2)).toBeGreaterThanOrEqual(1.5)
    // "100", the factory's, begins at column 32.
    expect(dot?.x0).toBeCloseTo(X + 33.5 * CW, 1)
    const factory = strokesOf(pictureOf(playerAt(104, 20)))
    expect(factory.filter((stroke) => near(stroke.y0, base) && stroke.x0 === stroke.x1 && stroke.y0 === stroke.y1)).toHaveLength(0)
  })

  it('keeps the ticks of a slider below its bar', () => {
    const strokes = strokesOf(pictureOf(playerAt(104, 20)))
    const row = panelLayout(playerAt(104, 20).state).controls.row + 1
    const [bar, base] = [Y + (row + 0.38) * CH, Y + (row + 0.8) * CH]
    const ticks = strokes.filter((stroke) => near(stroke.y0, base) && stroke.x0 === stroke.x1 && stroke.y1 < base)
    expect(ticks).toHaveLength(21)
    const thickness = strokes.find((stroke) => near(stroke.y0, bar) && near(stroke.y1, bar))?.width ?? 0
    for (const tick of ticks) expect(tick.y1 - tick.width / 2 - (bar + thickness / 2)).toBeGreaterThanOrEqual(2)
  })

  it('draws the frame of the chosen name exactly round the cells a filled plate lights', () => {
    const unfocused = playerAt(104, 20).press('ArrowDown')
    const row = panelLayout(unfocused.state).controls.row
    // AMBER stands in columns 43..47; the plate adds half a column on each side.
    const [left, right, top, bottom] = [X + 42.5 * CW, X + 48.5 * CW, Y + row * CH, Y + (row + 1) * CH]
    const frame = strokesOf(pictureOf(unfocused)).filter((stroke) => stroke.width === 1.5 && near(stroke.light, 1) && Math.min(stroke.y0, stroke.y1) >= top && Math.max(stroke.y0, stroke.y1) <= bottom && Math.min(stroke.x0, stroke.x1) >= left && Math.max(stroke.x0, stroke.x1) <= right)
    expect(frame).toHaveLength(4)
    const [xs, ys] = [frame.flatMap((stroke) => [stroke.x0, stroke.x1]), frame.flatMap((stroke) => [stroke.y0, stroke.y1])]
    const outer = { left: Math.min(...xs) - 0.75, right: Math.max(...xs) + 0.75, top: Math.min(...ys) - 0.75, bottom: Math.max(...ys) + 0.75 }
    expect(outer.left).toBeCloseTo(left, 3)
    expect(outer.right).toBeCloseTo(right, 3)
    expect(outer.top).toBeCloseTo(top, 3)
    expect(outer.bottom).toBeCloseTo(bottom, 3)
    const lit = textOf(pictureOf(playerAt(104, 20)).grid)[row] ?? ''
    expect(lit.slice(42, 49)).toBe('▐AMBER▌')
  })

  it('names every change in full in the list of what a restore changes', () => {
    const shortcuts = { ...DEFAULT_SETTINGS.shortcuts, degauss: 'Cmd+Shift+Y', 'drop-down': 'Ctrl+Alt+Y' }
    for (const [cols, rows] of [[104, 20], [110, 20], [180, 24]] as const) {
      const text = textOf(pictureOf(playerAt(cols, rows, { shortcuts, brightness: 0.8 }).press(pageKey('service')).send({ type: 'focus', row: 'restore' })).grid).join('\n')
      expect(text, `${cols} columns`).toMatch(/BRIGHTNESS +80 > 65/)
      expect(text, `${cols} columns`).toMatch(/DEGAUSS +(CMD SHIFT Y )?> CMD SHIFT D/)
      expect(text, `${cols} columns`).toMatch(/(CTRL OPT Y )?> CTRL OPT T/)
    }
  })

  it('frames the buttons of a drawer and fills the chosen one, without any brackets', () => {
    const asking = playerAt(104, 20, CHANGED).press(pageKey('service')).send({ type: 'focus', row: 'restore' }).press('Enter')
    const picture = pictureOf(asking)
    const lines = textOf(picture.grid, true)
    const at = lines.findIndex((line) => line.includes('KEEP MINE'))
    expect(lines[at]).toMatch(/^ {3}KEEP MINE {4}RESTORE$/)
    expect(lines[at + 1]).toBe(`  ${'^'.repeat('KEEP MINE'.length + 2)}`)
    const button = picture.areas.filter(({ target }) => target.kind === 'button')[1]
    const frame = strokesOf(picture).filter((stroke) => stroke.width === 1.5 && near(stroke.light, 0.9))
    expect(frame).toHaveLength(4)
    for (const stroke of frame) {
      expect(Math.min(stroke.y0, stroke.y1)).toBeGreaterThan(button?.y ?? 0)
      expect(Math.max(stroke.y0, stroke.y1)).toBeLessThan((button?.y ?? 0) + 0.9 * CH)
    }
  })

  it('draws the frame of a drawer through the margins, where no row stands, and keeps the lines inside away from it', () => {
    const player = playerAt(104, 20).press(pageKey('keys')).send({ type: 'focus', row: 'key:degauss' }).press('Enter', 'Cmd+Shift+KeyE')
    const picture = pictureOf(player)
    const frame = strokesOf(picture).filter((stroke) => stroke.width === 2.5 && near(stroke.light, 1.7))
    expect(frame).toHaveLength(4)
    const xs = frame.flatMap((stroke) => [stroke.x0, stroke.x1])
    expect(Math.min(...xs)).toBeCloseTo(X - 0.5 * CW, 3)
    expect(Math.max(...xs)).toBeCloseTo(X + 55.5 * CW, 3)
    const edges = frame.flatMap((stroke) => [stroke.y0, stroke.y1])
    const [top, bottom] = [Math.min(...edges), Math.max(...edges)]
    // Everything else that is drawn between its upper and lower edge stays clear of both.
    const inside = strokesOf(picture).filter((stroke) => !frame.includes(stroke) && stroke.x1 > X && stroke.x0 < X + 55 * CW && Math.max(stroke.y0, stroke.y1) > top && Math.min(stroke.y0, stroke.y1) < bottom)
    for (const stroke of inside) {
      expect(Math.min(stroke.y0, stroke.y1) - stroke.width / 2 - (top + 1.25), JSON.stringify(stroke)).toBeGreaterThanOrEqual(1)
      expect(bottom - 1.25 - (Math.max(stroke.y0, stroke.y1) + stroke.width / 2), JSON.stringify(stroke)).toBeGreaterThanOrEqual(1)
    }
  })

  it('starts the wire right after the last thing drawn in the row and ends it in a lamp on the edge of the field', () => {
    for (const [focus, end] of [['phosphor', 52.5], ['brightness', 55], ['effects', 41.5], ['degauss', 31]] as const) {
      const player = playerAt(104, 20).send({ type: 'focus', row: focus })
      const picture = pictureOf(player)
      const lamp = strokesOf(picture).find((stroke) => near(stroke.light, 2) && stroke.x0 === stroke.x1 && near(stroke.x0, X + 58 * CW) && stroke.y0 === stroke.y1)
      expect(lamp, focus).toBeDefined()
      const wire = strokesOf(picture).find((stroke) => near(stroke.light, 1.3) && near(stroke.y0, lamp?.y0 ?? 0) && near(stroke.x1, X + 58 * CW))
      expect(wire?.x0, focus).toBeCloseTo(X + (end + 0.6) * CW, 3)
    }
  })

  it('keeps the name of every drawn key half a column away from its frame', () => {
    const player = playerAt(104, 20).press(pageKey('keys')).send({ type: 'focus', row: 'key:degauss' }).press('Enter')
    const write = vi.spyOn(Surface.prototype, 'text')
    const { areas } = pictureOf(player)
    const texts = write.mock.calls.map(([col, row, text]) => ({ from: X + col * CW, to: X + (col + text.length) * CW, y: Y + (row + 0.5) * CH, text }))
    write.mockRestore()
    const keys = areas.filter(({ target, height }) => target.kind === 'cap' && near(height, CH))
    let named = 0
    for (const { x, y, width, height, target } of keys) {
      const name = texts.find((text) => text.y > y && text.y < y + height && text.to > x + 1 && text.from < x + width - 1 && text.text !== '')
      if (name === undefined) continue
      named += 1
      expect(name.from - x, `${JSON.stringify(target)} left`).toBeGreaterThanOrEqual(CW * 0.49)
      expect(x + width - name.to, `${JSON.stringify(target)} right`).toBeGreaterThanOrEqual(CW * 0.49)
    }
    expect(named).toBeGreaterThan(65)
  })

  it.each([[110, 13], [110, 14], [110, 15], [110, 16], [110, 17], [110, 20], [180, 24]])('keeps the drawn keyboard inside the frame of its field at %i x %i', (cols, rows) => {
    const player = playerAt(cols, rows).press(pageKey('keys')).send({ type: 'focus', row: 'key:degauss' }).press('Enter')
    const { areas, layout } = pictureOf(player)
    const caps = areas.filter(({ target }) => target.kind === 'cap')
    const field = layout.field ?? { row: 0, rows: 0 }
    expect(caps.length).toBeGreaterThan(50)
    expect(Math.min(...caps.map(({ y }) => y)), 'above').toBeGreaterThan(Y + (field.row + 1.15) * CH)
    expect(Math.max(...caps.map(({ y, height }) => y + height)), 'below').toBeLessThanOrEqual(Y + (field.row + field.rows) * CH)
  })

  it('puts the keyboard right below the drawer where there is no room beside it', () => {
    for (const [cols, rows] of [[55, 16], [55, 20], [74, 40]] as const) {
      const picture = pictureOf(playerAt(cols, rows).press(pageKey('keys'), 'Enter'))
      const first = Math.min(...picture.areas.filter(({ target }) => target.kind === 'cap').map(({ y }) => y))
      const drawer = picture.areas.find(({ target }) => target.kind === 'drawer')
      expect((first - (drawer?.y ?? 0) - (drawer?.height ?? 0)) / CH, `${cols} x ${rows}`).toBeLessThanOrEqual(1.01)
    }
  })

  it('keeps the dying field of the coil inside its ring', () => {
    const strokes = strokesOf(pictureOf(playerAt(104, 20).send({ type: 'focus', row: 'degauss' })))
    const zero = strokes.find(({ y0, y1, light }) => y0 === y1 && near(light, 0.45) && y0 < Y + 16 * CH && y0 > Y + 5 * CH)
    expect(zero).toBeDefined()
    const [cx, cy] = [((zero?.x0 ?? 0) + (zero?.x1 ?? 0)) / 2, zero?.y0 ?? 0]
    const away = (light: number): number[] => strokes.filter((stroke) => near(stroke.light, light) && stroke.x0 > X + 58 * CW).map(({ x0, y0 }) => Math.hypot(x0 - cx, y0 - cy))
    const ring = Math.min(...away(0.8))
    const wave = away(1.7)
    expect(wave.length).toBeGreaterThan(90)
    expect(Math.max(...wave)).toBeLessThan(ring - 6)
  })

  it('keeps the grey steps of the test card inside its circle, whatever row they fall in', () => {
    for (const cols of [74, 76, 80, 90, 110, 140, 180]) {
      for (const rows of [14, 15, 16, 17, 18, 20, 24]) {
        const strokes = strokesOf(pictureOf(playerAt(cols, rows).send({ type: 'focus', row: 'brightness' }))).filter(({ x0 }) => x0 > X + 40 * CW)
        const ends = (light: number, width: number): { x: number; y: number }[] => strokes
          .filter((stroke) => near(stroke.light, light) && near(stroke.width, width)).flatMap(({ x0, y0, x1, y1 }) => [{ x: x0, y: y0 }, { x: x1, y: y1 }])
        const [circle, steps] = [ends(0.9, 2), ends(2, 1.5)]
        const middle = (values: readonly number[]): number => (Math.min(...values) + Math.max(...values)) / 2
        const [cx, cy] = [middle(circle.map(({ x }) => x)), middle(circle.map(({ y }) => y))]
        const radius = Math.max(...circle.map(({ x }) => x)) - cx
        expect(steps.length).toBeGreaterThanOrEqual(8)
        expect(Math.max(...steps.map(({ x, y }) => Math.hypot(x - cx, y - cy))), `${cols} x ${rows}`).toBeLessThan(radius - 2)
      }
    }
  })

  it('has room for the longest name of a command in the list', () => {
    expect(Math.max(...COMMAND_IDS.map((id) => commandInfo(id).label.length))).toBeLessThanOrEqual(COMMAND_LABEL_COLS)
  })
})

/** The cells of the windows of docs/design/settings-screen.md, section 2. */
const WINDOWS = [[58, 12], [78, 16], [106, 21], [124, 23], [115, 20], [218, 15]] as const
const SHELLS: ShellList = {
  system: '/bin/zsh',
  shells: [
    { path: '/bin/zsh', name: 'zsh', integrated: true }, { path: '/bin/dash', name: 'dash', integrated: false },
    { path: '/opt/homebrew/Cellar/a-shell-with-a-very-long-name/5.3.9/bin/a-shell-with-a-very-long-name', name: 'a-shell-with-a-very-long-name', integrated: true },
  ],
}

describe.each(WINDOWS)('PANEL-15 PANEL-16 the lists in a window of %i x %i cells', (cols, rows) => {
  const LONG = 'docker compose --file ./deploy/compose.production.yaml up --detach --remove-orphans --wait'
  const buttons = [{ text: LONG, run: true }, { text: LONG, run: false }, { text: 'ls', run: true }, null, { command: 'drop-down' as const }]
  const inside = (player: Player, what: string): void => {
    expect(collisions(player), what).toEqual([])
    for (const { x, y, width, height, target } of pictureOf(player).areas) {
      if (target.kind === 'notch') continue
      expect(x, `${what} ${target.kind}`).toBeGreaterThanOrEqual(X - CW * 1.01)
      expect(x + width, `${what} ${target.kind}`).toBeLessThanOrEqual(X + (cols + 1) * CW)
      expect(y + height, `${what} ${target.kind}`).toBeLessThanOrEqual(Y + (rows + 0.01) * CH)
    }
  }

  it('keeps every page, every entry and every text inside the screen, and writes none over another', () => {
    for (const page of PAGE_IDS) inside(playerAt(cols, rows, { buttons }).press(pageKey(page)), page)
    for (const row of [1, 5]) {
      const player = playerAt(cols, rows, { buttons }).press(pageKey('buttons')).send({ type: 'focus', row: `button-${row}` }).press('Enter', 'Home')
      for (let step = 0; step < 45; step += 1) inside(player.press('ArrowDown'), `key ${row}, entry ${step + 1}`)
    }
    const shells = playerAt(cols, rows, { shell: '/gone/with/a/path/that/is/rather/long/for/this/screen/and/for/its/figure/fish' }).send({ type: 'shells', shells: SHELLS }).press(pageKey('programs'))
    inside(shells, 'a shell that is gone')
    shells.press('Enter', 'Home')
    for (let step = 0; step < 5; step += 1) inside(shells.press('ArrowDown'), `shell ${step + 1}`)
    const found = playerAt(cols, rows, { buttons }).press('Slash', 'KeyK', 'KeyE', 'KeyY', 'Space', 'Digit2')
    inside(found, 'found')
    inside(found.press('Enter'), 'list in find')
  })

  it('REMOTE-25 keeps the trusted servers inside the screen, with their days and the ends of their names', () => {
    const servers = Array.from({ length: 12 }, (_, index) => ({ id: index + 1, name: `${'somebody'.repeat(index)}@${'a-long-name.'.repeat(index)}harbour-${index}.example:2222`, since: '2026-12-28' }))
    const player = playerAt(cols, rows).send({ type: 'servers', servers }).press(pageKey('programs')).send({ type: 'focus', row: 'trusted-servers' })
    inside(player, 'the row')
    player.press('Enter')
    for (let step = 0; step < 13; step += 1) {
      inside(player, `server ${step + 1}`)
      if (step < 12) expect(textOf(pictureOf(player).grid).join('\n'), `server ${step + 1}`).toMatch(new RegExp(`harbour-${step}\\.example:2222 +28 DEC 2026`))
      player.press('ArrowDown')
    }
    player.press('Home', 'ArrowDown', 'ArrowDown', 'Enter')
    inside(player, 'the question')
    const text = textOf(pictureOf(player).grid).join('\n')
    expect(text).toMatch(/…\S*harbour-2\.example:2222 has to ask again\./)
    expect(text).toMatch(/REMOVE IT +KEEP IT/)
    inside(player.press('Escape', 'End', 'Enter'), 'the question about all')
    inside(player.press('Escape', 'Escape').press(pageKey('service'), 'End', 'Enter'), 'the restore question')
  })

  it('shows the marked entry filled, the chosen one framed, and says which group begins', () => {
    const player = playerAt(cols, rows).press(pageKey('buttons'), 'Enter')
    const lines = (): string[] => textOf(pictureOf(player).grid, true)
    const under = (name: string): string => lines()[lines().findIndex((line) => line.includes(name) && !line.includes('KEY')) + 1] ?? ''
    expect(under(' NEW CHANNEL')).toMatch(/^ \^{13}$/)
    player.press('ArrowDown')
    expect(under(' CLOSE CHANNEL')).toMatch(/^ \^{15}$/)
    expect(lines().join('\n')).toMatch(/NEW CHANNEL +NEW +CHANNELS/)
  })

  it('shows the cursor in a text of any length, and what was typed round it', () => {
    const player = playerAt(cols, rows).press(pageKey('buttons'), 'Enter', 'Home', 'ArrowDown', 'Enter')
    for (const at of [0, 20, LONG.length]) {
      player.send({ type: 'write', text: LONG, from: at, to: at })
      inside(player, `cursor at ${at}`)
      const letters = pictureOf(player).areas.flatMap(({ target }) => (target.kind === 'letter' ? [target.at] : []))
      expect(letters, `cursor at ${at}`).toContain(at)
    }
    expect(textOf(pictureOf(player.send({ type: 'write', text: 'żółw', from: 4, to: 4 })).grid).join('\n')).toContain('żółw')
  })
})

describe('PANEL-07 a page with more rows than room', () => {
  const notches = (player: Player): number[] => pictureOf(player).areas.flatMap(({ target }) => (target.kind === 'notch' ? [target.line] : []))

  it('has a notch for every group of rows on its scroll scale, and a click on one goes there', () => {
    const player = playerAt(55, 11)
    const { lines } = panelLayout(player.state)
    const groups = lines.flatMap((line, index) => (line.kind === 'row' ? [{ index, group: rowOf(line.id)?.group }] : []))
    const starts = groups.filter(({ group }, at) => group !== groups[at - 1]?.group).map(({ index }) => index)
    expect(starts.length).toBeGreaterThan(2)
    expect(notches(player)).toEqual(starts)
    expect(panelLayout(player.send({ type: 'scroll-to', line: starts.at(-1) ?? 0 }).state).offset).toBe(lines.length - panelLayout(player.state).room)
    expect(notches(playerAt(55, 11).press(pageKey('keys')))).toHaveLength(5)
  })

  it('keeps the scroll scale on the glass at the smallest window', () => {
    const { vectors } = pictureOf(playerAt(55, 11))
    const right = Math.max(...strokesOf({ vectors } as Picture).map(({ x0, x1, width }) => Math.max(x0, x1) + width / 2))
    expect(right).toBeLessThanOrEqual(X + 55 * CW + 25)
  })

  it('never ends the view with the heading of a group that has no row in view', () => {
    const player = playerAt(74, 15).press(pageKey('keys'))
    for (let step = 0; step < 34; step += 1) {
      expect(linesInView(panelLayout(player.state)).at(-1)?.kind, player.focus).not.toBe('heading')
      player.press('ArrowDown')
    }
  })
})

describe('PANEL-10 motion', () => {
  it('opens in 240 ms: the dial from its middle, the rows from the top, then the field', () => {
    const player = playerAt(104, 20)
    const at = (ms: number): Picture => draw(viewOf(player, { t: player.t + ms / 1000, still: false }), metricsOf(104, 20))
    const lines = (ms: number): string[] => textOf(at(ms).grid)
    expect(lines(0).join('').trim()).toBe('')
    expect(lines(40)[0]?.trim()).toMatch(/^\S.*\S$/)
    expect(lines(40)[0]).not.toContain('PICTURE')
    expect(lines(80)[0]).toContain('1 PICTURE')
    expect(lines(110).slice(2, 12).join('')).toContain('PHOSPHOR')
    expect(lines(110).join('')).not.toContain('DEGAUSS')
    expect(lines(240)).toEqual(textOf(pictureOf(player).grid))
    expect(at(240).vectors.count).toBe(pictureOf(player).vectors.count)
    expect(at(100).vectors.count).toBeLessThan(at(200).vectors.count)
  })

  it('is one frame with effects off or reduced motion', () => {
    const player = playerAt(104, 20)
    const picture = draw(viewOf(player, { still: true }), metricsOf(104, 20))
    expect(textOf(picture.grid)[0]).toContain('0 SERVICE')
  })
})

describe('PANEL-07 a picture that is hard to read', () => {
  it('draws dim text in full light when the picture is dark, blurred or noisy', () => {
    const { grid } = pictureOf(playerAt(104, 20))
    const dimFlag = [...grid.flags].find((_, cell) => grid.chars[cell] === 'B' && cell < 104) ?? 0
    const isDim = (settings: object): boolean => {
      const picture = pictureOf(playerAt(104, 20, settings))
      const cell = picture.grid.chars.findIndex((char, index) => char === 'B' && index < 104)
      return picture.grid.flags[cell] === dimFlag
    }
    expect(isDim({})).toBe(true)
    expect(isDim({ brightness: 0.2 })).toBe(false)
    expect(isDim({ glow: 0.85 })).toBe(false)
    expect(isDim({ interference: 0.75 })).toBe(false)
    expect(isDim({ glow: 0.85, effects: 'off' })).toBe(true)
  })

  it('leaves the graph paper as faint as ever then, so that it does not drown the figure', () => {
    const paper = (settings: object): number[] => strokesOf(pictureOf(playerAt(104, 20, settings)))
      .filter(({ x0, x1, y0, y1, width }) => width === 1.25 && x0 === x1 && x0 > X + 58 * CW && Math.abs(y1 - y0) > 12 * CH).map(({ light }) => light)
    expect(paper({}).length).toBeGreaterThan(10)
    expect(paper({ glow: 0.9 })).toEqual(paper({}))
  })
})

describe('what the last review found', () => {
  const recording = (cols: number, rows: number, settings = {}): Player =>
    playerAt(cols, rows, settings).press(pageKey('keys')).send({ type: 'focus', row: 'key:degauss' }).press('Enter')

  it('KEYS-06 writes a held key in dark letters on a filled plate', () => {
    const { grid } = pictureOf(recording(104, 20).press('Cmd+KeyV'))
    const lines = textOf(grid)
    const lit = (key: string, line: string): boolean[] => {
      const row = lines.findIndex((text) => text.includes(line))
      const col = (lines[row] ?? '').lastIndexOf(key)
      // The blanks beside the name belong to the plate; the key next to it does not.
      return [col - 1, col, col + key.length].map((at) => ((grid.flags[row * grid.cols + at] ?? 0) & CellFlag.Inverse) !== 0)
    }
    expect(lit('CMD', 'FN  CTRL')).toEqual([true, true, true])
    expect(lit('V', 'Z  X  C  V')).toEqual([true, true, true])
    expect(lit('B', 'Z  X  C  V')).toEqual([false, false, false])
  })

  it('KEYS-06 fills a held arrow round a dark arrow, and draws one on every arrow key', () => {
    const boxes = (picture: Picture): Stroke[] => strokesOf(picture).filter(({ width, light }) => near(light, 1) && near(width, 2))
    const held = pictureOf(recording(104, 20, { shortcuts: { copy: 'Cmd+Shift+Down' } }).press('Cmd+Shift+ArrowDown'))
    expect(boxes(held).length - boxes(pictureOf(recording(104, 20).press('Cmd+KeyV'))).length).toBeGreaterThan(8)
    const arrows = strokesOf(pictureOf(recording(104, 20))).filter(({ width, light }) => near(width, 1.4) && near(light, 0.45))
    // Four strokes each: left, right, up and down.
    expect(arrows).toHaveLength(16)
  })

  it('PANEL-07 marks the focus with a frame and bright letters where a plate could not be read', () => {
    const label = (settings: object, row: string): readonly [boolean, number] => {
      const picture = pictureOf(playerAt(104, 20, settings).send({ type: 'focus', row }))
      const heavy = strokesOf(picture).filter((stroke) => near(stroke.width, 2.5) && near(stroke.light, 2))
      return [[...picture.grid.flags].some((flags) => (flags & CellFlag.Inverse) !== 0), heavy.length]
    }
    expect(label({}, 'glow')).toEqual([true, 0])
    expect(label({ glow: 1 }, 'glow')).toEqual([false, 4])
    expect(label({ brightness: 0 }, 'brightness')).toEqual([false, 4])
    // The label and the button, the label and the chosen name.
    expect(label({ glow: 1 }, 'degauss')).toEqual([false, 8])
    expect(label({ interference: 1 }, 'phosphor')).toEqual([false, 8])
  })

  it('PANEL-03 shows how far a slider is while it is turned, also where that shows nothing', () => {
    const reading = (row: string): string => textOf(pictureOf(playerAt(104, 20, { effects: 'off', glow: 0.42 }).send({ type: 'focus', row })).grid)
      .find((line) => line.trimStart().startsWith('GLOW')) ?? ''
    expect(reading('glow')).toMatch(/ 42(\s|$)/)
    expect(reading('brightness')).toMatch(/ IDLE(\s|$)/)
  })

  it('PANEL-08 says in the small field what a restore changes, and says it in full when that is nothing', () => {
    const field = (settings: object): string[] => textOf(pictureOf(playerAt(74, 15, settings).press(pageKey('service')).send({ type: 'focus', row: 'restore' })).grid)
      .slice(2, 13).map((line) => line.slice(59).trim()).filter((line) => line !== '')
    expect(field({}).join(' ')).toBe('EVERYTHING IS AS IT LEFT THE FACTORY')
    expect(field({ glow: 0.8, effects: 'off' })).toEqual(['GLOW', '80 > 50', 'EFFECTS', 'OFF > FULL'])
    const many = { phosphor: 'ice', brightness: 0.1, glow: 0.2, interference: 0.3, effects: 'off', burnIn: 0.4 }
    expect(field(many)).toEqual(['PHOSPHOR', 'BRIGHTNESS', 'GLOW', 'INTERFERENCE', 'EFFECTS', 'BURN-IN'])
  })

  it('PANEL-08 asks the question of the restore in the list of results too, where no field stands beside it', () => {
    for (const [cols, rows] of [[58, 12], [106, 21]] as const) {
      const asked = playerAt(cols, rows, { glow: 0.1 }).press('Slash', 'KeyR', 'KeyE', 'KeyS', 'KeyE', 'KeyT', 'Enter')
      expect(textOf(pictureOf(asked).grid).join('\n'), `${cols} columns`).toContain('KEEP MINE')
    }
  })

  it('KEYS-06 has F13 to F20 and the legend also in the smallest window, beside the keyboard', () => {
    const text = textOf(pictureOf(recording(74, 15)).grid).join('\n')
    for (const name of ['F13', 'F16', 'F17', 'F20', 'FREE', 'TAKEN', 'NOT YOURS', 'HELD']) expect(text.split(name), name).toHaveLength(name === 'F13' || name === 'F20' ? 3 : 2)
    const below = (picture: Picture): number => Math.min(...picture.areas.flatMap(({ target, x }) => (target.kind === 'cap' ? [x] : [])))
    // It begins under the words of its drawer.
    for (const [cols, rows] of [[74, 15], [74, 40], [60, 16]] as const) expect(below(pictureOf(recording(cols, rows))), `${cols} x ${rows}`).toBeCloseTo(X + 2 * CW, 0)
  })

  it('PANEL-14 lights the keys of a shortcut that is looked up, and says whose it is', () => {
    const text = (...keys: string[]): string => textOf(pictureOf(playerAt(104, 20).press('Slash', ...keys)).grid, true).join('\n')
    expect(text('Cmd+Shift+KeyY')).toMatch(/KEYBOARD +FREE\n/)
    expect(text('Cmd+Shift+KeyY')).toContain('^^^^^^^')
    expect(text('Cmd+KeyQ')).toMatch(/KEYBOARD +NOT YOURS TO TAKE\n/)
  })

  it('PANEL-07 writes every help line in full, also in the smallest window', () => {
    const { rows, cols } = metricsOf(55, 11)
    const texts = [...Object.values(HELP), ...Object.values(KEY_STATE_HELP), ...Object.values(IDLE_HELP), RECORDER_HELP, 'CMD SHIFT E is now CMD CTRL OPT SHIFT RIGHT. NEXT EFFECT LEVEL has no shortcut.']
    for (const status of texts) {
      const { grid, layout } = draw(viewOf(playerAt(cols, rows), { status }), metricsOf(cols, rows))
      const lines = textOf(grid)
      const shown = `${lines[layout.help] ?? ''} ${lines[layout.hints] ?? ''}`.replaceAll(/\s+/g, ' ')
      expect(shown).toContain(status)
      if (status.length <= 53) expect(shown).toContain('ESC close')
    }
  })

  it('PANEL-12 counts only shells that run', () => {
    const footer = (runningChannels: number): string => textOf(draw(viewOf(playerAt(104, 20), {
      machine: { facts: { ...FACTS, runningChannels }, dropDown: 'off', uptime: 0 },
    }), metricsOf(104, 20)).grid).at(-2) ?? ''
    expect(footer(0)).toContain('NO SHELL IS RUNNING')
    expect(footer(1)).toContain('1 CHANNEL KEEPS RUNNING')
  })

  it('PANEL-12 says that nothing glows on with the effects off, and half as long with subtle ones', () => {
    const reading = (effects: 'off' | 'subtle' | 'full'): string => textOf(pictureOf(playerAt(104, 20, { effects })).grid).find((line) => line.includes('AFTERGLOW')) ?? ''
    expect(reading('full')).toContain('207 MS TO 10 %')
    expect(reading('subtle')).toContain('104 MS TO 10 %')
    expect(reading('off')).toContain('NONE WHILE EFFECTS OFF')
  })
})
