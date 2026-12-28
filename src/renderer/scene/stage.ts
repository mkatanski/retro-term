import type { Scene, SceneUpdate } from '@shared/api'
import { createCellGrid, type CellGrid } from '../contracts/cell-grid'
import type { VectorScene } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import type { Tube } from '../gpu/crt'
import { Brush } from './brush'
import { CellCover } from './cell-cover'
import { FlashGuard, type MayFlash } from './flash-guard'
import { copyGrid, type CellArea } from './letters'
import { FRAMES_PER_SECOND } from './motion'
import { createShownScene, type Look, type Round, type ShownScene } from './shown-scene'
import type { Region } from './space'

export interface StageView {
  readonly metrics: GridMetrics
  readonly scale: number
  /** Reduced motion or no effects: nothing turns, glides or blinks. */
  readonly still: boolean
  readonly tube: Tube
  /** Where the scenes of an owner have to stay right now. Without it everybody has the whole screen. */
  readonly regionOf?: (owner: number) => Region
}

export interface StageFrame {
  readonly grid: CellGrid
  readonly vectors: VectorScene | null
}

/** The scenes of one place of one channel. `key` names a scene of one client, `owner` that client: each has its share of a frame. */
export interface Stage {
  /** Nothing is shown, and nothing that was shown has to be seen going. */
  readonly isEmpty: boolean
  /** What nothing of the terminal is seen through, as of the last frame: no pictures and no cursor either. */
  readonly covered: readonly CellArea[]
  /** Where pictures of the terminal have to be faint for a moment, though nothing stands in front of them any more. */
  readonly veiled: readonly CellArea[]
  /** The cells that the scenes of an owner could take in the last frame; null when there was none for them, or nobody could tell which. */
  shownIn(owner: number): CellArea | null
  /** A scene that is shown again keeps its place, and what moves in it goes on. New ones stand in front. */
  show(key: string, scene: Scene, t: number, owner?: number): void
  /** Null when it was done, else why not, in words for the programmer. */
  update(key: string, update: SceneUpdate, t: number): string | null
  remove(key: string): void
  /** Lays the scenes over a grid, which it does not change. Without scenes it returns that grid and null. */
  frame(t: number, under: CellGrid, view: StageView): StageFrame
  /** The last frame has got to the tube, see Radar.painted. */
  painted(): void
  nextChange(t: number): number
  /** The whole screen is another one: what a frame shows at this very time is no change for which there has to be a place. */
  reset(t: number): void
}

export interface StageOptions {
  /** Asked before much of the screen lights up: the place of a flash among all others (NFR-08), see FlashGate. */
  readonly mayFlash?: MayFlash
}

const BEAT = 1 / FRAMES_PER_SECOND
/** Displays do not keep to their beat exactly: a frame that comes this early is not sent away, or every third would be lost. */
const EARLY = 0.002
/** How many times over the texts may cover the screen (API-08). */
export const MOST_TEXT = 2

type Screen = Omit<Look, 'part'>

/** Where the scenes of one owner are. */
interface Place {
  readonly region: Region
  /** What it was made for. */
  readonly screen: Screen
  /** Null while nobody can tell. */
  readonly look: Look | null
}

const isSame = (a: Screen, { metrics, scale, still, tube }: Screen): boolean =>
  a.scale === scale && a.still === still && a.tube.phosphor === tube.phosphor && a.tube.effects === tube.effects
  && a.metrics.cols === metrics.cols && a.metrics.rows === metrics.rows && a.metrics.cellWidth === metrics.cellWidth
  && a.metrics.cellHeight === metrics.cellHeight && a.metrics.originX === metrics.originX && a.metrics.originY === metrics.originY

function isSameRegion(a: Region, b: Region): boolean {
  if (typeof a === 'string' || typeof b === 'string') return a === b
  return a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom
}

const isIn = ({ left, top, right, bottom }: CellArea, col: number, row: number): boolean => col >= left && col < right && row >= top && row < bottom

/** What one owner has had of the last frame. */
interface Share {
  readonly owner: number
  /** So many of its elements fit. Counted anew only after a call, so that nothing comes and goes with what moves or blinks. */
  fitting: number
  /** The part of a whole frame that it took; Infinity when it wanted more than it got. */
  taken: number
}

