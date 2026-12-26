import { describe, expect, it } from 'vitest'
import type { PhosphorId } from '@shared/settings'
import { ANSI_PALETTE } from '../contracts/ansi-palette'
import { CellFlag } from '../contracts/cell-grid'
import { createFlashGate } from '../effects/flash-gate'
import { hexToLinear, PHOSPHORS } from '../gpu/phosphor'
import { cellStyle } from '../gpu/text/cell-style'
import { MIN_TEXT_CONTRAST, resolveCellColors } from '../gpu/text/cell-colors'
import { contrastRatio, luminance, toOklch } from '../gpu/text/color-space'
import { paletteColor } from './palette'
import { createTestSession, screenText, type TestSession } from './testing'

const BEL = '\x07'
const ST = '\x1b\\'
const osc = (text: string, end = BEL): string => `\x1b]${text}${end}`
const ask = (...numbers: readonly number[]): string => osc(`4;${numbers.map((number) => `${number};?`).join(';')}`)

/** On the colour tube, where a colour is shown as it is. */
function colorSession(cols?: number, rows?: number, scrollback?: number): TestSession {
  const test = createTestSession(cols, rows, scrollback)
  test.session.setPhosphor('color')
  return test
}

/** The light of the text in a cell, as it leaves the tube. */
const glyphIn = ({ session }: TestSession, cell: number, phosphor: PhosphorId) => resolveCellColors(cellStyle(session.grid, cell, false), PHOSPHORS[phosphor]).glyph

describe('the 256 colours of a channel', () => {
  it('COLOR-07 shows the colours that a program sets, of text, fields and underlines', async () => {
    const { session, frame } = colorSession()
    await frame(`${osc('4;1;#102030;200;rgb:a0/b0/c0')}\x1b[31ma\x1b[0;48;5;200mb\x1b[0;4;58:5:200mc\x1b[0;33md`)
    const { fg, bg, underlineColor } = session.grid
    expect([fg[0], bg[1], underlineColor[2], fg[3]]).toEqual([0x102030, 0xa0b0c0, 0xa0b0c0, ANSI_PALETTE[3]])
  })

  it('COLOR-07 colours the text anew that is there already, also in the scrollback', async () => {
    const { session, frame } = colorSession(10, 3)
    await frame(`\x1b[38;5;20mold\x1b[m${'\r\nline'.repeat(6)}\r\n\x1b[38;5;20mnew`)
    expect(session.grid.fg[2 * 10]).toBe(paletteColor(20))
    expect(await frame(osc('4;20;#00ff00'))).toBe(true)
    expect(session.grid.fg[2 * 10]).toBe(0x00ff00)
    session.scrollLines(-100)
    session.sync()
    expect(screenText(session)[0]).toBe('old')
    expect(session.grid.fg[0]).toBe(0x00ff00)
  })

  it('COLOR-07 text in new colours does not glow as if it were new', async () => {
    const { session, clock, frame } = colorSession(10, 3)
    await frame('\x1b[31mred')
    clock.time += 10
    await frame(osc('4;1;#ffffff'))
    expect(session.grid.changedAt[0]).toBe(Number.NEGATIVE_INFINITY)
  })

  it.each([['all of them', osc('104')], ['all of them, with nothing behind the semicolon', osc('104;')], ['a reset', '\x1bc'], ['the numbers named', osc('104;1;20;999;x')]])(
    'COLOR-07 %s come back', async (_name, sequence) => {
      const { session, frame } = colorSession()
      await frame(osc('4;1;#010101;20;#020202;21;#030303'))
      await frame(`${sequence}\x1b[31ma\x1b[38;5;20mb\x1b[38;5;21mc`)
      const isNamed = sequence.includes('999')
      expect([...session.grid.fg.slice(0, 3)]).toEqual([ANSI_PALETTE[1], paletteColor(20), isNamed ? 0x030303 : paletteColor(21)])
    })

  it('COLOR-07 IMG-10 the colour of a part of a picture is a number and no colour, whatever a program makes of it', async () => {
    const { session, frame } = colorSession()
    await frame(`${osc('4;1;#010203;4;#040506')}\x1b[31;44m\u{10eeee}\u0305\u0305`)
    expect([session.grid.chars[0], session.grid.bg[0]]).toEqual(['', 0x040506])
    expect((session.grid.flags[0] ?? 0) & (CellFlag.OwnAnsiFg | CellFlag.OwnDarkFg)).toBe(0)
  })

  it('COLOR-07 a soft reset leaves them alone: tput init in a start file must not take away what stands above it', async () => {
    const { session, frame } = colorSession()
    await frame(`${osc('4;1;#010203')}\x1b[!p\x1b[31ma`)
    expect(session.grid.fg[0]).toBe(0x010203)
  })

  it('COLOR-07 they outlive the command that has set them, and belong to one channel', async () => {
    const [one, other] = [colorSession(), colorSession()]
    await one.frame(`${osc('133;A')}${osc('133;C')}${osc('4;1;#010203')}${osc('133;D;0')}${osc('133;A')}\x1b[31ma`)
    await other.frame('\x1b[31ma')
    expect([one.session.grid.fg[0], other.session.grid.fg[0]]).toEqual([0x010203, ANSI_PALETTE[1]])
  })

  it.each(['4;1', '4;1;', '4;;#ffffff', '4;256;#ffffff', '4;-1;#ffffff', '4;x;#ffffff', '4;1;red', '4;1.5;#ffffff', '4', '5;0;#ffffff', '105', '4;99999999999999999999;?', '5;1;?', '12;?'])(
    'COLOR-07 ignores OSC %s', async (sequence) => {
      const { session, sent, frame } = colorSession()
      await frame(`${osc(sequence)}\x1b[31ma`)
      expect([session.grid.fg[0], sent]).toEqual([ANSI_PALETTE[1], []])
    })

  it('COLOR-07 what cannot be read does not spoil the rest', async () => {
    const { session, frame } = colorSession()
    await frame(`${osc('4;1;red;2;#010203;300;#ffffff;3;rgb:4/5/6')}\x1b[31ma\x1b[32mb\x1b[33mc`)
    expect([...session.grid.fg.slice(0, 3)]).toEqual([ANSI_PALETTE[1], 0x010203, 0x445566])
  })
})

