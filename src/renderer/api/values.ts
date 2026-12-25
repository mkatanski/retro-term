import type { MonitorValues } from '@shared/api'
import { EFFECT_LEVELS, sanitizeSettings, type EffectLevel, type Settings } from '@shared/settings'

/** What a program sees of the monitor. `load` is not a setting. */
export const valuesOf = (settings: Settings, load: number | null): MonitorValues => {
  const { phosphor, brightness, glow, interference, effects, burnIn, glass, fontSize, hum, keyClicks, slowScan, idleMinutes } = settings
  return { phosphor, brightness, glow, interference, effects, burnIn, glass, fontSize, hum, keyClicks, slowScan, load, idleMinutes }
}

const lower = (one: EffectLevel, other: EffectLevel): EffectLevel =>
  EFFECT_LEVELS[Math.min(EFFECT_LEVELS.indexOf(one), EFFECT_LEVELS.indexOf(other))] ?? one

/** The settings with what programs hold over them. They cannot raise the effects above what the user allows (API-06). */
export function layOver(user: Settings, held: Partial<MonitorValues>): Settings {
  if (Object.keys(held).length === 0) return user
  const settings = sanitizeSettings({ ...user, ...valuesOf({ ...user, ...held }, null) }, user)
  return { ...settings, effects: lower(user.effects, settings.effects) }
}
