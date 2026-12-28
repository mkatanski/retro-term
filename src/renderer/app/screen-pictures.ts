import type { Settings } from '@shared/settings'
import type { CellArea, Programs } from '../api'
import type { Channel } from '../channels'
import { createCellGrid, type CellGrid, type CursorState } from '../contracts/cell-grid'
import type { Plate, ScreenArea, ScreenImage } from '../contracts/pictures'
import type { ControlId, GridMetrics, RenderInput } from '../contracts/render'
import type { ScreenKind } from '../contracts/test-api'
import { createStrokeMix } from '../gpu/pictures'
import type { SettingsPanel } from '../panel'
import { createProgressLine } from '../progress'
import type { StageView } from '../scene'
import type { TerminalSession } from '../terminal'
import type { Links } from './links'
import type { RadarScreen } from './radar-screen'
import type { View } from './view'

/** What one screen puts on the tube at one moment. */
export interface ScreenPicture extends Pick<RenderInput, 'grid' | 'cursor' | 'vectors' | 'images' | 'plates'> {
  readonly fontSize: number
  readonly metrics: GridMetrics
  /** The control of the chassis that does what is chosen on the screen. */
  readonly highlighted: ControlId | null
  readonly animating: boolean
  /** When it will look different without anything happening; Infinity for never. */
  readonly next: number
  /** There is more to show that no event will announce. */
  readonly pending: boolean
  /** See FrameDemand.calm. */
  readonly calm: boolean
}

export interface ScreenPicturesOptions {
  /** Null once the boot sequence is over, or when there is none. */
  readonly bootSession: () => TerminalSession | null
  readonly channel: () => Pick<Channel, 'session' | 'images' | 'progress'>
  readonly panel: Pick<SettingsPanel, 'frame' | 'fontSize' | 'metrics' | 'isAnimating' | 'nextChange'>
  readonly radar: Pick<RadarScreen, 'frame' | 'nextChange'>
  /** Scenes that programs show (4.28). */
  readonly programs: Pick<Programs, 'stage' | 'covered' | 'regionOf'>
  readonly links: Pick<Links, 'draw'>
  /** The line of the search is open. What it looks for is the text, so nothing stands in front of that. */
  readonly isSearching: () => boolean
  readonly view: () => View
  readonly settings: () => Settings
  readonly reducedMotion: () => boolean
  /** When the user last did something. */
  readonly presentAt: () => number
}

const HIDDEN_CURSOR: RenderInput['cursor'] = { col: 0, row: 0, visible: false, style: 'block', blink: false, focused: true, movedAt: 0 }
const NEVER = Number.POSITIVE_INFINITY
/** What the settings or a scene do on their own this long after something else has happened needs no smooth motion. */
const ATTENTION_SECONDS = 1

/** What is left of the light of a picture that must not light up yet (NFR-08): about as much as of faint text, and less than a tenth. */
const VEIL_LIGHT = 0.06

const isIn = ({ left, top, right, bottom }: CellArea, { col, row }: CursorState): boolean => col >= left && col < right && row >= top && row < bottom

const onScreen = ({ left, top, right, bottom }: CellArea, { originX, originY, cellWidth, cellHeight }: GridMetrics): ScreenArea =>
  ({ x: originX + left * cellWidth, y: originY + top * cellHeight, width: (right - left) * cellWidth, height: (bottom - top) * cellHeight })

