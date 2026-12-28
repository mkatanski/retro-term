import { STROKE_FLOATS } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { LEAST_WIDTH, type Brush } from './brush'
import { LightPile, TEXT_GLOW, glowOfStroke, lightOfGlow } from './glow'
import type { CellLight } from './letters'
import { Swing } from './swing'
import { QUARTER_FIELD, crowdOf, tilesOf, type Tiles } from './tiles'

/** Where a tile is held nothing gets brighter than this above its last low: too little to count. */
const HELD_RISE = 0.05
/** When so much of what is lit was lit before, there is one surface, which only gets brighter. */
const SAME_SURFACE = 0.9
/** Seconds between two rises of a tile: at most three fit into any second, and what blinks twice a second has time to spare. */
const GAP = 0.45
/** What lights up so soon after the first of it belongs to the same flash. */
const SPREAD = 0.3
/** Flashes are counted within so many seconds. */
const SECOND = 1
/** What passes a place again after so many seconds only moves, such as the beam of the fastest sonar. */
const FRESH = 0.9
/** What goes dark makes up for as much that lights up elsewhere within so long, before or after: it has only moved. */
const MOTION = 0.3
/** What lights up a quarter of a field within so many seconds does not move, it is there at once. */
const AT_ONCE = 0.1
/** How often to ask again for a place. */
const RETRY = 1 / 30
/** Strokes that give less light than this are only a part as large. */
const LEAST_GLOW = 0.1
/** A tile that lights up further by this share of itself has risen again. */
const GROWTH = 0.1

/** Their places in a stroke, see STROKE_FLOATS. */
const WIDTH = 4
const LIGHT = 5
const OWN = 6
const NEVER = Number.NEGATIVE_INFINITY

/** How a tile has got its light: again after a moment, for the first time in a while, or with a place in the budget. */
const AGAIN = 1
const FIRST = 2
const PLACED = 3
/** It has lost it again. */
const FALLEN = 4

/** `since`: when the change that goes on now was last seen; then it needs no place of its own. */
export type MayFlash = (t: number, since?: number) => boolean

const zeros = (count: number) => ({
  /** The area that the text and the strokes of the scenes light up, CSS px², and the light of the strokes, that times 0..1. */
  lit: new Float32Array(count),
  strokesLit: new Float32Array(count),
  strokes: new Float32Array(count),
  /** CSS px² of the terminal that the scenes hide, by anything or by an opaque area, and when nothing may be uncovered now. */
  hidden: new Float32Array(count),
  opaque: new Float32Array(count),
  hiddenHeld: new Float32Array(count),
  opaqueHeld: new Float32Array(count),
  /** The scenes do something there, or have in the last frame: the terminal alone is not looked at. */
  touched: new Uint8Array(count),
})

const pilesOf = (count: number) => ({
  /** What the text of the scenes shines with, what is left of all text where it is held, and the strokes. */
  letters: new LightPile(count),
  faint: new LightPile(count),
  lines: new LightPile(count),
  /** What is seen of the terminal now, what was in the last frame, and what is while nothing may be uncovered: always with the text of now. */
  open: new LightPile(count),
  openBefore: new LightPile(count),
  openHeld: new LightPile(count),
})

