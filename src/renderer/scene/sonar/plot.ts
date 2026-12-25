import type { SonarEcho } from '@shared/api'
import { lastPass, type Turning } from './sweep'

const DEGREE = Math.PI / 180
/** Echoes that are gone and still wait for the beam: the oldest leave when there are more (NFR-09). */
const MOST_GONE = 512

/** An echo as the beam last painted it. */
export interface Blip {
  /** What it was like when the beam struck it. */
  readonly echo: SonarEcho
  /** Radians, 0 is straight up, clockwise. */
  readonly bearing: number
  /** Its place in the list when the beam struck it. */
  readonly rank: number
  readonly struckAt: number
  /** When it was missed: it fades from then on, and goes when the beam comes round. */
  readonly goneAt: number | null
}

interface Target {
  bearing: number
  rank: number
  echo: SonarEcho | null
  blip: Blip | null
}

/** What is on the scope: echoes change only when the beam strikes them, so they stay put in between. */
export interface Plot {
  /** Grows whenever a blip with a label appears, changes or goes. */
  readonly labelVersion: number
  readonly blips: readonly Blip[]
  update(t: number, echoes: readonly SonarEcho[]): void
  /** Strikes what the beam has passed since the last call. */
  sweep(t: number, turning: Turning): void
  /** Strikes everything at once. Nothing happens when nothing has changed since. */
  redraw(t: number): void
}

export function createPlot(): Plot {
  const targets = new Map<string, Target>()
  let labelVersion = 0
  let sweptUntil = Number.NEGATIVE_INFINITY
  /** Everything has been struck since the last update. */
  let isEven = true
  let blips: readonly Blip[] | null = null

  const strike = (id: string, target: Target, at: number): void => {
    const { echo, bearing, rank, blip } = target
    blips = null
    if ((blip?.echo.label ?? '') !== '' || (echo?.label ?? '') !== '') labelVersion += 1
    if (echo === null) targets.delete(id)
    else target.blip = { echo, bearing, rank, struckAt: at, goneAt: null }
  }

  return {
    get labelVersion() {
      return labelVersion
    },
    get blips() {
      blips ??= [...targets.values()].flatMap(({ blip }) => (blip === null ? [] : [blip]))
      return blips
    },
    update(t, echoes) {
      const gone = new Set(targets.keys())
      echoes.forEach((echo, rank) => {
        gone.delete(echo.id)
        const known = targets.get(echo.id)
        const bearing = echo.bearing * DEGREE
        if (known === undefined) {
          targets.set(echo.id, { bearing, rank, echo, blip: null })
          return
        }
        known.bearing = bearing
        known.rank = rank
        known.echo = echo
        if (known.blip?.goneAt != null) known.blip = { ...known.blip, goneAt: null }
      })
      for (const id of gone) {
        const target = targets.get(id)
        if (target?.blip == null) targets.delete(id)
        else if (target.echo !== null) {
          target.echo = null
          target.blip = { ...target.blip, goneAt: t }
        }
      }
      let tooMany = targets.size - echoes.length - MOST_GONE
      for (const [id, { echo }] of targets) {
        if (tooMany <= 0) break
        if (echo !== null) continue
        targets.delete(id)
        tooMany -= 1
      }
      labelVersion += 1
      blips = null
      isEven = false
    },
    sweep(t, turning) {
      const from = Math.max(sweptUntil, turning.since)
      for (const [id, target] of targets) {
        const pass = lastPass(t, turning, target.bearing)
        if (pass > from) strike(id, target, pass)
      }
      sweptUntil = Math.max(sweptUntil, t)
      isEven = false
    },
    redraw(t) {
      sweptUntil = Math.max(sweptUntil, t)
      if (isEven) return
      for (const [id, target] of targets) strike(id, target, t)
      isEven = true
    },
  }
}