describe('questions for the colours', () => {
  it('COLOR-07 answers with what the tube shows, ending like the question', async () => {
    const { sent, feed } = colorSession()
    await feed(`${osc('4;110;?')}${osc('4;110;?', ST)}${osc('4;1;?')}`)
    expect(sent).toEqual([osc('4;110;rgb:8787/afaf/d7d7'), osc('4;110;rgb:8787/afaf/d7d7', ST), osc('4;1;rgb:dddd/5b5b/4949')])
  })

  it('COLOR-07 answers several in one sequence one by one, and what stands before a question counts already', async () => {
    const { sent, feed } = colorSession()
    await feed(osc('4;20;?;20;#123456;20;?;21;?', ST))
    expect(sent.join('')).toBe([osc('4;20;rgb:0000/0000/d7d7', ST), osc('4;20;rgb:1212/3434/5656', ST), osc('4;21;rgb:0000/0000/ffff', ST)].join(''))
  })

  it('COLOR-07 COLOR-02 answers on a monochrome tube with light of its phosphor', async () => {
    const { session, sent, feed } = createTestSession()
    for (const phosphor of ['amber', 'green', 'ice', 'p7'] as const) {
      session.setPhosphor(phosphor)
      sent.length = 0
      await feed(`${osc('4;150;#0000ff')}${ask(1, 150)}`)
      const lights = Array.from(sent.join('').matchAll(/rgb:(..)..\/(..)..\/(..)../g), ([, r, g, b]) => hexToLinear(Number.parseInt(`${r}${g}${b}`, 16)))
      expect(lights).toHaveLength(2)
      for (const light of lights) {
        const turn = Math.abs(toOklch(light).hue - toOklch(PHOSPHORS[phosphor].text).hue)
        expect(Math.min(turn, 360 - turn), phosphor).toBeLessThan(21)
      }
    }
  })

  it('COLOR-07 a program that asks, changes and puts back gets the old colours, on every tube', async () => {
    for (const phosphor of ['amber', 'color'] as const) {
      const test = createTestSession()
      test.session.setPhosphor(phosphor)
      await test.frame(`${ask(0, 1, 20)}\x1b[31ma`)
      const answers = test.sent.join('')
      const before = glyphIn(test, 0, phosphor)
      await test.frame(osc('4;0;#ffffff;1;#00ff00;20;#ff0000'))
      expect(glyphIn(test, 0, phosphor)).not.toEqual(before)
      await test.frame(answers)
      expect(glyphIn(test, 0, phosphor)).toEqual(before)
      test.sent.length = 0
      await test.feed(ask(0, 1, 20))
      expect(test.sent.join('')).toBe(answers)
    }
  })

  it('COLOR-07 answers for all 256 at once, however the question arrives', async () => {
    const { sent, feed } = colorSession()
    const question = ask(...Array.from({ length: 256 }, (_, index) => index))
    for (let from = 0; from < question.length; from += 100) await feed(question.slice(from, from + 100))
    const answers = sent.join('').split(BEL).slice(0, -1)
    expect(answers).toHaveLength(256)
    expect(answers[255]).toBe('\x1b]4;255;rgb:eeee/eeee/eeee')
  })

  it('NFR-09 a flood of questions in one sequence is cut off', async () => {
    const { sent, feed } = colorSession()
    await feed(osc(`4${';1;?'.repeat(200_000)}`))
    expect(sent.join('').split(BEL).length - 1).toBe(512)
    await feed(ask(2))
    expect(sent.at(-1)).toBe(osc('4;2;rgb:8787/c6c6/5555'))
  })
})