const statesOf = (tiles: Tiles) => {
  const count = tiles.cols * tiles.rows
  const piles = pilesOf(count)
  const { letters, faint, lines, open, openBefore, openHeld } = piles
  /** What the scenes have shone with in the last frame. */
  const shown = new LightPile(count)
  return {
    tiles,
    now: zeros(count),
    piles,
    own: shown,
    /** There is something in it. */
    hasOwn: new Uint8Array(count),
    /** Everything that shines: as it is meant to be, and as it was. */
    wanted: [letters, lines, open],
    before: [shown, openBefore],
    /** By whether text is held, and whether the terminal is. */
    seen: [[[letters, lines, open], [letters, lines, openHeld]], [[faint, lines, open], [faint, lines, openHeld]]],
    /** Everything that shines. */
    light: new Swing(count),
    /** Areas that nothing hides: there may be pictures of which nothing is known here. */
    window: new Swing(count),
    /** The light of the last frame. */
    settled: new Float64Array(count),
    /** The largest area that was hidden since the tile was darkest. */
    hiddenMost: new Float32Array(count),
    /** Lit area less what is hidden: the most since the tile rose, or what was left when it was last seen to fall further. */
    shown: new Float32Array(count),
    roseAt: new Float64Array(count).fill(NEVER),
    /** When it last got a place in the budget, by a rise or because it grew after a small one. */
    placedAt: new Float64Array(count).fill(NEVER),
    /** The low before that, and the area that was lit when the tile was darkest. */
    lows: new Float32Array(count),
    litLow: new Float32Array(count),
    /** How it has risen last, or that it has fallen, and the area for which that is good. */
    way: new Uint8Array(count),
    granted: new Float32Array(count),
    /** When it last rose without a place in the budget, and by which area within a second. */
    freeAt: new Float64Array(count).fill(NEVER),
    freeArea: new Float32Array(count),
    /** The same for what has only moved, and for what is there at once. */
    movedAt: new Float64Array(count).fill(NEVER),
    movedArea: new Float32Array(count),
    heldAt: new Float64Array(count).fill(NEVER),
    /** Nothing may be uncovered there. */
    isHeld: new Uint8Array(count),
    /** What is left of the light of the strokes there. */
    shares: new Float32Array(count).fill(1),
  }
}
type State = ReturnType<typeof statesOf>

/** A tile that is about to light up, or further than it has: all that is lit then, and what is new of it, CSS px². */
interface Rise {
  readonly tile: number
  readonly area: number
  readonly more: number
  readonly isFresh: boolean
}

/** The pen as it is drawn: nothing is thinner than a pixel. */
const penOf = (strokes: Float32Array, at: number): number => Math.max(LEAST_WIDTH, strokes[at + WIDTH] ?? 0)
/** So much of it no other line covers. */
const widthOf = (strokes: Float32Array, at: number): number => {
  const own = strokes[at + OWN] ?? 0
  return own > 0 ? Math.min(penOf(strokes, at), Math.max(LEAST_WIDTH, own)) : penOf(strokes, at)
}

const isAlike = (a: GridMetrics, b: GridMetrics): boolean =>
  a.cols === b.cols && a.rows === b.rows && a.cellWidth === b.cellWidth && a.cellHeight === b.cellHeight && a.originX === b.originX && a.originY === b.originY

/**
 * Programs may redraw a scene as often as they like, and small or moving things should not be slowed down. But a large
 * surface that goes on and off would flash, and so would bright text of the terminal that is hidden and shown (NFR-08).
 * So this looks at each tile of the screen. Within any second, what lights up freely takes less than a quarter of any
 * field of view. Everything beyond that needs a place in the budget that bell and glitches share, and is held at its low
 * until there is one, as the current limiter of a monitor does.
 */
export class FlashGuard {
  readonly #mayFlash: MayFlash
  #metrics: GridMetrics | null = null
  #state: State = statesOf({ cols: 0, rows: 0, left: 0, top: 0, width: 1, height: 1, areas: new Float32Array(0), ofCell: new Uint32Array(0) })
  /** What the next frame shows is not a change. */
  #isNew = false
  #isHolding = false
  #isMeasured = false
  /** Area that has gone dark lately, and tiles that have lit up freely, neither of them matched by the other yet. */
  #darkened: { readonly t: number; area: number }[] = []
  #risen: { readonly t: number; readonly tile: number; area: number }[] = []
  /** The stroke that is looked at, see `#cut`. */
  #pieces = 0
  #litArea = 0
  #tiles = new Uint32Array(0)
  #ends = new Float64Array(0)
  /** The flash that is under way: when it began, and when it was last seen to go on. */
  #flash = { from: NEVER, to: NEVER }

  constructor(mayFlash: MayFlash = () => true) {
    this.#mayFlash = mayFlash
  }

  get isHolding(): boolean {
    return this.#isHolding
  }

  /** What the next frame shows is not a change: the whole screen is another one. */
  reset(): void {
    this.#isNew = true
  }

  /** Nothing has been shown yet. */
  forget(): void {
    this.#metrics = null
    this.#isNew = false
    this.#isHolding = false
    this.#darkened = []
    this.#risen = []
  }

