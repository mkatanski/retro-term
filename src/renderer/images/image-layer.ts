import type { IDisposable } from '@xterm/headless'
import type { ScreenImage } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import type { TerminalEngine } from '../terminal'
import { FilePictures, type PictureDesk } from './file-pictures'
import { FilmEditor } from './film-editor'
import type { Compose } from './frame-composer'
import type { MayChange } from './frame-guard'
import type { MeasureLight } from './frame-light'
import type { ImageStore } from './image-store'
import { KittyPictures } from './kitty-pictures'
import type { PictureFiles } from './picture-files'
import type { ScreenSize } from './picture-frame'
import { PictureScreen, type PictureLook } from './picture-screen'
import { Placeholders } from './placeholders'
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
  /** Makes the frames of films. */
  readonly compose: Compose
  /** Lets the rest of the app have its turn. */
  readonly rest: () => Promise<void>
  /** Films must not flash either: how light their pictures are, and whether one more flash is allowed (NFR-08). */
  readonly measure: MeasureLight
  readonly mayChange: MayChange
  /** Reads the files that programs name instead of sending a picture. */
  readonly files: PictureFiles
  /** Fills an array with random bytes no program can foresee; crypto.getRandomValues unless given. */
  readonly random?: RandomBytes
}

/** The pictures of one terminal. */
export interface ImageLayer {
  /**
   * Has to be given all output, in order. Takes picture data out and passes on what the terminal must parse instead: once
   * for each piece and in the same order, but not always at once.
   */
  receive(data: string, write: (text: string) => void): void
  /** What to draw at `t`: the same array while nothing changed. */
  visible(t: number, metrics: GridMetrics, look: PictureLook): readonly ScreenImage[]
  /** True while the beam draws a picture that the last visible() returned. */
  isAnimating(t: number): boolean
  /** When the pictures that the last visible() returned change on their own; Infinity for never. */
  nextChange(): number
  dispose(): void
}

class TerminalPictures implements ImageLayer {
  private readonly scanner: StreamScanner
  private readonly marks: StreamMarks
  private readonly room: RoomMaker
  private readonly placements: Placements
  private readonly placeholders: Placeholders
  private readonly screen: PictureScreen
  private readonly editor: FilmEditor
  private readonly files: FilePictures
  private readonly kitty: KittyPictures
  private readonly sixel: SixelPictures
  private readonly reports: IDisposable[]

  constructor({ store, engine, cell, now, reply, onChange: changed, compose, rest, measure, mayChange, files, random }: ImageLayerOptions) {
    const { parser } = engine
    const screen = (): ScreenSize => {
      const { width, height, dpr } = cell()
      return { cols: engine.cols, rows: engine.rows, cell: { width: width * dpr, height: height * dpr } }
    }
    this.marks = new StreamMarks(parser, random)
    this.room = new RoomMaker(engine, this.marks)
    this.placements = new Placements({ engine, room: this.room, now, changed, orphaned: (placed) => { this.kitty.orphaned(placed) } })
    this.placeholders = new Placeholders({ engine, now, changed, replaced: (before, next) => { this.placements.passOn(before, next) } })
    this.screen = new PictureScreen({ parser, now, galleries: [this.placeholders, this.placements], measure, mayChange })
    this.editor = new FilmEditor({ store, compose, changed, rest })
    const desk: PictureDesk = { store, screen, place: (request) => this.placements.place(request), changed }
    this.files = new FilePictures(desk)
    this.sixel = new SixelPictures(desk)
    this.kitty = new KittyPictures({
      ...desk,
      placements: this.placements,
      placeholders: this.placeholders,
      editor: this.editor,
      files,
      mark: (deed) => this.marks.mark(deed),
      isOnScreen: (placed) => this.placements.isOnActiveScreen(placed),
      cursor: () => ({ col: Math.min(engine.buffer.active.cursorX, engine.cols - 1), row: engine.buffer.active.cursorY }),
      firstLine: () => engine.buffer.active.baseY,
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
    this.reports = answerPictureQueries({ parser, screen, dpr: () => cell().dpr, reply })
  }

  receive(data: string, write: (text: string) => void): void {
    this.scanner.scan(data, write)
  }

  visible(t: number, metrics: GridMetrics, look: PictureLook): readonly ScreenImage[] {
    return this.screen.visible(t, metrics, look)
  }

  isAnimating(t: number): boolean {
    return this.screen.isAnimating(t)
  }

  nextChange(): number {
    return this.screen.nextChange()
  }

  dispose(): void {
    for (const report of this.reports) report.dispose()
    for (const part of [this.scanner, this.editor, this.kitty, this.screen, this.placements, this.placeholders, this.room, this.marks]) part.dispose()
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
