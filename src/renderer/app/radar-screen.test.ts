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
    radar.show()
    expect(log).toContain('watch')
    radar.hide()
    expect(log.at(-1)).toBe('rest')
    log.length = 0
    tell([NODE])
    expect(log).toEqual([])
  })

  it('RADAR-06 says what it shows, and nothing when it is hidden', () => {
    const { radar, log, tell } = setup()
    radar.show()
    tell([NODE])
    expect(log.at(-2)).toContain('node')
    radar.hide()
    expect(log).toContain('says ""')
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
