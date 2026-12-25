import { createCellGrid } from '../../contracts/cell-grid'
import { createContactSheet } from '../../gpu/crt/lab/contact-sheet'
import { createTubeLab } from '../../gpu/crt/lab/tube-lab'
import { REFERENCE_TEXT } from '../fixtures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams } from '../monitor'

const FRAME = 1 / 120
const KEY_SECONDS = 0.09
const TYPED = 'cat /var/log/access.log'

/**
 * CRT-05, COLOR-06: text on the move in close-up. Steady text, a line being typed, text that was erased 20, 150, 500 ms and
 * 1 s ago, and output that scrolls by 20 and by 60 lines a second.
 * Options: those of the `monitor` scene; ?phosphor=p7 for the tube with two layers.
 */
const scene: LabScene = {
  async render({ width, height, dpr, params }) {
    const sheet = createContactSheet(2, 4, width, height, dpr)
    const lab = await createTubeLab(settingsFromParams(params), { still: true, reducedMotion: params.get('motion') === 'reduced' })
    const { cols, rows } = lab.metrics
    const part = lab.part(0, 0, 0.5, 0.36)

    const grid = createCellGrid(cols, rows)
    grid.changedAt.fill(-10)
    let time = 0
    let cursor = { col: 0, row: 0 }
    const write = (lines: readonly string[]): void => {
      for (let cell = 0; cell < grid.chars.length; cell += 1) {
        const line = lines[Math.floor(cell / cols)] ?? ''
        const char = (line[cell % cols] ?? '').trim()
        if (grid.chars[cell] === char) continue
        grid.chars[cell] = char
        grid.changedAt[cell] = time
      }
      grid.revision += 1
    }
    const run = (seconds: number): void => {
      for (let frame = 0; frame < Math.max(1, Math.round(seconds / FRAME)); frame += 1) {
        time += FRAME
        lab.draw(time, grid, { cursor: { ...cursor, visible: true, style: 'block', blink: false, focused: true, movedAt: 0 } })
      }
    }

    const page = REFERENCE_TEXT.slice(0, 8)
    cursor = { col: 0, row: 9 }
    write(page)
    run(3)
    sheet.add(lab.canvas, part, 'steady text')

    const prompt = '~ > '
    write([prompt, ...page.slice(1)])
    run(3)
    for (let count = 1; count <= TYPED.length; count += 1) {
      write([prompt + TYPED.slice(0, count), ...page.slice(1)])
      cursor = { col: prompt.length + count, row: 0 }
      run(count === TYPED.length ? FRAME * 2 : KEY_SECONDS)
    }
    sheet.add(lab.canvas, part, `typing, ${KEY_SECONDS * 1000} ms a key`)

    let gone = 0
    for (const seconds of [0.02, 0.15, 0.5, 1]) {
      if (gone === 0) {
        cursor = { col: 0, row: 9 }
        write(page)
        run(3)
        write(page.map((line, row) => (row % 2 === 0 ? line : '')))
      }
      run(seconds - gone)
      gone = seconds
      sheet.add(lab.canvas, part, `every other line erased ${seconds * 1000} ms ago`)
    }

    const log = Array.from({ length: 120 }, (_, index) => `${String(1000 + index)}  ${REFERENCE_TEXT[index % REFERENCE_TEXT.length] ?? ''}`)
    cursor = { col: 0, row: rows - 1 }
    for (const rate of [20, 60]) {
      for (let line = 0; line < 40; line += 1) {
        write(log.slice(line, line + rows - 1))
        run(1 / rate)
      }
      sheet.add(lab.canvas, part, `scrolling, ${rate} lines a second`)
    }
  },
}

export default scene