/** What the tube shows, for each of its screens. */
export function createScreenPictures(options: ScreenPicturesOptions): (shown: ScreenKind, t: number) => ScreenPicture {
  const { bootSession, channel, panel, radar, programs, links, isSearching, view, settings, reducedMotion, presentAt } = options
  const isStill = (): boolean => settings().effects === 'off' || reducedMotion()

  const ofSession = (session: TerminalSession): ScreenPicture => {
    session.sync()
    const { metrics, fontSize } = view()
    return {
      grid: session.grid, cursor: session.cursor, vectors: null, images: [], plates: [], fontSize, metrics, highlighted: null,
      animating: false, next: session.waitsUntil, pending: session.pending, calm: false,
    }
  }

  const stageView = (): StageView => {
    const { layout, metrics } = view()
    return { metrics, scale: layout.scale, still: isStill(), tube: settings() }
  }

  /** The terminal as last seen under a scene, and since when. */
  let under: { readonly grid: CellGrid; readonly revision: number; readonly cursor: CursorState; readonly since: number } | null = null
  /** Whether nobody types and nothing is printed: then only a scene or a film moves, and keeps to the idle rate (SCENE-05). */
  const isResting = ({ grid, cursor }: ScreenPicture, t: number): boolean => {
    if (under?.grid !== grid || under.revision !== grid.revision || under.cursor !== cursor) under = { grid, revision: grid.revision, cursor, since: t }
    return t - Math.max(under.since, presentAt()) > ATTENTION_SECONDS
  }

  let hidden: { readonly from: CursorState; readonly cursor: CursorState } | null = null
  const hide = (cursor: CursorState): CursorState => {
    if (hidden?.from !== cursor) hidden = { from: cursor, cursor: { ...cursor, visible: false } }
    return hidden.cursor
  }

  /** The scenes of the channel over its text (SCENE-02). The terminal knows nothing of them. */
  const withScenes = (picture: ScreenPicture, t: number, calm: boolean): ScreenPicture => {
    const stage = programs.stage('terminal')
    if (stage === null || isSearching()) return picture
    const { cursor, metrics } = picture
    const frame = stage.frame(t, picture.grid, { ...stageView(), regionOf: programs.regionOf })
    const { covered } = programs
    return {
      ...picture,
      ...frame,
      cursor: covered.some((area) => isIn(area, cursor)) ? hide(cursor) : cursor,
      plates: [...covered.map((area) => onScreen(area, metrics)), ...stage.veiled.map((area): Plate => ({ ...onScreen(area, metrics), light: VEIL_LIGHT }))],
      next: Math.min(picture.next, stage.nextChange(t)),
      calm,
    }
  }

  const progressLine = createProgressLine()
  const mix = createStrokeMix()
  /** The progress of the program above it all (TERM-13): where it is, there is never any text. */
  const withProgress = (picture: ScreenPicture, plain: ScreenPicture, t: number): ScreenPicture => {
    const { session, progress } = channel()
    const { layout, metrics: { originX } } = view()
    const line = progressLine.frame(t, session, progress.at(t), { width: layout.screen.width, scale: layout.scale, originX, still: isStill() })
    if (line === null) return picture
    const next = progressLine.nextChange(t)
    return {
      ...picture, vectors: mix(picture.vectors, line), next: Math.min(picture.next, next), calm: picture.calm || (Number.isFinite(next) && isResting(plain, t)),
    }
  }

  /** The pictures in the text, as last seen. */
  let seen: { readonly session: TerminalSession; readonly images: readonly ScreenImage[] } | null = null
  const imagesIn = ({ session, images }: Pick<Channel, 'session' | 'images'>, metrics: GridMetrics, t: number): readonly ScreenImage[] => {
    // They belong to the text, and that waits (REMOTE-42).
    if (seen?.session === session && Number.isFinite(session.waitsUntil)) return seen.images
    const { slowScan, phosphor } = settings()
    // Films are what a program shows and no effect of the tube: only who wants less motion sees them stand still.
    const shown = images.visible(t, metrics, { instantly: isStill() || !slowScan, still: reducedMotion(), isMonochrome: phosphor !== 'color' })
    seen = { session, images: shown }
    return shown
  }

  const terminal = (t: number): ScreenPicture => {
    const { session, images } = channel()
    const picture = ofSession(session)
    const shown = imagesIn({ session, images }, picture.metrics, t)
    const nextImage = images.nextChange()
    const plain = {
      ...picture,
      // What stands in front of the text stands in front of the line under a link, too.
      grid: links.draw(picture.grid, session, { images: shown, metrics: picture.metrics }),
      images: shown,
      animating: images.isAnimating(t),
      next: Math.min(picture.next, nextImage),
    }
    const isAtRest = isResting(plain, t)
    return withProgress(withScenes({ ...plain, calm: isAtRest && nextImage !== NEVER }, t, isAtRest), plain, t)
  }

  let blank = createCellGrid(0, 0)
  /** Scenes for the idle screen have the cells of the terminal, which is what their program knows of. */
  const idleScene = (t: number): ScreenPicture | null => {
    const stage = programs.stage('idle')
    if (stage === null) return null
    const { metrics, fontSize } = view()
    if (blank.cols !== metrics.cols || blank.rows !== metrics.rows) blank = createCellGrid(metrics.cols, metrics.rows)
    return {
      ...stage.frame(t, blank, stageView()),
      cursor: HIDDEN_CURSOR, images: [], plates: [], fontSize, metrics, highlighted: null,
      animating: false, next: stage.nextChange(t), pending: false, calm: true,
    }
  }

  const pictures: Readonly<Record<ScreenKind, (t: number) => ScreenPicture>> = {
    boot: (t) => {
      const session = bootSession()
      return session === null ? terminal(t) : { ...ofSession(session), animating: true }
    },
    terminal,
    settings: (t) => ({
      ...panel.frame(t),
      images: [],
      plates: [],
      fontSize: panel.fontSize,
      metrics: panel.metrics,
      animating: panel.isAnimating(t),
      next: panel.nextChange(t),
      pending: false,
      calm: t - presentAt() > ATTENTION_SECONDS,
    }),
    radar: (t) => {
      const scene = idleScene(t)
      if (scene !== null) return scene
      const { layout } = view()
      const { metrics, fontSize } = panel
      return {
        ...radar.frame(t, { layout, metrics, still: isStill(), tube: settings() }),
        cursor: HIDDEN_CURSOR, images: [], plates: [], fontSize, metrics, highlighted: null,
        animating: false, next: radar.nextChange(t), pending: false, calm: true,
      }
    },
  }
  return (shown, t) => {
    const picture = pictures[shown](t)
    // Nothing else has links, and the pointer has to hear of that.
    return shown === 'terminal' ? picture : { ...picture, grid: links.draw(picture.grid, null) }
  }
}
