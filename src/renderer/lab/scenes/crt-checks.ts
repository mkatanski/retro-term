import { DEFAULT_SETTINGS, PHOSPHOR_IDS, type PhosphorId, type Settings } from '@shared/settings'
import type { Rect, Size } from '../../chassis/layout'
import { createCellGrid, type CellGrid } from '../../contracts/cell-grid'
import type { RenderInput } from '../../contracts/render'
import { STEADY_SIGNAL } from '../../contracts/signal'
import { coilField } from '../../gpu/crt/lab/coil'
import { createTubeLab, type TubeLab } from '../../gpu/crt/lab/tube-lab'
import { PHOSPHORS, srgbToLinear, type LinearRgb } from '../../gpu/phosphor'
import { luminance, toOklch } from '../../gpu/text/color-space'
import type { LabScene } from '../lab-scene'

const MINUTE = 60
const FRAME = 1 / 60
/** For long waits; the renderer takes no longer steps. */
const LONG_FRAME = 0.1
/** Seconds after which no phosphor glows any more. */
const DARK = 4
const BLOCK = { cols: 14, rows: 4 }
const SMALLEST: Size = { width: 720, height: 520 }
const DEFAULT: Size = { width: 1280, height: 960 }
/** A whole 27" display. */
const LARGEST: Size = { width: 2560, height: 1410 }

const results: string[] = []

function check(condition: boolean, message: string): void {
  results.push(`${condition ? 'ok    ' : 'FAILED'} ${message}`)
}

const mean = ({ data }: ImageData): LinearRgb => {
  const sum: [number, number, number] = [0, 0, 0]
  for (let at = 0; at < data.length; at += 4) {
    for (const channel of [0, 1, 2] as const) sum[channel] += srgbToLinear((data[at + channel] ?? 0) / 255)
  }
  const count = data.length / 4
  return [sum[0] / count, sum[1] / count, sum[2] / count]
}

/** A tube with one lit block on it, and a clock. */
class Bench {
  readonly lab: TubeLab
  readonly empty: CellGrid
  readonly block: CellGrid
  /** Empty until strike(). */
  readonly page: CellGrid
  /** Inside the block, away from its edges. */
  readonly inside: Rect
  #time = 0

  constructor(lab: TubeLab) {
    this.lab = lab
    const { cols, rows, originX, originY, cellWidth, cellHeight } = lab.metrics
    this.empty = createCellGrid(cols, rows)
    this.block = createCellGrid(cols, rows)
    this.page = createCellGrid(cols, rows)
    for (const grid of [this.empty, this.block, this.page]) grid.changedAt.fill(-10)
    const [left, top] = [Math.round(cols * 0.4), Math.round(rows * 0.4)]
    for (let row = top; row < top + BLOCK.rows; row += 1) {
      this.block.chars.fill('█', row * cols + left, row * cols + left + BLOCK.cols)
    }
    const glass = lab.part(0, 0, 1, 1)
    const at = (col: number, row: number, across: number, down: number): Rect => ({
      x: glass.x + Math.round((originX + col * cellWidth) * 2),
      y: glass.y + Math.round((originY + row * cellHeight) * 2),
      width: Math.round(across * cellWidth * 2),
      height: Math.round(down * cellHeight * 2),
    })
    this.inside = at(left + 3, top + 1, BLOCK.cols - 6, 2)
  }

