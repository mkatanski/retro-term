import type { RetroTermBridge } from '@shared/ipc'
import { createIdleWatch, createRadar, type IdleWatch, type Radar } from '../radar'

export interface RadarScreenOptions {
  readonly system: Pick<RetroTermBridge['system'], 'watchProcesses' | 'onProcesses'>
  readonly now: () => number
  readonly wake: () => void
  /** Of the setting, 0 for never. */
  readonly idleMinutes: () => number
  /** What it shows, in words; '' while it is hidden. */
  readonly setSummary: (text: string) => void
}

/** The radar with its processes, and the clock that brings it up when nobody is there (4.22). */
export interface RadarScreen extends Pick<IdleWatch, 'touched' | 'passTime' | 'isIdle' | 'dueAt'>, Pick<Radar, 'frame' | 'painted' | 'nextChange'> {
  show(): void
  hide(): void
}

export function createRadarScreen({ system, now, wake, idleMinutes, setSummary }: RadarScreenOptions): RadarScreen {
  const radar = createRadar()
  const idle = createIdleWatch({ minutes: idleMinutes })
  system.onProcesses((processes) => {
    if (!radar.isShown) return
    radar.update(now(), processes)
    setSummary(radar.summary)
    wake()
  })

  return {
    touched: idle.touched,
    passTime: idle.passTime,
    isIdle: idle.isIdle,
    dueAt: idle.dueAt,
    frame: radar.frame,
    painted: radar.painted,
    nextChange: radar.nextChange,
    show() {
      radar.show(now(), idle.since)
      setSummary(radar.summary)
      system.watchProcesses(true)
    },
    hide() {
      radar.hide()
      setSummary('')
      system.watchProcesses(false)
    },
  }
}
