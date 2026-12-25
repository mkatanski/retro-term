const PLAIN_SECONDS = 0.15

/**
 * Field of the degauss coil `age` seconds after it was switched on, as the effects director makes it, near enough for
 * looking at the picture; `plain` is the dip without movement of reduced motion and effects off.
 */
export function coilField(age: number, plain: boolean): number {
  if (age < 0) return 0
  if (plain) return age < PLAIN_SECONDS ? Math.sin((Math.PI * age) / PLAIN_SECONDS) : 0
  return Math.exp(-age / 0.4) * Math.min(1, Math.max(0, (1.4 - age) / 0.3))
}
