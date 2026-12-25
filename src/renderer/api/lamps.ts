import { API_LAMPS, type ApiLamp } from '@shared/api'
import type { LedState } from '../contracts/signal'

/** Between two turns from brighter to darker or back: three full blinks a second (CTRL-04). */
const TURN_SECONDS = 0.17

/** The light of each held lamp, 0..1. */
export type LampLights = Partial<Readonly<Record<ApiLamp, number>>>

export interface HeldLamps {
  /** The lamps of the monitor with those that programs hold. One that is given back goes on no faster than before. */
  over(leds: LedState, held: LampLights, t: number): LedState
  /** When a lamp may go on to what it should be; Infinity when all are. */
  nextChange(t: number): number
}

interface Light {
  readonly shown: number
  /** 1 while it gets brighter, -1 while it gets darker. */
  readonly direction: number
  readonly turnedAt: number
  readonly isWaiting: boolean
  /** A program holds it, or has, and it is not back at the monitor's own light yet. */
  readonly isAway: boolean
}

const DARK: Light = { shown: 0, direction: 0, turnedAt: Number.NEGATIVE_INFINITY, isWaiting: false, isAway: false }

const clean = (light: number): number => (Number.isFinite(light) ? Math.min(1, Math.max(0, light)) : 0)

function follow(light: Light, wanted: number, t: number): Light {
  const direction = Math.sign(wanted - light.shown)
  if (direction === 0) return { ...light, isWaiting: false }
  if (direction === light.direction) return { ...light, shown: wanted, isWaiting: false }
  if (t < light.turnedAt + TURN_SECONDS) return { ...light, isWaiting: true }
  return { ...light, shown: wanted, direction, turnedAt: t, isWaiting: false }
}

/** The monitor may turn its lamp as it likes. But that is remembered, since a program may be next. */
function pass(light: Light, own: number, t: number): Light {
  const direction = Math.sign(own - light.shown)
  return direction === 0 || direction === light.direction ? { ...light, shown: own } : { ...light, shown: own, direction, turnedAt: t }
}

export function createHeldLamps(): HeldLamps {
  const lights: Record<ApiLamp, Light> = { activity: DARK, fault: DARK }

  return {
    over(leds, held, t) {
      const lit = API_LAMPS.flatMap((lamp) => {
        const own = leds.power > 0 ? clean(leds[lamp] / leds.power) : 0
        const wanted = held[lamp]
        if (wanted === undefined && !lights[lamp].isAway) {
          lights[lamp] = pass(lights[lamp], own, t)
          return []
        }
        const light = follow(lights[lamp], clean(wanted ?? own), t)
        const isAway = wanted !== undefined || light.isWaiting
        lights[lamp] = { ...light, isAway }
        return isAway ? [[lamp, light.shown * leds.power] as const] : []
      })
      return lit.length === 0 ? leds : { ...leds, ...Object.fromEntries(lit) }
    },
    nextChange: (t) => Math.min(...API_LAMPS.map((lamp) => (lights[lamp].isWaiting ? Math.max(t, lights[lamp].turnedAt + TURN_SECONDS) : Number.POSITIVE_INFINITY))),
  }
}
