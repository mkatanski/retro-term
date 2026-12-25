import type { RetroTermBridge } from '@shared/ipc'
import { createIdleWatch, createRadar, type IdleWatch, type Radar } from '../radar'

export type IdleShow = 'radar' | 'program'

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
  /** Who has the idle screen, if it is on: the radar only runs while it is seen, and a program may be in its place (SCENE-02). */
  tend(who: IdleShow | null): void
}

export function createRadarScreen({ system, now, wake, idleMinutes, setSummary }: RadarScreenOptions): RadarScreen {
  const radar = createRadar()
  const idle = createIdleWatch({ minutes: idleMinutes })
  let tended: IdleShow | null = null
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
    tend(who) {
      if (who === tended) return
      if (who === 'radar') radar.show(now(), idle.since)
      else radar.hide()
      if (who === 'radar' || tended === 'radar') system.watchProcesses(who === 'radar')
      setSummary(who === 'program' ? 'A program has the idle screen' : radar.summary)
      tended = who
    },
  }
}