  /** Lets a picture stand for a while; every frame gets the same change. */
  show(grid: CellGrid, seconds: number, change: Partial<RenderInput> = {}): void {
    const frame = seconds < 1 ? FRAME : LONG_FRAME
    for (let left = Math.max(1, Math.round(seconds / frame)); left > 0; left -= 1) {
      this.#time += frame
      this.lab.draw(this.#time, grid, change)
    }
  }

  /** Puts the block on the page as if it were typed in the next frame. A page that was not on the screen before is a new picture and does not flash. */
  strike(): void {
    this.block.chars.forEach((char, cell) => {
      if (char === '') return
      this.page.chars[cell] = char
      this.page.changedAt[cell] = this.#time + FRAME
    })
    this.page.revision += 1
  }

  light(part: Rect): LinearRgb {
    return mean(this.lab.pixels(part))
  }
}

async function bench(change: Partial<Settings>, size = DEFAULT): Promise<Bench> {
  return new Bench(await createTubeLab({ ...DEFAULT_SETTINGS, interference: 0, ...change }, { still: true, size }))
}

/** TUBE-01, TUBE-03: how much light the ghost adds, as a share of text light. */
async function checkGhost(phosphor: PhosphorId): Promise<void> {
  const tube = await bench({ phosphor, burnIn: 1, glass: 0 })
  tube.show(tube.empty, DARK)
  const bare = luminance(tube.light(tube.inside))
  tube.show(tube.block, DARK)
  const text = luminance(tube.light(tube.inside)) - bare
  const ghost = (): number => {
    tube.show(tube.empty, DARK)
    return (luminance(tube.light(tube.inside)) - bare) / text
  }
  const after = (grid: CellGrid, minutes: number): number => {
    tube.show(grid, DARK)
    tube.lab.age(minutes * MINUTE)
    return ghost()
  }
  const [trace, full] = [after(tube.block, 5), after(tube.block, 15)]
  const percent = (share: number): string => `${(share * 100).toFixed(2)} %`
  const raster = (share: number): string => `${percent(share)} of text light, ${percent((share * text) / bare)} of the raster`
  check(trace > full * 0.4 && trace * text > bare * 0.05, `TUBE-01 ${phosphor}: after 5 min the ghost is ${raster(trace)}`)
  check(full <= 0.06 && full * text > bare * 0.1, `TUBE-01 ${phosphor}: after 20 min it is ${raster(full)}`)
  const faded = after(tube.empty, 10)
  check(faded < full * 0.1, `TUBE-01 ${phosphor}: 10 min later ${raster(faded)}`)
  after(tube.block, 20)
  tube.show(tube.empty, FRAME, { signal: { ...STEADY_SIGNAL, degauss: 1 } })
  const gone = ghost()
  check(Math.abs(gone * text) < bare * 0.002, `TUBE-03 ${phosphor}: after a degaussing ${raster(gone)}`)
  tube.lab.dispose()
}

/** Contrast of strokes against the gaps between them in every cell of a page of text. */
function contrasts({ lab }: Bench): number[] {
  const { cols, rows, originX, originY, cellWidth, cellHeight } = lab.metrics
  const { data, width } = lab.pixels(lab.part(0, 0, 1, 1))
  return Array.from({ length: cols * rows }, (_, cell) => {
    const [left, top] = [Math.round((originX + (cell % cols) * cellWidth) * 2), Math.round((originY + Math.floor(cell / cols) * cellHeight) * 2)]
    const levels: number[] = []
    for (let y = top; y < top + cellHeight * 2; y += 2) {
      for (let x = left + (Math.floor(y / 2) % 2); x < left + cellWidth * 2; x += 2) {
        const at = (y * width + x) * 4
        const channel = (offset: number): number => srgbToLinear((data[at + offset] ?? 0) / 255)
        levels.push(luminance([channel(0), channel(1), channel(2)]))
      }
    }
    levels.sort((dark, light) => dark - light)
    const average = (part: readonly number[]): number => part.reduce((sum, level) => sum + level, 0) / part.length
    return (average(levels.slice(-Math.ceil(levels.length * 0.08))) + 0.05) / (average(levels.slice(0, levels.length / 2)) + 0.05)
  })
}

/** GLASS-01: text anywhere on the glass, the window anywhere on its display. The darkest raster loses most: that of COLOR. */
async function checkGlass(size: Size): Promise<void> {
  const page = async (glass: number, x: number, y: number): Promise<number[]> => {
    const tube = await bench({ phosphor: 'color', glass, burnIn: 0 }, size)
    tube.block.chars.fill('l')
    tube.show(tube.block, FRAME, { place: { x, y } })
    const all = contrasts(tube)
    tube.lab.dispose()
    return all
  }
  const clean = await page(0, 0, 0)
  let worst = 0
  for (const [x, y] of [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    const dirty = await page(1, x, y)
    worst = Math.max(worst, ...dirty.map((contrast, cell) => 1 - contrast / (clean[cell] ?? 0)))
  }
  check(worst < 0.05 && worst > 0.01, `GLASS-01: in a window of ${size.width} x ${size.height} dirt at 100 takes ${(worst * 100).toFixed(1)} % of the contrast of text at most`)
}

/** TUBE-03: the picture comes to rest when the field of the coil dies; it must not jump in the frame after that. */
async function checkLetGo(phosphor: PhosphorId): Promise<void> {
  const tube = await bench({ phosphor, glass: 0, burnIn: 0 })
  const { chars } = tube.block
  chars.forEach((_, cell) => { chars[cell] = cell % 3 === 0 ? '█' : '' })
  tube.show(tube.block, 1, { signal: { ...STEADY_SIGNAL, degauss: 1e-6, degaussAge: 1.4 } })
  const glass = tube.lab.part(0, 0, 1, 1)
  const last = tube.lab.pixels(glass).data
  tube.show(tube.block, FRAME)
  const jump = tube.lab.pixels(glass).data.reduce((most, value, at) => Math.max(most, Math.abs(value - (last[at] ?? 0))), 0)
  check(jump <= 2, `TUBE-03 ${phosphor}: when the coil lets go, px change by ${jump} of 255 at most`)
  tube.lab.dispose()
}

/** TUBE-02: a picture stands for 20 minutes without a frame, and the next frame comes in a window of another size. */
async function checkResize(): Promise<void> {
  const ghost = async (size: Size | null): Promise<number> => {
    const tube = await bench({ glass: 0, burnIn: 1 })
    tube.block.chars.fill('█')
    tube.show(tube.block, 1)
    tube.lab.age(20 * MINUTE)
    if (size !== null) tube.lab.resize(size)
    const { cols, rows } = tube.lab.metrics
    tube.show(createCellGrid(cols, rows), DARK)
    const light = luminance(tube.light(tube.lab.part(0.4, 0.4, 0.2, 0.2)))
    tube.lab.dispose()
    return light
  }
  const change = (await ghost({ width: 1100, height: 800 })) / (await ghost(null))
  check(Math.abs(change - 1) < 0.02, `TUBE-02: a resize keeps ${(change * 100).toFixed(1)} % of the light of a ghost it uncovers`)
}

/** LOAD-02: a machine under full load dims the picture a little. */
async function checkLoad(): Promise<void> {
  const tube = await bench({ glass: 0, burnIn: 0 })
  tube.show(tube.block, 1)
  const idle = luminance(tube.light(tube.inside))
  tube.show(tube.block, FRAME, { signal: { ...STEADY_SIGNAL, load: 1 } })
  const loss = 1 - luminance(tube.light(tube.inside)) / idle
  check(loss > 0.005 && loss <= 0.031, `LOAD-02: full load takes ${(loss * 100).toFixed(2)} % of the light`)
  tube.lab.dispose()
}

/** Most flashes in any second: pairs of opposite changes by a tenth of full white, the way WCAG 2.3.1 counts them. */
function flashesPerSecond(levels: readonly number[], framesPerSecond: number): number {
  let [turn, extreme] = [0, levels[0] ?? 0]
  const swings: number[] = []
  levels.forEach((level, frame) => {
    const change = level - extreme
    if (turn !== 0 && change * turn > 0) extreme = level
    else if (Math.abs(change) >= 0.1) {
      turn = Math.sign(change)
      extreme = level
      swings.push(frame)
    }
  })
  const within = swings.map((first) => swings.filter((frame) => frame >= first && frame < first + framesPerSecond).length)
  return Math.floor(Math.max(0, ...within) / 2)
}

/** Side of the tiles the glass is divided into, CSS px. */
const TILE = 32
/** Ten degrees of the field of view in tiles, WCAG 2.3.1. */
const FIELD = { columns: 11, rows: 8 }

/** NFR-08: the worst case is a degaussing of a screen that is lit all over. At its edges the picture swings in and out. */
async function checkFlashes(phosphor: PhosphorId, size: Size): Promise<void> {
  const tube = await bench({ phosphor, brightness: 1, glass: 0, burnIn: 0 }, size)
  tube.block.chars.fill('█')
  tube.block.revision += 1
  tube.show(tube.block, 1)
  const glass = tube.lab.part(0, 0, 1, 1)
  const [columns, rows] = [Math.floor(glass.width / (TILE * 2)), Math.floor(glass.height / (TILE * 2))]
  const levels = Array.from({ length: columns * rows }, (): number[] => [])
  for (let age = 0; age < 1.5; age += 2 * FRAME) {
    tube.show(tube.block, FRAME, { signal: { ...STEADY_SIGNAL, degauss: coilField(age, false), degaussAge: age } })
    const { data, width } = tube.lab.pixels(glass)
    levels.forEach((level, tile) => {
      const [left, top] = [(tile % columns) * TILE * 2, Math.floor(tile / columns) * TILE * 2]
      let sum = 0
      for (let y = 3; y < TILE * 2; y += 5) {
        for (let x = 3; x < TILE * 2; x += 8) {
          const at = ((top + y) * width + left + x) * 4
          const channel = (offset: number): number => srgbToLinear((data[at + offset] ?? 0) / 255)
          sum += luminance([channel(0), channel(1), channel(2)])
        }
      }
      level.push(sum / (13 * 8))
    })
  }
  const flashing = levels.map((level) => flashesPerSecond(level, 30) > 3)
  let worst = 0
  for (let row = 0; row + FIELD.rows <= rows; row += 1) {
    for (let column = 0; column + FIELD.columns <= columns; column += 1) {
      const field = flashing.filter((_, tile) => {
        const [x, y] = [(tile % columns) - column, Math.floor(tile / columns) - row]
        return x >= 0 && x < FIELD.columns && y >= 0 && y < FIELD.rows
      })
      worst = Math.max(worst, field.filter(Boolean).length / field.length)
    }
  }
  const share = (part: number): string => `${(part * 100).toFixed(0)} %`
  check(worst < 0.25, `NFR-08 ${phosphor}: degaussing a white screen of ${size.width} x ${size.height}, ${share(worst)} of a field of view flashes, ${share(flashing.filter(Boolean).length / flashing.length)} of the glass`)
  tube.lab.dispose()
}

/** COLOR-02: on one phosphor the coil tears light and shade apart, never colours. */
async function checkHue(phosphor: PhosphorId): Promise<void> {
  const tube = await bench({ phosphor, glass: 0, burnIn: 0 })
  const { chars, cols } = tube.block
  chars.forEach((_, cell) => { chars[cell] = Math.floor(cell / cols) % 2 === 0 && cell % 5 !== 0 ? '█' : '' })
  tube.block.revision += 1
  tube.show(tube.block, 1)
  const textHue = toOklch(PHOSPHORS[phosphor].text).hue
  let worst = 0
  for (const age of [0.03, 0.12, 0.3]) {
    tube.show(tube.block, FRAME, { signal: { ...STEADY_SIGNAL, degauss: coilField(age, false), degaussAge: age } })
    const { data } = tube.lab.pixels(tube.lab.part(0, 0, 1, 1))
    for (let at = 0; at < data.length; at += 4 * 37) {
      const color: LinearRgb = [srgbToLinear((data[at] ?? 0) / 255), srgbToLinear((data[at + 1] ?? 0) / 255), srgbToLinear((data[at + 2] ?? 0) / 255)]
      const { chroma, hue } = toOklch(color)
      // The bare raster has a hue of its own; what is darker than dim text is mostly that.
      if (luminance(color) < 0.2 || chroma < 0.02) continue
      worst = Math.max(worst, Math.abs(((hue - textHue + 540) % 360) - 180))
    }
  }
  check(worst <= 20, `COLOR-02 ${phosphor}: degaussing turns the hue of lit px by ${worst.toFixed(0)} degrees at most`)
  tube.lab.dispose()
}

/** COLOR-06: what the glass shows of a fresh glyph and of its trail. */
async function checkP7(): Promise<void> {
  const tube = await bench({ phosphor: 'p7', glass: 0, burnIn: 0, glow: 0 })
  const blue = ([r, g, b]: LinearRgb): number => b / (r + g + b)
  tube.show(tube.page, DARK)
  const bare = tube.light(tube.inside)
  const lit = (): LinearRgb => {
    const [r, g, b] = tube.light(tube.inside)
    return [r - bare[0], g - bare[1], Math.max(0, b - bare[2])]
  }
  tube.strike()
  tube.show(tube.page, FRAME)
  const flash = lit()
  tube.show(tube.page, DARK)
  const steady = lit()
  check(blue(flash) > blue(steady) * 1.1 && luminance(flash) > luminance(steady),
    `COLOR-06: blue share ${blue(flash).toFixed(3)} fresh, ${blue(steady).toFixed(3)} steady; hue ${toOklch(flash).hue.toFixed(0)} against ${toOklch(steady).hue.toFixed(0)}`)
  tube.show(tube.empty, 0.15)
  const trail = lit()
  const { hue } = toOklch(trail)
  check(hue >= 100 && hue <= 150 && blue(trail) < blue(steady) * 0.3,
    `COLOR-06: 150 ms after erasing hue ${hue.toFixed(0)}, blue share ${blue(trail).toFixed(3)}, ${((luminance(trail) / luminance(steady)) * 100).toFixed(1)} % of text light`)
  tube.show(tube.empty, 1.35)
  const rest = luminance(lit()) / luminance(steady)
  check(rest < 0.05, `COLOR-06: 1.5 s after erasing ${(rest * 100).toFixed(2)} % of text light`)
  tube.lab.dispose()
}

/** Two tubes with the same history show the same picture to the last bit. */
async function checkStill(): Promise<void> {
  const picture = async (): Promise<Uint8ClampedArray> => {
    const tube = await bench({ burnIn: 1, glass: 1 })
    tube.show(tube.block, 1)
    tube.lab.age(5 * MINUTE)
    tube.show(tube.empty, 0.2)
    const { data } = tube.lab.pixels(tube.lab.part(0, 0, 1, 1))
    tube.lab.dispose()
    return data
  }
  const [first, second] = [await picture(), await picture()]
  check(first.every((value, index) => value === second[index]), 'still renderers with the same history draw the same picture')
}

/** Reads pixels back and fails when a requirement is not met; shows the list. */
const scene: LabScene = {
  async render() {
    for (const phosphor of PHOSPHOR_IDS) await checkGhost(phosphor)
    for (const size of [SMALLEST, DEFAULT, LARGEST]) await checkGlass(size)
    for (const phosphor of PHOSPHOR_IDS) await checkLetGo(phosphor)
    await checkResize()
    await checkLoad()
    for (const phosphor of ['color', 'amber', 'p7'] as const) for (const size of [DEFAULT, LARGEST]) await checkFlashes(phosphor, size)
    for (const phosphor of PHOSPHOR_IDS) if (PHOSPHORS[phosphor].monochrome) await checkHue(phosphor)
    await checkP7()
    await checkStill()
    const list = document.createElement('pre')
    list.textContent = results.join('\n')
    list.style.cssText = 'position:fixed;inset:0;margin:0;padding:16px;background:#111;color:#ddd;font:14px/1.5 ui-monospace,monospace'
    document.body.append(list)
    const failed = results.filter((line) => line.startsWith('FAILED'))
    if (failed.length > 0) console.error(failed.join('\n'))
  },
}

export default scene