  /** A new frame, of which nothing is known yet. `isDark`: nothing was on the screen before it. */
  begin(metrics: GridMetrics, isDark: boolean): void {
    this.#isMeasured = false
    if (this.#metrics !== null && isAlike(this.#metrics, metrics)) {
      const { now, piles, hasOwn } = this.#state
      for (const sums of Object.values(now)) sums.fill(0)
      for (const pile of Object.values(piles)) pile.clear()
      now.touched.set(hasOwn)
      return
    }
    // Text of another size, or another window.
    if (!isDark) this.#isNew = true
    this.#metrics = { ...metrics }
    this.#state = statesOf(tilesOf(metrics))
  }

  /** A cell of text of a scene: its light, 1 is the brightest, the share of it that is lit, its light where it is held, and that of what shines in it. */
  addCell(cell: number, area: number, glow: number, lit: number, dimmed: number, level = TEXT_GLOW): void {
    const { now, piles: { letters, faint }, tiles: { ofCell } } = this.#state
    const tile = ofCell[cell] ?? 0
    now.touched[tile] = 1
    if (glow > 0) letters.add(tile, area * (glow / level), level)
    now.lit[tile] = (now.lit[tile] ?? 0) + area * lit
    if (dimmed > 0) faint.add(tile, area * (dimmed / TEXT_GLOW), TEXT_GLOW)
  }

  /** Counts the light of the strokes. After that and the cells that are hidden it knows where the light of the terminal matters. */
  measure(brush: Brush): void {
    this.#measure(brush)
    this.#isMeasured = true
  }

  isTouched(cell: number): boolean {
    return this.#state.now.touched[this.#state.tiles.ofCell[cell] ?? 0] === 1
  }

  /** The light of a cell of the terminal, and whether the scenes hide it now, and did in the last frame. */
  addTerminal(cell: number, area: number, { ink, paper, cover }: CellLight, isHidden: boolean, wasHidden: boolean): void {
    if (isHidden && wasHidden) return
    const { piles: { open, openBefore, openHeld }, tiles: { ofCell } } = this.#state
    const tile = ofCell[cell] ?? 0
    const add = (glow: number, part: number): void => {
      if (glow <= 0 || part <= 0) return
      if (!isHidden) open.add(tile, part, glow)
      if (!wasHidden) openBefore.add(tile, part, glow)
      if (!isHidden && !wasHidden) openHeld.add(tile, part, glow)
    }
    add(ink, area * cover)
    add(paper, area * (1 - cover))
  }

  /** A cell of the terminal that the scenes hide now, or did in the last frame. */
  addHidden(cell: number, area: number, is: { readonly hidden: boolean; readonly opaque: boolean }, was: { readonly hidden: boolean; readonly opaque: boolean }): void {
    const { now, tiles: { ofCell } } = this.#state
    const tile = ofCell[cell] ?? 0
    now.touched[tile] = 1
    now.hiddenHeld[tile] = (now.hiddenHeld[tile] ?? 0) + area
    if (is.opaque || was.opaque) now.opaqueHeld[tile] = (now.opaqueHeld[tile] ?? 0) + area
    if (is.hidden) now.hidden[tile] = (now.hidden[tile] ?? 0) + area
    if (is.opaque) now.opaque[tile] = (now.opaque[tile] ?? 0) + area
  }

