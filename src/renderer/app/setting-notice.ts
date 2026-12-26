import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'

export interface Notice {
  readonly label: string
  /** A number is drawn with a bar, 0..100. */
  readonly value: number | string
}

const percent = (value: number): number => Math.round(value * 100)
const onOff = (on: boolean): string => (on ? 'ON' : 'OFF')

type Announced = 'brightness' | 'glow' | 'interference' | 'phosphor' | 'effects' | 'sound' | 'bootSequence' | 'fontSize' | 'chassisSize' | 'compact'

const NOTICES: Readonly<Record<Announced, (settings: Settings) => Notice>> = {
  brightness: ({ brightness }) => ({ label: 'BRIGHTNESS', value: percent(brightness) }),
  glow: ({ glow }) => ({ label: 'GLOW', value: percent(glow) }),
  interference: ({ interference }) => ({ label: 'INTERFERENCE', value: percent(interference) }),
  phosphor: ({ phosphor }) => ({ label: 'PHOSPHOR', value: phosphor.toUpperCase() }),
  effects: ({ effects }) => ({ label: 'EFFECTS', value: effects.toUpperCase() }),
  sound: ({ sound }) => ({ label: 'SOUND', value: onOff(sound) }),
  bootSequence: ({ bootSequence }) => ({ label: 'BOOT SEQUENCE', value: onOff(bootSequence) }),
  chassisSize: ({ chassisSize }) => ({ label: 'CHASSIS', value: `${percent(chassisSize)}%` }),
  compact: ({ compact }) => ({ label: 'COMPACT', value: onOff(compact) }),
  fontSize: ({ fontSize }) => ({ label: 'ZOOM', value: `${percent(fontSize / DEFAULT_SETTINGS.fontSize)}%` }),
}

/** What the on-screen display says about a change of the settings (FX-06). */
export function settingNotice(next: Settings, previous: Settings): Notice | null {
  const changed = (Object.keys(NOTICES) as Announced[]).find((key) => next[key] !== previous[key])
  return changed === undefined ? null : NOTICES[changed](next)
}
