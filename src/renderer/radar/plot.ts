import { LABELLED, type Census, type Reading } from './census'
import { bearingOf, distanceOf, sizeOf } from './echo-place'
import { lastPass } from './sweep'

/** An echo as the beam last painted it. */
export interface Blip {
  readonly pid: number
  /** What the process was like when the beam struck it. */
  readonly reading: Reading
  /** Radians, 0 is straight up, clockwise. */
  readonly bearing: number
  /** 0..1 of the radius. */
  readonly distance: number
  /** 0..1. */
  readonly size: number
  readonly struckAt: number
  /** It was among the busiest when the beam struck it. */
  readonly busiest: boolean
  /** When the process was missed: the echo fades from then on, and goes when the beam comes round. */
  readonly goneAt: number | null
}

interface Target {
  readonly bearing: number
  reading: Reading | null
  busiest: boolean
  blip: Blip | null
}

/** What is on the scope: echoes change only when the beam strikes them, so they stay put in between. */
export interface Plot {
  /** Grows whenever a blip appears, changes or goes. */
  readonly version: number
  readonly blips: readonly Blip[]
  /** Processes that are known but not on the scope yet. */
  readonly waiting: number
  update(t: number, census: Census): void
  /** Strikes what the beam has passed since the last call; `since` is when it started to turn. */
  sweep(t: number, since: number): void
  /** Strikes everything at once. */
  redraw(t: number): void
  clear(): void
}

export function createPlot(): Plot {
  const targets = new Map<number, Target>()
  let version = 0
  let sweptUntil = Number.NEGATIVE_INFINITY
  let blips: { readonly version: number; readonly list: readonly Blip[] } | null = null

  const strike = (pid: number, target: Target, at: number): void => {
    version += 1
    if (target.reading === null) {
      targets.delete(pid)
      return
    }
    const { reading, bearing, busiest } = target
    target.blip = { pid, reading, bearing, distance: distanceOf(reading.cpu, pid), size: sizeOf(reading.memory), struckAt: at, busiest, goneAt: null }
  }

  return {
    get version() {
      return version
    },
    get blips() {
      if (blips?.version !== version) {
        blips = { version, list: [...targets.values()].flatMap(({ blip }) => (blip === null ? [] : [blip])) }
      }
      return blips.list
    },
    get waiting() {
      let count = 0
      for (const target of targets.values()) if (target.blip === null) count += 1
      return count
    },
    update(t, census) {
      for (const [pid, target] of targets) {
        if (target.blip === null) targets.delete(pid)
        else if (target.reading !== null) {
          target.reading = null
          target.blip = { ...target.blip, goneAt: t }
        }
      }
      census.readings.forEach((reading, index) => {
        const { pid } = reading
        const blip = targets.get(pid)?.blip ?? null
        targets.set(pid, { bearing: bearingOf(pid), reading, busiest: index < LABELLED, blip: blip && { ...blip, goneAt: null } })
      })
      version += 1
    },
    sweep(t, since) {
      const from = Math.max(sweptUntil, since)
      for (const [pid, target] of targets) {
        const pass = lastPass(t, since, target.bearing)
        if (pass > from) strike(pid, target, pass)
      }
      sweptUntil = Math.max(sweptUntil, t)
    },
    redraw(t) {
      for (const [pid, target] of targets) strike(pid, target, t)
      sweptUntil = Math.max(sweptUntil, t)
    },
    clear() {
      targets.clear()
      version += 1
      sweptUntil = Number.NEGATIVE_INFINITY
    },
  }
}
