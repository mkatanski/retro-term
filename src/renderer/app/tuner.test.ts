import { describe, expect, it } from 'vitest'
import type { Channel } from '../channels'
import { createTuner } from './tuner'

function setup({ free = true, open = 8, calls = true, boots = false } = {}) {
  const log: string[] = []
  const keys = { t: 0, isRepeating: false }
  const tuner = createTuner({
    bank: {
      shown: { number: 3 } as Channel,
      open: Array.from({ length: open }, (_, index) => ({ number: index + 1 }) as Channel),
      openNew: () => {
        log.push('open')
        return free
      },
      show: (number) => { log.push(`show ${number}`) },
      step: (direction) => { log.push(`step ${direction}`) },
      showCalling: () => {
        log.push('answer')
        return calls
      },
      close: (number) => { log.push(`close ${number}`) },
    },
    screens: { uncover: () => { log.push('uncover') } },
    skipBoot: () => { if (boots) log.push('skip boot') },
    now: () => keys.t,
    isRepeating: () => keys.isRepeating,
    onFull: () => { log.push('full') },
  })
  return { tuner, log, keys }
}

describe('createTuner', () => {
  it('CHAN-03 whoever turns to a channel sees it, whatever covered the terminal', () => {
    const { tuner, log } = setup()
    tuner.show(5)
    tuner.step(-1, 'press')
    tuner.openNew()
    tuner.close()
    expect(log).toEqual(['uncover', 'show 5', 'uncover', 'step -1', 'uncover', 'open', 'uncover', 'close 3'])
  })

  it('FX-01 CHAN-03 ends the boot sequence, whether the menu or the switch on the chassis asks', () => {
    const { tuner, log } = setup({ boots: true })
    tuner.show(2)
    tuner.step(1, 'turn')
    tuner.openNew()
    tuner.close()
    expect(log).toEqual([
      'skip boot', 'uncover', 'show 2', 'skip boot', 'uncover', 'step 1', 'skip boot', 'uncover', 'open', 'skip boot', 'uncover', 'close 3',
    ])
  })

  it('CHAN-02 says when all channels are in use', () => {
    const { tuner, log } = setup({ free: false })
    tuner.openNew()
    expect(log.at(-1)).toBe('full')
  })

  it('CHAN-02 says nothing of the kind when the monitor is going dark', () => {
    const { tuner, log } = setup({ free: false, open: 1 })
    tuner.openNew()
    expect(log).toEqual(['uncover', 'open'])
  })

  it('CALL-04 leaves everything as it is when nobody calls', () => {
    const some = setup()
    some.tuner.answer()
    expect(some.log).toEqual(['answer', 'uncover'])
    const none = setup({ calls: false })
    none.tuner.answer()
    expect(none.log).toEqual(['answer'])
  })

  it('NFR-08 a held key turns the switch at most 3 times a second', () => {
    const { tuner, log, keys } = setup()
    tuner.step(1, 'press')
    keys.isRepeating = true
    for (let index = 0; index < 30; index += 1) {
      keys.t += 1 / 30
      tuner.step(1, 'press')
    }
    expect(log.filter((entry) => entry === 'step 1').length).toBeLessThanOrEqual(4)
  })

  it('NFR-08 a wheel, a flick or a drag turns it at most 3 times a second, in both directions together', () => {
    const { tuner, log, keys } = setup()
    for (let index = 0; index < 40; index += 1) {
      tuner.step(index % 2 === 0 ? 1 : -1, 'turn')
      keys.t += 1 / 20
    }
    const steps = log.filter((entry) => entry.startsWith('step')).length
    expect(steps).toBeGreaterThanOrEqual(5)
    expect(steps).toBeLessThanOrEqual(6)
  })

  it('CHAN-04 clicks on the switch are not slowed down', () => {
    const { tuner, log } = setup()
    for (let click = 0; click < 5; click += 1) tuner.step(1, 'press')
    expect(log.filter((entry) => entry === 'step 1')).toHaveLength(5)
  })
})
