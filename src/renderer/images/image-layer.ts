import type { IDisposable } from '@xterm/headless'
import type { ScreenImage } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import type { TerminalEngine } from '../terminal'
import { FilePictures, type PictureDesk } from './file-pictures'
import type { ImageStore } from './image-store'
import { KittyPictures } from './kitty-pictures'
import type { ScreenSize } from './picture-frame'
import { Placements } from './placements'
import { RoomMaker } from './room'
import { SixelPictures } from './sixel-pictures'
import { StreamMarks, type RandomBytes } from './stream-marks'
import { StreamScanner, type PayloadReader, type SequenceKind } from './stream-scanner'
import { answerPictureQueries, sizeReport } from './terminal-reports'

export interface ImageLayerOptions {
  readonly store: ImageStore
  readonly engine: TerminalEngine
  /** CSS px. */
  readonly cell: () => { readonly width: number; readonly height: number; readonly dpr: number }
  /** Seconds, on the clock of RenderInput.time. */
  readonly now: () => number
  /** Sends an answer to the program. */
  readonly reply: (data: string) => void
  /** Something is to be drawn anew that no output of the program announces, such as a picture that was decoded. */
  readonly onChange: () => void
  /** Fills an array with random bytes no program can foresee; crypto.getRandomValues unless given. */
  readonly random?: RandomBytes
}

/** The pictures of one terminal. */
export interface ImageLayer {
  /** Has to be given all output, in order. Takes picture data out and returns what the terminal must parse instead. */
  receive(data: string): string
  /** What to draw at `t`: the same array while nothing changed. `instantly` shows pictures without the slow scan. */
  visible(t: number, metrics: GridMetrics, instantly: boolean): readonly ScreenImage[]
  /** True while the beam draws a picture that the last visible() returned. */
  isAnimating(t: number): boolean
  dispose(): void
}

class TerminalPictures implements ImageLayer {
  private readonly scanner: StreamScanner
  private readonly marks: StreamMarks
  private readonly room: RoomMaker
  private readonly placements: Placements
  private readonly files: FilePictures
  private readonly kitty: KittyPictures
  private readonly sixel: SixelPictures
  private readonly reports: IDisposable[]

  constructor({ store, engine, cell, now, reply, onChange, random }: ImageLayerOptions) {
    const screen = (): ScreenSize => {
      const { width, height, dpr } = cell()
      return { cols: engine.cols, rows: engine.rows, cell: { width: width * dpr, height: height * dpr } }
    }
    this.marks = new StreamMarks(engine.parser, random)
    this.room = new RoomMaker(engine, this.marks)
    this.placements = new Placements({ engine, store, room: this.room, now, changed: onChange })
    const desk: PictureDesk = { store, screen, place: (request) => this.placements.place(request), changed: onChange }
    this.files = new FilePictures(desk)
    this.sixel = new SixelPictures(desk)
    this.kitty = new KittyPictures({
      ...desk,
      placements: this.placements,
      mark: (deed) => this.marks.mark(deed),
      cursor: () => ({ col: Math.min(engine.buffer.active.cursorX, engine.cols - 1), row: engine.buffer.active.cursorY }),
      rowOf: (placement) => placement.line - engine.buffer.active.baseY,
      reply,
    })
    this.scanner = new StreamScanner({
      open: (kind, header) => this.open(kind, header),
      setMode: (mode, on) => { this.sixel.setMode(mode, on) },
      reset: () => {
        this.files.reset()
        this.sixel.reset()
        this.kitty.reset()
      },
      answerSize: (what) => this.marks.mark(() => { reply(sizeReport(what, screen())) }),
    })
    this.reports = answerPictureQueries({ parser: engine.parser, screen, dpr: () => cell().dpr, reply })
  }

  receive(data: string): string {
    return this.scanner.scan(data)
  }

  visible(t: number, metrics: GridMetrics, instantly: boolean): readonly ScreenImage[] {
    return this.placements.visible(t, metrics, instantly)
  }

  isAnimating(t: number): boolean {
    return this.placements.isAnimating(t)
  }

  dispose(): void {
    for (const report of this.reports) report.dispose()
    this.kitty.reset()
    this.placements.dispose()
    this.room.dispose()
    this.marks.dispose()
  }

  private open(kind: SequenceKind, header: string): PayloadReader {
    switch (kind) {
      case 'file': return this.files.whole(header)
      case 'multipart': return this.files.begin(header)
      case 'part': return this.files.part()
      case 'end': return this.files.finish()
      case 'kitty': return this.kitty.open(header)
      case 'sixel': return this.sixel.open()
    }
  }
}

export const createImageLayer = (options: ImageLayerOptions): ImageLayer => new TerminalPictures(options)
