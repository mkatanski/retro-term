import type { Settings } from '@shared/settings'

/** The whole picture is another one at once. */
const JUMPS = ['phosphor', 'effects', 'fontSize'] as const
/** Each makes the whole picture lighter or darker by degrees. */
const LIGHTS = ['brightness', 'glow', 'interference', 'glass'] as const
const PICTURE = [...JUMPS, ...LIGHTS] as const
type PictureKey = (typeof PICTURE)[number]

/** Steps back up to this size are too small to be a flash, all lights together (WCAG 2.3.1 counts from a tenth on). */
const RIPPLE = 0.03

export interface PictureGate {
  /**
   * What may be shown of the settings that programs want. Those in `free` were changed by the user and never wait.
   * The rest comes when it is asked for again later. Returns `shown` itself when all has to wait.
   */
  pass(shown: Settings, wanted: Settings, t: number, free: ReadonlySet<keyof Settings>): Settings
}

/**
 * Keeps programs from flashing the monitor with its own knobs (NFR-08). A flash is light that comes and goes, so a fade
 * passes in as many steps as the program likes, and only turning back, or a jump, needs one of the places of the
 * budget that everything shares.
 */
export function createPictureGate(start: Settings, mayChange: (t: number) => boolean): PictureGate {
  /** The furthest each light has gone in the direction in which all of them go. */
  let furthest: Settings = start
  let direction = 0

  const turnsBack = (wanted: Settings, keys: readonly PictureKey[]): boolean =>
    LIGHTS.some((key) => keys.includes(key) && (wanted[key] - furthest[key]) * direction < -RIPPLE)

  const follow = (next: Settings): void => {
    const changes = LIGHTS.map((key) => next[key] - furthest[key])
    if (direction === 0 || turnsBack(next, LIGHTS)) {
      const largest = changes.reduce((most, change) => (Math.abs(change) > Math.abs(most) ? change : most), 0)
      if (largest !== 0) direction = Math.sign(largest)
      furthest = next
      return
    }
    const further = (key: (typeof LIGHTS)[number]): number => ((next[key] - furthest[key]) * direction > 0 ? next[key] : furthest[key])
    furthest = { ...next, brightness: further('brightness'), glow: further('glow'), interference: further('interference'), glass: further('glass') }
  }

  return {
    pass(shown, wanted, t, free) {
      const asked = PICTURE.filter((key) => wanted[key] !== shown[key] && !free.has(key))
      const needsPlace = JUMPS.some((key) => asked.includes(key)) || turnsBack(wanted, asked)
      if (!needsPlace || mayChange(t)) {
        follow(wanted)
        return wanted
      }
      const next: { -readonly [Key in keyof Settings]: Settings[Key] } = { ...wanted }
      const keep = <Key extends PictureKey>(key: Key): void => { next[key] = shown[key] }
      asked.forEach(keep)
      follow(next)
      const isSame = (Object.keys(next) as (keyof Settings)[]).every((key) => next[key] === shown[key])
      return isSame ? shown : next
    },
  }
}