export function createStage({ mayFlash }: StageOptions = {}): Stage {
  const scenes = new Map<string, { readonly owner: number; readonly shown: ShownScene }>()
  const brush = new Brush()
  const guard = new FlashGuard(mayFlash)
  const cover = new CellCover()
  let screen: Screen | null = null
  /** Of everybody who shows something, or whose scenes have to be seen going. */
  const places = new Map<number, Place>()
  /** Somebody has called, or the screen is another one: the next frame is due at once. */
  let isStale = false
  /** Nothing is on the screen, and the guard has seen that. */
  let isDark = true
  let resetAt = Number.NEGATIVE_INFINITY
  /** When the picture will differ by itself. */
  let due = Number.POSITIVE_INFINITY
  let shares: readonly Share[] = []
  /** The terminal's grid with the texts on it, and what it was made from. */
  let own = createCellGrid(0, 0)
  let laid: { readonly under: CellGrid; readonly revision: number; readonly version: number } | null = null
  let textVersion = 0

  const lookAt = ({ metrics, scale, still, tube }: StageView): Screen => {
    const seen = { metrics, scale, still, tube }
    if (screen !== null && isSame(screen, seen)) return screen
    screen = { ...seen, metrics: { ...metrics }, tube: { ...tube } }
    isStale = true
    return screen
  }

  const ownersOfScenes = (): ReadonlySet<number> => new Set([...scenes.values()].map(({ owner }) => owner))

  /** Finds out where everybody's scenes belong now. */
  const locate = (seen: Screen, { regionOf = () => 'everywhere' }: StageView): void => {
    const owners = ownersOfScenes()
    for (const owner of new Set([...owners, ...places.keys()])) {
      const before = places.get(owner)
      const told = regionOf(owner)
      // Nobody knows any more that one who has left had a part. The rest of the screen was never theirs.
      const hasLeft = told === 'everywhere' && before !== undefined && before.region !== 'everywhere' && !owners.has(owner)
      const region = hasLeft ? 'nowhere' : told
      if (before?.screen === seen && isSameRegion(before.region, region)) continue
      places.set(owner, { region, screen: seen, look: region === 'nowhere' ? null : { ...seen, part: region === 'everywhere' ? null : region } })
      isStale = true
    }
  }

  /** Whether an owner may still hide something there. */
  const mayStay = (owner: number, col: number, row: number): boolean => {
    const region = places.get(owner)?.region ?? 'everywhere'
    return typeof region === 'string' ? region === 'everywhere' : isIn(region, col, row)
  }

  /**
   * Who draws first. Each gets an even share of what is left (API-08), so those who take little come first, and what
   * they leave goes to the others. A new one is taken for modest until it has drawn.
   */
  const queue = (): readonly Share[] => {
    const known = new Map(shares.map((share) => [share.owner, share]))
    const owners = [...ownersOfScenes()].filter((owner) => places.get(owner)?.look != null)
    return owners.map((owner) => known.get(owner) ?? { owner, fitting: Number.POSITIVE_INFINITY, taken: 0 }).sort((a, b) => (a.taken === b.taken ? 0 : a.taken - b.taken))
  }

  /** Returns whether something moves, and when something blinks next. */
  const drawScenes = (t: number, seen: Screen): Pick<Round, 'isMoving' | 'edge'> => {
    if (isStale) shares = queue()
    for (const { owner, shown } of scenes.values()) if (places.get(owner)?.look == null) shown.leave()
    const allLetters = MOST_TEXT * seen.metrics.cols * seen.metrics.rows
    let letters = allLetters
    let [isMoving, edge] = [false, Number.POSITIVE_INFINITY]
    for (const [index, share] of shares.entries()) {
      const look = places.get(share.owner)?.look
      if (look == null) continue
      const waiting = shares.length - index
      brush.allot(waiting)
      const [before, own] = [brush.mark(), Math.floor(letters / waiting)]
      const round: Round = { t, look, brush, most: isStale ? Number.POSITIVE_INFINITY : share.fitting, drawn: 0, letters: own, isFull: false, isMoving, edge }
      for (const { owner, shown } of scenes.values()) if (owner === share.owner) shown.draw(round)
      letters -= own - round.letters
      share.fitting = round.isFull ? round.drawn : Number.POSITIVE_INFINITY
      share.taken = round.isFull ? Number.POSITIVE_INFINITY : Math.max(brush.usedSince(before), (own - round.letters) / allLetters)
      ;({ isMoving, edge } = round)
    }
    return { isMoving, edge }
  }

  const draw = (t: number, under: CellGrid, seen: Screen): void => {
    const { cols, rows, cellWidth, cellHeight, originX, originY } = seen.metrics
    brush.begin(cols * cellWidth + 2 * originX, rows * cellHeight + 2 * originY)
    guard.begin(seen.metrics, isDark)
    cover.begin(seen.metrics)
    if (t === resetAt) guard.reset()
    const wasHolding = guard.isHolding
    const versionOfTexts = (): number => [...scenes.values()].reduce((sum, { shown }) => sum + shown.textVersion, 0)
    const before = versionOfTexts()
    const { isMoving, edge } = drawScenes(t, seen)
    for (const { owner, shown } of scenes.values()) shown.cover(cover, owner)
    guard.measure(brush)
    cover.weigh(guard, under, seen.tube.phosphor, mayStay)
    const retry = guard.hold(t, brush)
    if (cover.settle(guard) || isStale || wasHolding || guard.isHolding || versionOfTexts() !== before) textVersion += 1
    due = Math.min(edge, retry, isMoving ? t + BEAT - EARLY : Number.POSITIVE_INFINITY)
    isStale = false
    isDark = scenes.size === 0 && cover.isEmpty
    if (guard.isHolding) return
    // Whoever has left hides nothing any more.
    const owners = ownersOfScenes()
    for (const owner of places.keys()) if (!owners.has(owner)) places.delete(owner)
  }

  const lay = (under: CellGrid): CellGrid => {
    if (cover.isEmpty) return under
    if (laid?.under === under && laid.revision === under.revision && laid.version === textVersion) return own
    laid = { under, revision: under.revision, version: textVersion }
    const { revision } = own
    if (own.cols !== under.cols || own.rows !== under.rows) own = createCellGrid(under.cols, under.rows)
    copyGrid(under, own)
    cover.blank(own)
    for (const { shown } of scenes.values()) shown.write(own, guard.isHolding ? (cell) => guard.isDimmed(cell) : undefined)
    own.revision = revision + 1
    return own
  }

  return {
    get isEmpty() {
      return scenes.size === 0 && isDark
    },
    get covered() {
      return cover.areas
    },
    get veiled() {
      return cover.veils
    },
    shownIn(owner) {
      const look = places.get(owner)?.look
      if (look == null) return null
      const { part, metrics: { cols, rows } } = look
      return part ?? { left: 0, top: 0, right: cols, bottom: rows }
    },
    show(key, scene, t, owner = 0) {
      const known = scenes.get(key)
      if (known === undefined) scenes.set(key, { owner, shown: createShownScene(scene, t) })
      else known.shown.show(scene, t)
      isStale = true
    },
    update(key, update, t) {
      const known = scenes.get(key)
      if (known === undefined) return `There is no scene "${update.id}"`
      const problem = known.shown.update(update, t)
      if (problem === null) isStale = true
      return problem
    },
    remove(key) {
      if (scenes.delete(key)) isStale = true
    },
    frame(t, under, view) {
      if (scenes.size > 0 || !isDark) {
        const seen = lookAt(view)
        locate(seen, view)
        if (isStale || t >= due) draw(t, under, seen)
        if (scenes.size > 0 || !isDark) return { grid: lay(under), vectors: brush }
      }
      isStale = false
      due = Number.POSITIVE_INFINITY
      return { grid: under, vectors: null }
    },
    painted() {
      for (const { shown } of scenes.values()) shown.painted()
    },
    nextChange: (t) => (isStale ? t : Math.max(t, due)),
    reset(t) {
      resetAt = t
      isStale = true
      if (scenes.size > 0) return
      guard.forget()
      cover.forget()
      isDark = true
    },
  }
}