  /**
   * Counts the light of the strokes, decides which tiles have to stay dark, and dims the strokes there. Returns when
   * they may light up: the picture has to be drawn again then. Infinity when nothing is held.
   */
  hold(t: number, brush: Brush): number {
    const state = this.#state
    state.isHeld.fill(0)
    state.shares.fill(1)
    this.#isHolding = false
    if (!this.#isMeasured) this.measure(brush)
    for (let tile = 0; tile < state.shares.length; tile += 1) this.#weigh(tile)
    const retry = this.#isNew ? Number.POSITIVE_INFINITY : this.#judge(t)
    if (this.#isHolding) {
      this.#dim(brush)
      this.#measure(brush)
    }
    this.#settle(t)
    this.#isNew = false
    return retry
  }

  /** Nothing of the terminal may be uncovered in this cell now. */
  isHeld(cell: number): boolean {
    return this.#isHolding && this.#state.isHeld[this.#state.tiles.ofCell[cell] ?? 0] === 1
  }

  /** The text of the scenes must not shine in this cell now. */
  isDimmed(cell: number): boolean {
    return this.#isHolding && (this.#state.shares[this.#state.tiles.ofCell[cell] ?? 0] ?? 1) < 1
  }

  #measure(brush: Brush): void {
    const { now: { strokes, strokesLit, touched }, piles: { lines }, tiles: { areas } } = this.#state
    lines.clear()
    strokesLit.fill(0)
    for (let index = 0; index < brush.count; index += 1) {
      const at = index * STROKE_FLOATS
      const glow = glowOfStroke(brush.strokes[at + LIGHT] ?? 0)
      const lit = Math.min(1, glow / LEAST_GLOW)
      // The pen of a surface is wide, and lies in the next tile, too, before its middle does.
      const side = this.#isAcross(brush.strokes, at) ? widthOf(brush.strokes, at) / 4 : 0
      const passes = side === 0 ? 1 : 2
      for (let pass = 0; pass < passes; pass += 1) {
        const area = this.#cut(brush.strokes, at, pass === 0 ? -side : side) / passes
        const litArea = (this.#litArea * lit) / passes
        let from = 0
        for (let piece = 0; piece < this.#pieces; piece += 1) {
          const [tile, to] = [this.#tiles[piece] ?? 0, this.#ends[piece] ?? 1]
          const part = area * (to - from)
          lines.add(tile, part, glow)
          touched[tile] = 1
          strokesLit[tile] = (strokesLit[tile] ?? 0) + litArea * (to - from)
          from = to
        }
      }
    }
    const alone = [lines]
    areas.forEach((area, tile) => { strokes[tile] = touched[tile] === 1 ? LightPile.lightOf(alone, tile, area) : 0 })
  }

  /** Whether the pen lies in more than one line of tiles along the stroke. */
  #isAcross(strokes: Float32Array, at: number): boolean {
    const { left, top, width: wide, height: tall } = this.#state.tiles
    const side = widthOf(strokes, at) / 4
    if (side < 0.5) return false
    const [x0, y0, x1, y1] = [strokes[at] ?? 0, strokes[at + 1] ?? 0, strokes[at + 2] ?? 0, strokes[at + 3] ?? 0]
    if (y0 === y1) return Math.floor((y0 - top - side) / tall) !== Math.floor((y0 - top + side) / tall)
    if (x0 === x1) return Math.floor((x0 - left - side) / wide) !== Math.floor((x0 - left + side) / wide)
    return true
  }

  /** The light that this frame is meant to have there. */
  #weigh(tile: number): void {
    const { tiles: { areas }, now, light, window, wanted, before, settled, lows } = this.#state
    const area = areas[tile] ?? 1
    if (now.touched[tile] === 0) {
      light.levels[tile] = settled[tile] ?? 0
      window.levels[tile] = 0
      return
    }
    // Only what the scenes do is counted. What the terminal has printed meanwhile moves everything along, and is over.
    const level = LightPile.lightOf(before, tile, area) / area
    const printed = level - (settled[tile] ?? 0)
    light.shift(tile, printed)
    lows[tile] = (lows[tile] ?? 0) + printed
    settled[tile] = level
    light.levels[tile] = LightPile.lightOf(wanted, tile, area) / area
    window.levels[tile] = -(now.opaque[tile] ?? 0) / area
  }

