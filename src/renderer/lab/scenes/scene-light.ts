import type { SceneElement, TextElement } from '@shared/api'
import { DEFAULT_SETTINGS, PHOSPHOR_IDS, type PhosphorId } from '@shared/settings'
import { CellFlag, createCellGrid, type CellGrid } from '../../contracts/cell-grid'
import { createTubeLab } from '../../gpu/crt/lab/tube-lab'
import { srgbToLinear } from '../../gpu/phosphor'
import { luminance } from '../../gpu/text/color-space'
import { createStage } from '../../scene'
import { TEXT_GLOW, glowOfStroke } from '../../scene/glow'
import { glowing, splitText, TerminalLight, TONE_FLAGS } from '../../scene/letters'
import type { LabScene } from '../lab-scene'

/** So far a light may be from what the guard takes it for: not much more than half of what counts as a flash. */
const TOLERANCE = 0.06
/** Long enough for the afterglow to settle. */
const FRAMES = 40

interface Sample {
  readonly name: string
  readonly elements: readonly SceneElement[]
  /** What the terminal shows; blank if left out. */
  readonly under?: CellGrid
  /** What the guard against flashes takes it for (NFR-08). */
  readonly glow: number
}

function samplesFor(cols: number, rows: number, phosphor: PhosphorId): readonly Sample[] {
  const surface = (fill: number, times = 1): Sample => ({
    name: `${times > 1 ? `${times} surfaces` : 'surface'} ${fill}`, glow: glowOfStroke(fill),
    elements: Array.from({ length: times }, (_, index) => ({ type: 'rect', id: `r${index}`, blink: 0, light: 0, width: 1.5, spin: 0, fill, at: [0, 0], size: [cols, rows] })),
  })
  const page = (name: string, char: string, tone: TextElement['tone']): Sample => ({
    name, glow: glowing({ col: 0, row: 0, cells: splitText(char), flags: TONE_FLAGS[tone] }).glows[0]?.glow ?? 0,
    elements: Array.from({ length: rows }, (_, row) => ({ type: 'text', id: `${row}`, blink: 0, at: [0, row], text: char.repeat(cols), align: 'left', tone })),
  })
  const terminal = new TerminalLight()
  terminal.begin(phosphor)
  const printed = (name: string, char: string, flags: number, fg = 0, bg = 0): Sample => {
    const under = createCellGrid(cols, rows)
    under.chars.fill(char)
    under.flags.fill(flags)
    under.fg.fill(fg)
    under.bg.fill(bg)
    const light = { ink: 0, paper: 0, cover: 0 }
    terminal.read(under, 0, light)
    return { name: `terminal, ${name}`, glow: light.cover * light.ink + (1 - light.cover) * light.paper, elements: [], under }
  }
  return [
    page('plate', ' ', 'inverse'), page('plate with x', 'x', 'inverse'), page('blocks', '█', 'normal'), page('half blocks', '▄', 'normal'), page('shades', '▒', 'normal'),
    page('x', 'x', 'normal'), page('bright x', 'x', 'bright'), page('dim x', 'x', 'dim'),
    ...[0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 1, 1.5, 2].map((fill) => surface(fill)), surface(0.35, 3),
    printed('x', 'x', CellFlag.DefaultFg | CellFlag.DefaultBg), printed('inverse x', 'x', CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Inverse),
    ...[0xffffff, 0xc0c0c0, 0x808080, 0x404040, 0xff0000, 0x00ff00, 0x0000ff, 0xffff00].map((color) => printed(`field ${color.toString(16).padStart(6, '0')}`, '', CellFlag.DefaultFg, 0, color)),
    printed('half blocks', '▀', 0, 0xc04040, 0x2060a0),
  ]
}

async function measure(phosphor: PhosphorId): Promise<readonly string[]> {
  const lab = await createTubeLab({ ...DEFAULT_SETTINGS, phosphor, interference: 0 }, { still: true })
  const { cols, rows } = lab.metrics
  const stage = createStage()
  const blank = createCellGrid(cols, rows)
  let time = 0
  const lightWith = (elements: readonly SceneElement[], under = blank): number => {
    time += 1
    stage.show('s', { id: 's', place: 'terminal', area: null, view: null, opaque: false, elements }, time)
    stage.reset(time)
    for (let frame = 0; frame < FRAMES; frame += 1, time += 0.1) {
      const { grid, vectors } = stage.frame(time, under, { metrics: lab.metrics, scale: 1, still: true, tube: { phosphor, effects: 'full' } })
      lab.draw(time, grid, { vectors })
      stage.painted()
    }
    const { data } = lab.pixels(lab.part(0.4, 0.4, 0.2, 0.2))
    let sum = 0
    for (let at = 0; at < data.length; at += 4) {
      sum += luminance([srgbToLinear((data[at] ?? 0) / 255), srgbToLinear((data[at + 1] ?? 0) / 255), srgbToLinear((data[at + 2] ?? 0) / 255)])
    }
    return sum / (data.length / 4)
  }
  const samples = samplesFor(cols, rows, phosphor)
  const dark = lightWith([])
  const text = lightWith(samples[0]?.elements ?? []) - dark
  const lines = samples.map(({ name, elements, under, glow }) => {
    const seen = (TEXT_GLOW * (lightWith(elements, under) - dark)) / text
    // What is hot has less light on some tubes. Then too much is held back, never too little.
    const isRight = seen - glow < TOLERANCE && (glow - seen < TOLERANCE || glow > TEXT_GLOW + TOLERANCE)
    return `${isRight ? 'ok    ' : 'FAILED'} NFR-08 ${phosphor}: ${name} ${seen.toFixed(3)}, taken for ${glow.toFixed(3)}`
  })
  lab.dispose()
  return lines
}

/** Compares the light that the guard against flashes counts with, see scene/glow.ts, with the picture on all tubes. */
const scene: LabScene = {
  async render() {
    const results: string[] = []
    for (const phosphor of PHOSPHOR_IDS) results.push(...await measure(phosphor))
    const list = document.createElement('pre')
    list.textContent = results.join('\n')
    list.style.cssText = 'position:fixed;inset:0;margin:0;padding:16px;background:#111;color:#ddd;font:12px/1.4 ui-monospace,monospace;columns:2'
    document.body.append(list)
    const failed = results.filter((line) => line.startsWith('FAILED'))
    if (failed.length > 0) console.error(failed.join('\n'))
  },
}

export default scene
