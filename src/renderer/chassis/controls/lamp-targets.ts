import { isThere, type Circle, type RotarySwitch } from '../layout'

/** Radius in reference px within which a click means a lamp of a switch: far more than the drawn 2.6. */
const TARGET_RADIUS = 10

export const lampTargets = ({ lamps }: RotarySwitch, scale: number): readonly Circle[] =>
  lamps.map((lamp) => (isThere(lamp) ? { ...lamp, radius: TARGET_RADIUS * scale } : lamp))
