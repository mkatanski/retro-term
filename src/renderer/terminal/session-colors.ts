import { DEFAULT_SETTINGS, type PhosphorId } from '@shared/settings'
import type { IParser } from '@xterm/headless'
import { PHOSPHORS } from '../gpu/phosphor'
import { answerColorQuery, colorSpec, hexOf } from './color-query'
import { parseColorSpec } from './color-spec'
import { DEFAULT_PALETTE, paletteColor, type Palette } from './palette'
import { textLight } from './palette-light'
import { RecolorGate, type PaletteChange, type Recoloring } from './recolor-gate'

/** Colours that one sequence may set or ask for: all of them, and then some (NFR-09). */
const MOST_PAIRS = 512
/** Answers that are remembered. */
const MOST_ANSWERS = 1024
const NUMBER = /^\d{1,3}$/

export interface SessionColorsOptions {
  readonly reply: (answer: string) => void
  /** How the question has ended that is answered now. */
  readonly terminator: () => string
  readonly recoloring: Recoloring
}

const isSame = (one: Palette, other: Palette): boolean => one.every((color, index) => color === other[index])

const numberOf = (text: string | undefined): number | null => {
  const number = text !== undefined && NUMBER.test(text) ? Number(text) : DEFAULT_PALETTE.length
  return number < DEFAULT_PALETTE.length ? number : null
}

/**
 * The colours of one terminal. Its programs may give the 256 other values, which last until they or a reset take them
 * back (COLOR-07); the text colour and the raster are those of the phosphor. The tube shows them as soon as it may (COLOR-08).
 */
export class SessionColors {
  private readonly reply: SessionColorsOptions['reply']
  private readonly terminator: SessionColorsOptions['terminator']
  private readonly gate: RecolorGate
  private readonly wanted = Uint32Array.from(DEFAULT_PALETTE)
  private shown = DEFAULT_PALETTE
  /** `wanted` may differ from `shown`. */
  private hasChanged = false
  private phosphor: PhosphorId = DEFAULT_SETTINGS.phosphor
  /** Which colour was meant by an answer. Whoever puts back what he was told gets that one, and not the light of its light. */
  private readonly meant = new Map<number, number>()

  constructor(parser: IParser, { reply, terminator, recoloring }: SessionColorsOptions) {
    this.reply = reply
    this.terminator = terminator
    this.gate = new RecolorGate(recoloring)
    for (const number of [10, 11]) {
      parser.registerOscHandler(number, (data) => {
        reply(answerColorQuery(number, data, this.phosphor, terminator()))
        return true
      })
    }
    parser.registerOscHandler(4, (data) => {
      this.setOrAnswer(data)
      return true
    })
    parser.registerOscHandler(104, (data) => {
      this.reset(data)
      return true
    })
    parser.registerEscHandler({ final: 'c' }, () => {
      this.reset('')
      return false
    })
  }

  /** What the tube shows now. */
  get palette(): Palette {
    return this.shown
  }

  /** The programs want other colours than the tube shows: keep calling look(). */
  get isWaiting(): boolean {
    return this.hasChanged
  }

  setPhosphor(phosphor: PhosphorId): void {
    if (phosphor === this.phosphor) return
    this.phosphor = phosphor
    this.gate.forget()
  }

  /** The tube comes from something else, and that is the change: the colours are there at once. True when `palette` has changed. */
  comeUp(): boolean {
    this.gate.forget()
    return this.show()
  }

  /** Before each picture: brings `palette` up to date if that may be seen now. True when it has changed. */
  look(time: number, cellsIn: PaletteChange['cellsIn']): boolean {
    if (!this.hasChanged) return false
    const { shown: from, wanted: to } = this
    if (!isSame(from, to) && !this.gate.allows(time, { from, to, phosphor: PHOSPHORS[this.phosphor], cellsIn })) return false
    return this.show()
  }

  private show(): boolean {
    this.hasChanged = false
    if (isSame(this.shown, this.wanted)) return false
    // Without colours of its own a channel is drawn the fast way.
    this.shown = isSame(this.wanted, DEFAULT_PALETTE) ? DEFAULT_PALETTE : Uint32Array.from(this.wanted)
    return true
  }

  /** OSC 4: pairs of a number and a colour, or `?`. What cannot be read is left out. */
  private setOrAnswer(data: string): void {
    const terminator = this.terminator()
    const fields = data.split(';', 2 * MOST_PAIRS)
    const answers: string[] = []
    for (let at = 0; at + 1 < fields.length; at += 2) {
      const index = numberOf(fields[at])
      const spec = fields[at + 1] ?? ''
      if (index === null) continue
      if (spec === '?') answers.push(`\x1b]4;${index};${this.answer(index)}${terminator}`)
      else this.set(index, parseColorSpec(spec))
    }
    this.reply(answers.join(''))
  }

  private answer(index: number): string {
    const light = hexOf(textLight(index, this.wanted, PHOSPHORS[this.phosphor]))
    if (this.meant.size >= MOST_ANSWERS) this.meant.clear()
    this.meant.set(this.answerKey(index, light), paletteColor(index, this.wanted))
    return colorSpec(light)
  }

  private readonly answerKey = (index: number, light: number): number => light * DEFAULT_PALETTE.length + index

  private set(index: number, color: number | null): void {
    if (color === null) return
    this.wanted[index] = this.meant.get(this.answerKey(index, color)) ?? color
    this.hasChanged = true
  }

  /** OSC 104: the colours with these numbers, or all. */
  private reset(data: string): void {
    if (data === '') this.wanted.set(DEFAULT_PALETTE)
    for (const field of data.split(';', MOST_PAIRS)) {
      const index = numberOf(field)
      if (index !== null) this.wanted[index] = paletteColor(index)
    }
    this.hasChanged = true
  }
}
