import type { IBufferCell, IDisposable } from '@xterm/headless'
import type { GridMetrics } from '../contracts/render'
import type { TerminalEngine } from '../terminal'
import { LightRecord } from './light-record'
import { readBlocks, type CellBlock } from './placeholder-cells'
import type { PictureFrame } from './picture-frame'
import { isNamed, type Anchor, type Exhibit, type PictureRequest, type Piece, type Place, type PlacementName } from './placed'
import { Reveal } from './reveal'
import type { Aspect, Gallery, Sight } from './sight'
import { StandIns } from './stand-ins'

export interface PlaceholdersOptions {
  readonly engine: TerminalEngine
  readonly now: () => number
  readonly changed: () => void
  /** One has taken the place of another one of its name. */
  readonly replaced: (before: Anchor, now: Anchor) => void
}

/** Pictures kept per channel, the oldest go first. */
const MAX_VIRTUAL = 256

/** A picture that the text shows, wherever it says so. */
export class Virtual implements Exhibit, Anchor {
  readonly request: PictureRequest
  readonly placedAt: number
  readonly reveal: Reveal
  readonly record: LightRecord
  readonly isAlternate = null
  readonly parent = null
  /** The first of its rows and of its columns on the screen. */
  place: Place | null = null
  isGone = false

  constructor(request: PictureRequest, placedAt: number, { reveal, record }: Pick<Exhibit, 'reveal' | 'record'>) {
    this.request = request
    this.placedAt = placedAt
    this.reveal = reveal
    this.record = record
    request.image.retain()
  }

  dispose(): void {
    this.request.image.release()
  }
}

/** What a block of cells shows of a picture that lies like this in its cells. */
function pieceOf({ row, col, cols, rows, screenRow, screenCol }: CellBlock, frame: PictureFrame): Piece | null {
  const left = Math.max(frame.left, col)
  const top = Math.max(frame.top, row)
  const width = Math.min(frame.left + frame.width, col + cols, frame.cols) - left
  const height = Math.min(frame.top + frame.height, row + rows, frame.rows) - top
  if (width <= 0 || height <= 0) return null
  return {
    share: { x: (left - frame.left) / frame.width, y: (top - frame.top) / frame.height, width: width / frame.width, height: height / frame.height },
    left: screenCol + left - col, top: screenRow + top - row, width, height,
  }
}

const aspectOf = ({ request: { image, source, frame } }: Virtual, blocks: readonly CellBlock[]): Aspect =>
  ({ image, source, pieces: image.bitmap === null ? [] : blocks.flatMap((block) => pieceOf(block, frame) ?? []) })

/** Pictures that are shown by characters in the text (IMG-10): programs like tmux move them around without knowing. */
export class Placeholders implements Gallery {
  private readonly options: PlaceholdersOptions
  private readonly handlers: IDisposable[]
  private readonly workCell: IBufferCell
  private all: Virtual[] = []
  private readonly standIns = new StandIns<Virtual>()
  /** What the text asks for; null when it may have changed since. */
  private blocks: readonly CellBlock[] | null = null
  private readFor = ''

  constructor(options: PlaceholdersOptions) {
    this.options = options
    const { engine } = options
    this.workCell = engine.buffer.active.getNullCell()
    this.handlers = [
      engine.onWriteParsed(() => { this.blocks = null }),
      engine.parser.registerEscHandler({ final: 'c' }, () => {
        this.remove(() => true)
        return false
      }),
    ]
  }

  /** The frame of the request is that of the picture within the cells of the placement. A name stands for one picture only. */
  add(request: PictureRequest): void {
    const { name } = request
    if (name === null) return
    const placedAt = this.options.now()
    const replaced = this.remove((one) => isNamed(one, name))
    const before = this.standIns.recent(placedAt).findLast((one) => isNamed(one, name))
    const virtual = new Virtual(request, placedAt, before ?? { reveal: new Reveal(), record: new LightRecord() })
    this.all.push(virtual)
    for (const one of replaced) this.options.replaced(one, virtual)
    if (before !== undefined) this.standIns.takeOver(virtual, before)
    const surplus = this.all.slice(0, Math.max(0, this.all.length - MAX_VIRTUAL))
    this.remove((one) => surplus.some((other) => other === one))
    this.options.changed()
  }

  /** Returns what was removed. */
  remove(isMeant: (one: Pick<Anchor, 'request'>) => boolean): readonly Anchor[] {
    const removed = this.all.filter(isMeant)
    if (removed.length === 0) return removed
    this.all = this.all.filter((one) => !removed.includes(one))
    for (const one of removed) {
      one.isGone = true
      this.standIns.depart(one)
    }
    this.options.changed()
    return removed
  }

  uses(image: number): boolean {
    return this.all.some(({ request: { name } }) => name?.image === image)
  }

  /** The newest one of that name; `placement` 0 stands for any. */
  find({ image, placement }: PlacementName): Virtual | undefined {
    return this.all.findLast((one) => isNamed(one, { image, placement }) || (placement === 0 && one.request.name?.image === image))
  }

  sights(t: number, metrics: GridMetrics): readonly Sight[] {
    this.standIns.recent(t)
    this.remove(({ request }) => request.image.lost)
    if (this.all.length === 0) {
      this.blocks = null
      return []
    }
    const { viewportY } = this.options.engine.buffer.active
    const shown = new Map<Virtual, CellBlock[]>()
    for (const block of this.read(metrics)) {
      const one = this.find(block)
      if (one !== undefined) shown.set(one, [...(shown.get(one) ?? []), block])
    }
    return this.all.flatMap((one) => {
      const blocks = shown.get(one)
      one.place = blocks === undefined ? null : {
        line: viewportY + Math.min(...blocks.map(({ screenRow }) => screenRow)), col: Math.min(...blocks.map(({ screenCol }) => screenCol)),
      }
      return blocks === undefined ? [] : [this.sight(one, blocks)]
    })
  }

  dispose(): void {
    for (const handler of this.handlers) handler.dispose()
    for (const one of this.all) one.dispose()
    this.standIns.dispose()
    this.all = []
  }

  private read({ cols, rows }: GridMetrics): readonly CellBlock[] {
    const { active } = this.options.engine.buffer
    const readFor = [active.type, active.viewportY, active.baseY, cols, rows].join()
    if (this.blocks === null || this.readFor !== readFor) this.blocks = readBlocks(active, { cols, rows }, this.workCell)
    this.readFor = readFor
    return this.blocks
  }

  private sight(one: Virtual, blocks: readonly CellBlock[]): Sight {
    const { frame } = one.request
    const [first, end] = [Math.min(...blocks.map(({ row }) => row)), Math.max(...blocks.map(({ row, rows }) => row + rows))]
    const standIn = this.standIns.of(one)
    return {
      exhibit: one, col: 0, row: 0,
      rowsInView: end - first,
      hidden: (first - frame.top) / frame.height,
      own: aspectOf(one, blocks),
      standIn: standIn === undefined ? null : aspectOf(standIn, blocks),
      takeOver: () => { this.standIns.dismiss(one) },
    }
  }
}
