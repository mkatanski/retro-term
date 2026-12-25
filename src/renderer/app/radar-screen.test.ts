import type { ProcessInfo } from '@shared/ipc'
import { describe, expect, it } from 'vitest'
import { createRadarScreen } from './radar-screen'

const NODE: ProcessInfo = { pid: 7, parent: 1, name: 'node', cpu: 87, memory: 1e8 }

function setup() {
  const log: string[] = []
  const clock = { t: 100 }
  let tell: (processes: readonly ProcessInfo[]) => void = () => undefined
  const radar = createRadarScreen({
    system: {
      watchProcesses: (on) => { log.push(on ? 'watch' : 'rest') },
      onProcesses: (listener) => {
        tell = listener
        return () => undefined
      },
    },
    now: () => clock.t,
    wake: () => { log.push('wake') },
    idleMinutes: () => 5,
    setSummary: (text) => { log.push(`says "${text}"`) },
  })
  return { radar, log, clock, tell: (processes: readonly ProcessInfo[]) => { tell(processes) } }
}

describe('createRadarScreen', () => {
  it('RADAR-04 has processes listed only while it is shown', () => {
    const { radar, log, tell } = setup()
    tell([NODE])
    expect(log).toEqual([])
    radar.tend('radar')
    expect(log).toContain('watch')
    radar.tend(null)
    expect(log).toContain('rest')
    log.length = 0
    tell([NODE])
    expect(log).toEqual([])
  })

  it('RADAR-06 says what it shows, and nothing when it is hidden', () => {
    const { radar, log, tell } = setup()
    radar.tend('radar')
    tell([NODE])
    expect(log.at(-2)).toContain('node')
    radar.tend(null)
    expect(log).toContain('says ""')
  })

  it('SCENE-02 rests while a program has the idle screen, and takes over when it goes', () => {
    const { radar, log } = setup()
    radar.tend('program')
    expect(log).toEqual(['says "A program has the idle screen"'])
    log.length = 0
    radar.tend('radar')
    radar.tend('radar')
    expect(log.filter((entry) => entry === 'watch')).toHaveLength(1)
    radar.tend('program')
    radar.tend(null)
    expect(log.slice(-3)).toEqual(['rest', 'says "A program has the idle screen"', 'says ""'])
  })

  it('RADAR-01 is due after the minutes of the setting', () => {
    const { radar } = setup()
    radar.touched(100)
    expect(radar.isIdle(399)).toBe(false)
    expect(radar.dueAt(100)).toBe(400)
    radar.passTime(300)
    expect(radar.isIdle(100)).toBe(true)
  })
})
