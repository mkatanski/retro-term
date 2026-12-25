import type { ChartElement } from '@shared/api'
import { createFollower } from '../motion'

/** How a chart stands at one moment. */
export interface SeriesView {
  /** Places it still has to glide to the left. */
  readonly shift: number
  /** Its lower and its upper edge. */
  readonly low: number
  readonly high: number
  /** It looks like this until somebody changes it. */
  readonly isStill: boolean
}

/** The values of a chart, and how they move. */
export interface Series {
  readonly count: number
  /** Number of the newest value, counted from the first one ever. */
  readonly newest: number
  set(element: ChartElement, t: number): void
  push(values: readonly number[], t: number): void
  at(t: number, still: boolean): SeriesView
  /** `age` 0 is the newest value. */
  value(age: number, t: number, still: boolean): number | undefined
}

/** A little longer than the time between two values: the next one comes before the paper stops. */
const UNHURRIED = 1.1
const SHORTEST_GLIDE = 0.15
const LONGEST_GLIDE = 1.2
const FIRST_GLIDE = 0.4
/** Seconds in which old values become new ones. */
const CHANGE = 0.35
const EDGE_PACE = 12
/** Share of the range that stays free above and below. */
const HEADROOM = 0.08

const ease = (part: number): number => part * part * (3 - 2 * part)

export function createSeries(): Series {
  let element: ChartElement | null = null
  let values: number[] = []
  let newest = 0
  let shiftFrom = 0
  let pushedAt = Number.NEGATIVE_INFINITY
  let glide = FIRST_GLIDE
  /** What was shown before, newest last, and since when it changes. */
  let old: readonly number[] = []
  let changedAt = Number.NEGATIVE_INFINITY
  const low = createFollower(0, EDGE_PACE, 0.95)
  const high = createFollower(1, EDGE_PACE, 0.95)

  const shiftAt = (t: number): number => shiftFrom * Math.max(0, 1 - Math.max(0, t - pushedAt) / glide)
  const valueAt = (age: number, t: number): number | undefined => {
    const value = values.at(-1 - age)
    const part = (t - changedAt) / CHANGE
    const before = part < 1 ? old.at(-1 - age) : undefined
    return value === undefined || before === undefined ? value : before + (value - before) * ease(Math.max(0, part))
  }

  const fit = ({ kind, min, max, capacity }: ChartElement): readonly [number, number] => {
    let [least, most] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]
    for (const value of values.slice(-capacity)) {
      least = Math.min(least, value)
      most = Math.max(most, value)
    }
    if (kind !== 'line') [least, most] = [Math.min(0, least), Math.max(0, most)]
    if (least > most) [least, most] = [0, 1]
    const spare = most > least ? (most - least) * HEADROOM : Math.max(Math.abs(most) * HEADROOM, 1)
    const stands = kind !== 'line'
    const bottom = min ?? (stands && least === 0 ? 0 : least - spare)
    const top = max ?? (stands && most === 0 && least < 0 ? 0 : most + spare)
    if (top > bottom) return [bottom, top]
    return min === null ? [top - 1, top] : [bottom, bottom + Math.max(1, Math.abs(bottom) * HEADROOM)]
  }
  const aim = (chart: ChartElement, t: number, isNew: boolean): void => {
    const [bottom, top] = fit(chart)
    if (isNew) {
      low.jump(bottom)
      high.jump(top)
    } else {
      low.aim(bottom, t)
      high.aim(top, t)
    }
  }

  return {
    get count() {
      return values.length
    },
    get newest() {
      return newest
    },
    set(next, t) {
      const isNew = element === null || values.length === 0
      const shift = Math.round(shiftAt(t))
      old = isNew ? [] : values.map((_, index) => valueAt(values.length - 1 - index, t) ?? 0).slice(0, values.length - shift)
      changedAt = t
      element = next
      values = next.values.slice(-next.capacity)
      newest += values.length
      shiftFrom = 0
      aim(next, t, isNew)
    },
    push(more, t) {
      if (element === null || more.length === 0) return
      const { capacity } = element
      const isNew = values.length === 0
      shiftFrom = Math.min(capacity, shiftAt(t) + more.length)
      glide = pushedAt === Number.NEGATIVE_INFINITY ? FIRST_GLIDE : Math.min(LONGEST_GLIDE, Math.max(SHORTEST_GLIDE, (t - pushedAt) * UNHURRIED))
      pushedAt = t
      // What glides out at the left is still needed for a while.
      values = [...values, ...more].slice(-2 * capacity - 1)
      newest += more.length
      old = t - changedAt < CHANGE ? [...old, ...more].slice(-values.length) : []
      aim(element, t, isNew)
    },
    at(t, still) {
      if (still) return { shift: 0, low: low.target, high: high.target, isStill: true }
      const shift = shiftAt(t)
      const span = high.target - low.target
      const isStill = shift === 0 && low.isStill(t, span) && high.isStill(t, span) && (old.length === 0 || t - changedAt >= CHANGE)
      return isStill ? { shift: 0, low: low.target, high: high.target, isStill } : { shift, low: low.at(t), high: high.at(t), isStill }
    },
    value: (age, t, still) => (still ? values.at(-1 - age) : valueAt(age, t)),
  }
}
