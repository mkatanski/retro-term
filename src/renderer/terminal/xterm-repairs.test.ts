import type { IMarker } from '@xterm/headless'
import { Terminal } from '@xterm/headless/lib-headless/xterm-headless.mjs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTestSession, screenText } from './testing'
import { repairXterm } from './xterm-repairs'

const parse = (terminal: Terminal, data: string): Promise<void> =>
  new Promise((resolve) => { terminal.write(data, resolve) })

/** The same numbers for every run. */
function numbers(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return Math.floor((state / 2 ** 32) * below)
  }
}

const TEXT = ['a', 'b', ' ', '界', 'é', '🙂', '\u0301']
const CONTROLS = ['\r\n', '\n', '\r', '\b', '\t', '\x1bM', '\x1bD', '\x1bE', '\x1b7', '\x1b8', '\x1bc', '\x1b#8']
const MODES = [6, 7, 45, 47, 1047, 1048, 1049]
const FINALS = [...'ABCDEFGHIJKLMPSTXZ`abdefmrsu']

function randomOutput(next: (below: number) => number): string {
  const pick = <T>(from: readonly T[]): T | '' => from[next(from.length)] ?? ''
  const kind = next(10)
  if (kind < 4) return Array.from({ length: next(60) }, () => pick(TEXT)).join('')
  if (kind < 5) return pick(CONTROLS)
  if (kind < 6) return `\x1b[?${pick(MODES)}${pick(['h', 'l'])}`
  if (kind < 7) return `\x1b[${pick(['?', ''])}${next(4)}${pick(['J', 'K'])}`
  if (kind < 8) return `\x1b[${next(14) + 1};${next(24) + 1}H`
  if (kind < 9) return `\x1b[${next(14)};${next(14)}r`
  return `\x1b[${next(30)}${pick(FINALS)}`
}

describe('TERM-01 faults of xterm', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it.each([['normal', ''], ['alternate', '\x1b[?1049h']])('erases everything above from the last cell of the %s screen', async (_, enter) => {
    const { session, frame } = createTestSession(10, 4)
    await frame(`${enter}one\r\ntwo\x1b[4;10H\x1b[1J`)
    expect(screenText(session)).toEqual(['', '', '', ''])
    await frame('\x1b[Hstill here')
    expect(screenText(session)[0]).toBe('still here')
  })

  it('keeps protected text when it erases only the rest', async () => {
    const { session, frame } = createTestSession(10, 2)
    await frame('\x1b[1"qkept\x1b[0"q gone\x1b[2;10H\x1b[?1J')
    expect(screenText(session)[0]).toBe('kept')
  })

  it('fills a full-screen program that was opened in a small window and then enlarged', async () => {
    const { session, frame } = createTestSession(19, 4)
    session.resize(8, 2)
    await frame('\x1b[?1049h\r\n\r\n\r\n\x1b[H')
    session.resize(12, 9)
    const { length, baseY } = session.engine.buffer.active
    expect(length).toBeGreaterThanOrEqual(baseY + 9)
    await frame('top\x1b[9;1Hbottom')
    expect(screenText(session)).toEqual(['top', '', '', '', '', '', '', '', 'bottom'])
  })

  it('has a line for every row after any resize', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const next = numbers(7)
    for (let run = 0; run < 40; run++) {
      const terminal = new Terminal({ cols: next(24) + 2, rows: next(12) + 1, scrollback: [0, 3, 50][next(3)] ?? 0, allowProposedApi: true })
      const resize = repairXterm(terminal)
      const steps: string[] = []
      for (let step = 0; step < 25; step++) {
        if (next(6) === 0) {
          const size = [next(24) + 2, next(14) + 1] as const
          steps.push(size.join('x'))
          resize(...size)
        } else {
          const output = randomOutput(next)
          steps.push(output)
          await parse(terminal, output)
        }
        const { length, baseY, cursorY } = terminal.buffer.active
        expect(length, JSON.stringify(steps)).toBeGreaterThanOrEqual(baseY + terminal.rows)
        expect(cursorY, JSON.stringify(steps)).toBeLessThan(terminal.rows)
        expect(error, JSON.stringify(steps)).not.toHaveBeenCalled()
      }
      terminal.dispose()
    }
  })

  it.each([[90, 100, 80], [90, 100, 30], [500, 100, 80], [950, 100, 63], [2500, 100, 99]])(
    'APP-13 SHELL-09 lines of %i, %i columns made %i: with a full scrollback the screen stays and marks stay on their lines',
    async (length, from, to) => {
      for (let extra = 0; extra < 12; extra += 1) {
        const terminal = new Terminal({ cols: from, rows: 10, scrollback: 100, allowProposedApi: true })
        const resize = repairXterm(terminal)
        await parse(terminal, Array.from({ length: 300 + extra }, (_, index) => `${index}:`.padEnd(length, 'x')).join('\r\n'))
        const marks = new Map<string, IMarker>()
        for (let index = 0; index < 9; index += 1) {
          await parse(terminal, `\r\nshort ${index}`)
          const marker = terminal.registerMarker(0)
          if (marker !== undefined) marks.set(`short ${index}`, marker)
        }
        const { active } = terminal.buffer
        const screen = (): (string | undefined)[] => Array.from({ length: 9 }, (_, row) => active.getLine(active.baseY + active.cursorY - row)?.translateToString(true))
        const before = screen()
        resize(to, 10)
        expect(screen()).toEqual(before)
        for (const [text, marker] of marks) expect(active.getLine(marker.line)?.translateToString(true)).toBe(text)
        terminal.dispose()
      }
    },
  )

  it('loses only the marks of lines that no longer fit when a window gets narrower and wide again', async () => {
    const terminal = new Terminal({ cols: 60, rows: 8, scrollback: 200, allowProposedApi: true })
    const resize = repairXterm(terminal)
    const next = numbers(3)
    const marks: { readonly name: string; readonly marker: IMarker }[] = []
    const { active } = terminal.buffer
    for (let step = 0; step < 400; step += 1) {
      const marker = terminal.registerMarker(0)
      const name = `#${step}`
      if (marker !== undefined) marks.push({ name, marker })
      await parse(terminal, `${name} ${'y'.repeat(next(200))}\r\n`)
      if (step % 7 === 0) resize(next(50) + 10, next(12) + 2)
      const alive = marks.filter((mark) => !mark.marker.isDisposed)
      for (const mark of alive) expect(active.getLine(mark.marker.line)?.translateToString(true).split(' ')[0], `${mark.name} after ${step}`).toBe(mark.name)
      // Whatever begins in the buffer still has its mark.
      const begins = Array.from({ length: active.length }, (_, line) => active.getLine(line)).filter((line) => line?.translateToString(true).startsWith('#') === true)
      expect(alive.length).toBe(begins.length)
    }
  })

  it('goes on after a sequence nobody foresaw', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const terminal = new Terminal({ cols: 10, rows: 2, allowProposedApi: true })
    repairXterm(terminal)
    terminal.parser.registerCsiHandler({ final: 'z' }, () => { throw new TypeError('a fault of its own') })
    await parse(terminal, 'a\x1b[5zlost')
    await parse(terminal, 'b')
    expect(terminal.buffer.active.getLine(0)?.translateToString(true)).toBe('ab')
    expect(error).toHaveBeenCalledOnce()
  })
})