describe('set colours on the tube', () => {
  const COLORS = [0x000000, 0x1c1a16, 0x202020, 0x0000ff, 0xff0000, 0x808080, 0xffffff]

  it.each(['amber', 'green', 'ice', 'p7'] as const)('COLOR-07 COLOR-02 %s shows them as light, like a true colour', async (phosphor) => {
    const test = createTestSession()
    test.session.setPhosphor(phosphor)
    for (const color of COLORS) {
      const hex = color.toString(16).padStart(6, '0')
      const [r, g, b] = hex.match(/../g)?.map((digits) => Number.parseInt(digits, 16)) ?? []
      await test.frame(`\x1bc${osc(`4;200;#${hex}`)}\x1b[38;5;200ma\x1b[38;2;${r};${g};${b}mb`)
      expect(glyphIn(test, 0, phosphor), hex).toEqual(glyphIn(test, 1, phosphor))
    }
  })

  it.each(['amber', 'green', 'ice', 'p7', 'color'] as const)('COLOR-07 COLOR-04 text in one of the first 16 can be read on %s, whatever a program makes of them', async (phosphor) => {
    const test = createTestSession()
    test.session.setPhosphor(phosphor)
    const raster = luminance(PHOSPHORS[phosphor].rasterCentre)
    for (const color of COLORS) {
      for (const field of COLORS) {
        if (color === field) continue
        const [text, behind] = [color, field].map((value) => value.toString(16).padStart(6, '0'))
        await test.frame(`\x1bc${osc(`4;1;#${text};8;#${text};12;#${behind}`)}\x1b[31ma\x1b[90mb\x1b[104mc`)
        expect(contrastRatio(luminance(glyphIn(test, 0, phosphor)), raster), `${text} on the raster`).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(luminance(glyphIn(test, 1, phosphor)), raster), `${text} on the raster, as ANSI 8`).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
        const { glyph, field: light } = resolveCellColors(cellStyle(test.session.grid, 2, false), PHOSPHORS[phosphor])
        expect(contrastRatio(luminance(glyph), luminance(light ?? [0, 0, 0])), `${text} on ${behind}`).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
      }
    }
  })

  it('COLOR-07 COLOR-05 the COLOR tube shows the other 240 and true colours as given, whatever the first 16 are', async () => {
    const test = colorSession()
    await test.frame(`${osc('4;1;#101010;100;#101010')}\x1b[31ma\x1b[38;5;100mb\x1b[38;2;16;16;16mc`)
    const given = hexToLinear(0x101010)
    expect([glyphIn(test, 1, 'color'), glyphIn(test, 2, 'color')]).toEqual([given, given])
    expect(luminance(glyphIn(test, 0, 'color'))).toBeGreaterThan(luminance(given))
    expect(test.session.grid.flags.slice(0, 3).map((flags) => flags & CellFlag.OwnAnsiFg)).toEqual(Uint32Array.of(CellFlag.OwnAnsiFg, 0, 0))
  })

  it('COLOR-07 a program may still hide text by writing it in the colour behind it', async () => {
    const test = colorSession()
    await test.frame(`${osc('4;1;#101010;12;#101010')}\x1b[31;104ma`)
    const { glyph, field } = resolveCellColors(cellStyle(test.session.grid, 0, false), PHOSPHORS.color)
    expect(glyph).toEqual(field)
  })
})

describe('flashes by changes of the colours', () => {
  const LEAST_AREA = 20

  /** A channel that shares the real budget, and the moments at which much of its picture has changed its light. */
  function budgeted() {
    const gate = createFlashGate()
    const flashes: number[] = []
    const noted = (allow: (time: number) => boolean) => (time: number): boolean => {
      const may = allow(time)
      if (may) flashes.push(time)
      return may
    }
    const test = createTestSession(20, 5, 100, {
      mayFlash: noted((time) => gate.allowText(time)),
      recoloring: { mayChange: noted((time) => gate.allowShow(time)), freeCells: () => LEAST_AREA },
    })
    test.session.setPhosphor('color')
    const run = async (seconds: number, output: (time: number) => string): Promise<void> => {
      for (const until = test.clock.time + seconds; test.clock.time < until; test.clock.time += 1 / 60) {
        await test.feed(output(test.clock.time))
        if (test.session.pending) test.session.sync()
      }
    }
    const most = (): number => Math.max(0, ...flashes.map((from) => flashes.filter((time) => time >= from && time <= from + 1).length))
    return { ...test, gate, flashes, run, most }
  }

  const FULL = `\x1b[44m${' '.repeat(100)}\x1b[H`
  const isLight = (time: number): boolean => Math.floor(time * 50) % 2 === 0

  it('COLOR-08 a field turned light and dark 50 times a second changes at most three times, and ends as the program has left it', async () => {
    for (const last of ['#ffffff', '#000000']) {
      const { session, run, most, flashes } = budgeted()
      const seen: number[] = []
      await run(0.1, () => FULL)
      await run(4, (time) => {
        if (session.grid.bg[0] !== seen.at(-1)) seen.push(session.grid.bg[0] ?? 0)
        return osc(`4;4;${isLight(time) ? '#ffffff' : '#000000'}`)
      })
      expect(seen.length).toBeGreaterThan(3)
      expect(seen.length).toBeLessThanOrEqual(flashes.length + 1)
      expect(most()).toBeLessThanOrEqual(3)
      await run(1 / 60, () => osc(`4;4;${last}`))
      await run(1.1, () => '')
      expect(session.grid.bg[0]).toBe(Number.parseInt(last.slice(1), 16))
      expect(session.pending).toBe(false)
    }
  })

  it('COLOR-08 so do colours, flashing text and the bell together', async () => {
    const { gate, flashes, run, most } = budgeted()
    await run(0.1, () => FULL)
    await run(6, (time) => {
      if (gate.allow(time)) flashes.push(time)
      const letter = isLight(time) ? 'M' : 'W'
      return `${osc(`4;4;${isLight(time) ? '#ffffff' : '#000000'}`)}\x1b[44m${letter.repeat(100)}\x1b[H`
    })
    expect(flashes.length).toBeGreaterThan(6)
    expect(most()).toBeLessThanOrEqual(3)
  })

  it('COLOR-08 colours taken back and set again count as well', async () => {
    const { run, most, flashes } = budgeted()
    await run(0.1, () => FULL)
    await run(3, (time) => (isLight(time) ? osc('4;4;#ffffff') : osc('104')))
    expect(flashes.length).toBeGreaterThan(2)
    expect(most()).toBeLessThanOrEqual(3)
  })

  it('COLOR-08 a colour of little on the screen, of blanks or of text long gone may change at once', async () => {
    const { session, run, flashes } = budgeted()
    await run(0.1, () => `\x1b[0;34m${' '.repeat(80)}\x1b[44m${' '.repeat(LEAST_AREA)}\x1b[H`)
    flashes.length = 0
    await run(2, (time) => osc(`4;4;${isLight(time) ? '#ffffff' : '#000000'}`))
    expect(flashes).toEqual([])
    expect(session.pending).toBe(false)
  })

  it('COLOR-08 what the terminal answers does not wait, and neither does plain text', async () => {
    const { gate, session, sent, run } = budgeted()
    await run(0.1, () => FULL)
    gate.allowShow(1.1)
    await run(0.05, () => `${osc('4;4;#ffffff')}${ask(4)}\x1b[mx\x1b[H`)
    expect(session.grid.bg[1]).toBe(ANSI_PALETTE[4])
    expect(session.grid.chars[0]).toBe('x')
    expect(sent[0]).toBe(osc('4;4;rgb:ffff/ffff/ffff'))
  })

  it('COLOR-08 a terminal that comes back on the tube is there in its own colours, and that does not make the next change free', async () => {
    const { gate, session, clock, run } = budgeted()
    await run(0.1, () => FULL)
    gate.allow(clock.time)
    await run(0.05, () => osc('4;4;#ffffff'))
    expect(session.grid.bg[0]).toBe(ANSI_PALETTE[4])
    session.comeUp()
    session.sync()
    expect(session.grid.bg[0]).toBe(0xffffff)
    session.comeUp()
    await run(0.05, () => osc('4;4;#000000'))
    expect(session.grid.bg[0]).toBe(0xffffff)
  })
})
