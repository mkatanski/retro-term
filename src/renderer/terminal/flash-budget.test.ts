import { describe, expect, it } from 'vitest'
import { TerminalSession } from './terminal-session'
import { createFlashGate } from '../effects/flash-gate'

const COLS = 40
const ROWS = 20
const FRAME = 1 / 60

/** Lets a program write something at a steady rate and collects, per cell, when it started to flash. */
async function record({ hertz, seconds, write, mayFlash }: {
  readonly hertz: number
  readonly seconds: number
  readonly write: (step: number) => string
  readonly mayFlash?: (t: number) => boolean
}): Promise<{ perCell: number[][]; starts: number[] }> {
  let time = 1
  const gate = createFlashGate()
  const session = new TerminalSession({ cols: COLS, rows: ROWS, now: () => time, mayFlash: mayFlash ?? ((t) => gate.allowText(t)) })
  session.sync()
  const perCell: number[][] = Array.from({ length: COLS * ROWS }, () => [])
  const starts: number[] = []
  let step = 0
  for (let frame = 0; frame < seconds * 60; frame += 1) {
    time = 1 + frame * FRAME
    if (frame * FRAME >= step / hertz) {
      const text = write(step)
      await new Promise<void>((resolve) => { session.write(text, resolve) })
      step += 1
    }
    session.sync()
    let flashed = 0
    session.grid.changedAt.forEach((changedAt, index) => {
      if (changedAt !== time) return
      flashed += 1
      perCell[index]?.push(time)
    })
    if (flashed > COLS * ROWS * 0.03) starts.push(time)
  }
  return { perCell, starts }
}

/** The largest number of entries within any second. */
const mostPerSecond = (times: readonly number[]): number =>
  Math.max(0, ...times.map((time) => times.filter((other) => other >= time && other < time + 1).length))

const redraw = (rows: number) => (step: number): string =>
  `\x1b[H${Array.from({ length: rows }, () => (step % 2 === 0 ? 'M' : 'W').repeat(COLS)).join('')}`

describe('NFR-08 the flash of fresh text', () => {
  it.each([4, 6, 10, 30])('a program that redraws a fifth of the screen at %i Hz starts at most three flashes a second', async (hertz) => {
    const { perCell, starts } = await record({ hertz, seconds: 5, write: redraw(ROWS / 5) })
    expect(mostPerSecond(starts)).toBeLessThanOrEqual(3)
    expect(starts.length).toBeGreaterThan(2)
    expect(Math.max(...perCell.map(mostPerSecond))).toBeLessThanOrEqual(3)
  })

  it('no single cell flashes more than three times a second, however small the change', async () => {
    const { perCell } = await record({ hertz: 12, seconds: 4, write: (step) => `\r${'|/-\\'[step % 4]}` })
    expect(mostPerSecond(perCell[0] ?? [])).toBeLessThanOrEqual(3)
    expect(perCell[0]?.length).toBeGreaterThan(6)
  })

  it('many small changes count together', async () => {
    const row = (step: number): string => `\x1b[${(step % ROWS) + 1};1H${String.fromCharCode(65 + (step % 26)).repeat(COLS / 2)}`
    const { perCell } = await record({ hertz: 60, seconds: 3, write: row, mayFlash: () => false })
    const cellsPerSecond = perCell.flat().filter((time) => time < 2).length
    expect(cellsPerSecond).toBeLessThanOrEqual(3 * COLS * ROWS * 0.03)
  })

  it('CRT-05 typing always flashes', async () => {
    const { perCell } = await record({ hertz: 15, seconds: 2, write: () => 'x', mayFlash: () => false })
    expect(perCell.filter((times) => times.length === 1)).toHaveLength(30)
  })

  it('CRT-05 output that arrives in a few pieces flashes as one', async () => {
    let asked = 0
    const { perCell } = await record({
      hertz: 60,
      seconds: 0.5,
      write: (step) => (step < 4 ? 'y'.repeat(COLS) : ''),
      mayFlash: () => {
        asked += 1
        return true
      },
    })
    expect(asked).toBe(1)
    expect(perCell.filter((times) => times.length === 1)).toHaveLength(4 * COLS)
  })
})