  /** CSS px² of it that light up when it rises. */
  #risenArea(tile: number): number {
    const { tiles: { areas }, now, hiddenMost } = this.#state
    return Math.min(areas[tile] ?? 0, (now.lit[tile] ?? 0) + (now.strokesLit[tile] ?? 0) + Math.max(0, (hiddenMost[tile] ?? 0) - (now.hidden[tile] ?? 0)))
  }

  #judge(t: number): number {
    const { tiles, light, window, roseAt, placedAt, way, granted, freeAt, freeArea, heldAt } = this.#state
    const isRising = (tile: number): boolean => light.isRising(tile) || window.isRising(tile)
    const moving: Rise[] = []
    const counted: Rise[] = []
    for (let tile = 0; tile < way.length; tile += 1) {
      const rises = isRising(tile)
      if (!rises && way[tile] !== AGAIN && way[tile] !== FIRST) continue
      const area = this.#risenArea(tile)
      const more = area - (rises ? 0 : granted[tile] ?? 0)
      if (!rises && more <= GROWTH * (tiles.areas[tile] ?? 0)) continue
      // What comes back so soon flashes, and what has had to wait has not come from anywhere.
      const isFresh = rises ? t - Math.max(roseAt[tile] ?? NEVER, heldAt[tile] ?? NEVER) > FRESH : way[tile] === FIRST
      ;(isFresh ? moving : counted).push({ tile, area, more, isFresh })
    }
    this.#darkened = this.#darkened.filter((one) => one.t > t - MOTION)
    const atOnce = this.#crowd(moving, t, AT_ONCE)
    for (const rise of moving) {
      const { tile, area } = rise
      const part = atOnce === null || atOnce[tile] === 0 ? this.#match(rise.more) : 0
      if (part > 0) this.#move(tile, t, part)
      if (part < rise.more) counted.push({ ...rise, more: rise.more - part })
      else this.#raise(tile, t, FIRST, area)
    }
    if (counted.length === 0) return Number.POSITIVE_INFINITY

    const crowd = this.#crowd(counted, t, SECOND)
    let may: boolean | null = null
    let retry = Number.POSITIVE_INFINITY
    for (const { tile, area, more, isFresh } of counted) {
      if (crowd === null || crowd[tile] === 0) {
        freeArea[tile] = Math.min(tiles.areas[tile] ?? 0, (t - (freeAt[tile] ?? NEVER) <= SECOND ? freeArea[tile] ?? 0 : 0) + more)
        freeAt[tile] = t
        this.#raise(tile, t, isFresh ? FIRST : AGAIN, area)
        if (isFresh) this.#risen.push({ t, tile, area: more })
        continue
      }
      // What has risen a little, freely, and gets bright now flashes all the same.
      const due = Math.max(isRising(tile) ? roseAt[tile] ?? NEVER : NEVER, placedAt[tile] ?? NEVER) + GAP
      if (t >= due && (may ??= this.#hasPlace(t))) this.#raise(tile, t, PLACED, area)
      else {
        this.#keepDark(tile)
        heldAt[tile] = t
        retry = Math.min(retry, t >= due ? t + RETRY : due)
      }
    }
    return retry
  }

  /** Where these rises are too many, with all that has lit up freely within so many seconds and what moves just now. */
  #crowd(rises: readonly Rise[], t: number, seconds: number): Uint8Array | null {
    if (rises.length === 0) return null
    const { tiles, freeAt, freeArea, movedAt, movedArea } = this.#state
    const weights = freeArea.map((area, tile) => (t - (freeAt[tile] ?? NEVER) <= seconds ? area : 0) + (t - (movedAt[tile] ?? NEVER) < AT_ONCE ? movedArea[tile] ?? 0 : 0))
    for (const { tile, more } of rises) weights[tile] = Math.min(tiles.areas[tile] ?? 0, (weights[tile] ?? 0) + more)
    return crowdOf(tiles, weights)
  }

  /** This area has not flashed, it has only moved there at this time. */
  #move(tile: number, t: number, area: number): void {
    const { movedAt, movedArea } = this.#state
    const before = movedAt[tile] ?? NEVER
    movedArea[tile] = (t - before < AT_ONCE ? movedArea[tile] ?? 0 : 0) + area
    movedAt[tile] = Math.max(before, t)
  }

  /** So much of this area has gone dark elsewhere. */
  #match(area: number): number {
    let left = area
    for (const one of this.#darkened) {
      const part = Math.min(left, one.area)
      one.area -= part
      left -= part
    }
    return area - left
  }

  /** So much goes dark now. It may be what has lit up elsewhere a moment before. */
  #goDark(area: number, t: number): void {
    const { freeArea } = this.#state
    // Not what moves: this is a flash that is over.
    if (area === 0 || area >= QUARTER_FIELD) return
    let left = area
    this.#risen = this.#risen.filter((one) => {
      if (one.t <= t - MOTION) return false
      const part = Math.min(left, one.area)
      left -= part
      one.area -= part
      freeArea[one.tile] = Math.max(0, (freeArea[one.tile] ?? 0) - part)
      this.#move(one.tile, one.t, part)
      return one.area > 0
    })
    this.#darkened.push({ t, area: left })
  }

  #hasPlace(t: number): boolean {
    const goesOn = t - this.#flash.from <= SPREAD && this.#mayFlash(t, this.#flash.to)
    if (!goesOn && !this.#mayFlash(t)) return false
    this.#flash = { from: goesOn ? this.#flash.from : t, to: t }
    return true
  }

  #raise(tile: number, t: number, how: number, area: number): void {
    const { light, window, roseAt, placedAt, lows, way, granted, shown } = this.#state
    for (const swing of [light, window]) {
      if (!swing.isRising(tile)) continue
      if (swing === light) lows[tile] = light.lowOf(tile)
      swing.rise(tile)
      roseAt[tile] = t
      shown[tile] = NEVER
    }
    if (how === PLACED) placedAt[tile] = t
    way[tile] = how
    granted[tile] = area
  }

  #keepDark(tile: number): void {
    const { tiles: { areas }, now, light, window, piles: { faint, openHeld }, way, granted, lows, litLow, isHeld, shares } = this.#state
    this.#isHolding = true
    isHeld[tile] = 1
    const rises = light.isRising(tile)
    const area = areas[tile] ?? 0
    const lit = Math.min(area, (now.lit[tile] ?? 0) + (now.strokesLit[tile] ?? 0))
    const grows = (way[tile] === AGAIN || way[tile] === FIRST) && lit > (granted[tile] ?? 0) + GROWTH * area
    // Only the window opens: what the scenes draw there stays as it is.
    if (!rises && !grows && window.isRising(tile)) return
    if (rises) light.keepDown(tile)
    else if (grows) light.keepDown(tile, lows[tile] ?? 0)
    const dimmed = LightPile.lightOf([faint], tile, area)
    const low = rises ? light.lowOf(tile) : lows[tile] ?? 0
    // Where some of it is new nobody can tell which, and all of it goes dark.
    const room = (litLow[tile] ?? 0) >= SAME_SURFACE * lit
      ? (low + HELD_RISE) * area - dimmed - LightPile.lightOf([openHeld], tile, area)
      : HELD_RISE * lit - dimmed
    // Always less than all of it, for the text that shines there.
    shares[tile] = Math.min(0.999, Math.max(0, room) / Math.max(1, now.strokes[tile] ?? 0))
  }

  #dim(brush: Brush): void {
    const { shares } = this.#state
    // Those that are cut off come last.
    const { count } = brush
    for (let index = 0; index < count; index += 1) {
      this.#cut(brush.strokes, index * STROKE_FLOATS, 0)
      let isWhole = true
      for (let piece = 0; piece < this.#pieces; piece += 1) isWhole &&= shares[this.#tiles[piece] ?? 0] === 1
      if (isWhole) continue
      const ends: number[] = []
      const kept: number[] = []
      for (let piece = 0; piece < this.#pieces; piece += 1) {
        const [share, to] = [shares[this.#tiles[piece] ?? 0] ?? 1, this.#ends[piece] ?? 1]
        const last = kept.length - 1
        if (Math.abs((kept[last] ?? NEVER) - share) < 0.02 && (share === 1) === (kept[last] === 1)) {
          kept[last] = Math.min(kept[last] ?? 1, share)
          ends[last] = to
        } else {
          kept.push(share)
          ends.push(to)
        }
      }
      const light = brush.strokes[index * STROKE_FLOATS + LIGHT] ?? 0
      brush.dim(index, ends, kept.map((share) => (share === 1 ? light : lightOfGlow(share * glowOfStroke(light)))))
    }
  }

  /** What is shown is what counts from here on, not what was meant to be. */
  #settle(t: number): void {
    const { tiles: { areas }, now, light, window, piles, own, hasOwn, seen, settled, hiddenMost, shown, way, granted, litLow, isHeld, shares } = this.#state
    let darkened = 0
    for (let tile = 0; tile < way.length; tile += 1) {
      const area = areas[tile] ?? 1
      const held = isHeld[tile] === 1
      const hidden = (held ? now.hiddenHeld : now.hidden)[tile] ?? 0
      const opaque = (held ? now.opaqueHeld : now.opaque)[tile] ?? 0
      if (now.touched[tile] === 1) {
        const isDim = shares[tile] !== 1
        const level = LightPile.lightOf(seen[isDim ? 1 : 0]?.[held ? 1 : 0] ?? [], tile, area) / area
        light.levels[tile] = level
        settled[tile] = level
        hasOwn[tile] = own.copy(tile, isDim ? piles.faint : piles.letters, piles.lines) ? 1 : 0
      }
      window.levels[tile] = -opaque / area
      const allLit = Math.min(area, (now.lit[tile] ?? 0) + (now.strokesLit[tile] ?? 0))
      const lit = allLit - hidden
      if (this.#isNew) {
        light.rest(tile)
        window.rest(tile)
      }
      const isDarker = light.follow(tile)
      const fell = window.follow(tile) || isDarker
      if (light.levels[tile] === light.lowOf(tile)) litLow[tile] = allLit
      // What has risen a little and is hidden now, as bright as before, may still grow: that has to be seen.
      const mayGrow = !isDarker && (way[tile] === AGAIN || way[tile] === FIRST)
      const isFallen = fell || way[tile] === FALLEN
      if ((fell && !mayGrow) || this.#isNew) {
        way[tile] = fell ? FALLEN : 0
        granted[tile] = 0
      }
      hiddenMost[tile] = fell || this.#isNew ? hidden : Math.max(hiddenMost[tile] ?? 0, hidden)
      const before = this.#isNew ? lit : shown[tile] ?? 0
      if (isFallen) darkened += Math.max(0, before - lit)
      shown[tile] = isFallen ? Math.min(before, lit) : Math.max(before, lit)
    }
    this.#goDark(darkened, t)
  }

  /**
   * Takes a stroke apart where one tile ends and the next begins: `#tiles` and `#ends`, 0..1, of so many `#pieces`.
   * `away`: goes along the stroke so far beside its middle. Returns its area, CSS px², and leaves in `#litArea` how much is lit.
   */
  #cut(strokes: Float32Array, at: number, away: number): number {
    const { cols, rows, left, top, width: wide, height: tall } = this.#state.tiles
    if (this.#tiles.length < cols + rows + 2) {
      this.#tiles = new Uint32Array(cols + rows + 2)
      this.#ends = new Float64Array(cols + rows + 2)
    }
    const dx = (strokes[at + 2] ?? 0) - (strokes[at] ?? 0)
    const dy = (strokes[at + 3] ?? 0) - (strokes[at + 1] ?? 0)
    const length = Math.sqrt(dx * dx + dy * dy)
    const width = widthOf(strokes, at)
    // The lines of a surface end short of its edge, and their round ends reach over it, see fill.ts.
    const isSurface = (strokes[at + OWN] ?? 0) > 0
    const area = (isSurface ? length + penOf(strokes, at) : Math.max(length, width)) * width
    // All of the pen counts, since a tile between the lines of a surface is lit, but not what reaches over its edge.
    this.#litArea = isSurface ? (length + width) * penOf(strokes, at) : area
    const aside = length === 0 ? 0 : away / length
    const x = (strokes[at] ?? 0) - left - dy * aside
    const y = (strokes[at + 1] ?? 0) - top + dx * aside
    let col = Math.min(cols - 1, Math.max(0, Math.floor(x / wide)))
    let row = Math.min(rows - 1, Math.max(0, Math.floor(y / tall)))
    const [right, down] = [dx > 0 ? 1 : -1, dy > 0 ? 1 : -1]
    let nextCol = dx === 0 ? 1 : ((col + (dx > 0 ? 1 : 0)) * wide - x) / dx
    let nextRow = dy === 0 ? 1 : ((row + (dy > 0 ? 1 : 0)) * tall - y) / dy
    const [overCol, overRow] = [Math.abs(wide / dx), Math.abs(tall / dy)]
    let pieces = 0
    let to = 0
    while (to < 1) {
      to = nextCol < nextRow ? nextCol : nextRow
      if (to > 1) to = 1
      this.#tiles[pieces] = row * cols + col
      this.#ends[pieces] = to
      pieces += 1
      if (nextCol <= nextRow) {
        col += right
        nextCol += overCol
      } else {
        row += down
        nextRow += overRow
      }
      if (col < 0 || row < 0 || col >= cols || row >= rows) break
    }
    this.#pieces = pieces
    return area
  }
}
