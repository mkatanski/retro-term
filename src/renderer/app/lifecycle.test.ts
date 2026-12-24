import { describe, expect, it } from 'vitest'
import { createLifecycle, type AppState } from './lifecycle'

const COLLAPSE = 0.6

function setup() {
  let time = 0
  let timers: { readonly at: number; readonly run: () => void }[] = []
  let dyingSince: number | null = null
  const log: string[] = []
  const states: AppState[] = []
  const lifecycle = createLifecycle({
    now: () => time,
    later: (run, seconds) => {
      const timer = { at: time + seconds, run }
      timers.push(timer)
      return () => { timers = timers.filter((other) => other !== timer) }
    },
    tube: {
      powerOn: () => { log.push('on') },
      powerOff: () => { dyingSince = time; log.push('off') },
      isOff: (t) => dyingSince !== null && t - dyingSince >= COLLAPSE,
    },
    onState: (state) => { states.push(state) },
    close: () => { log.push(`close at ${time.toFixed(1)}`) },
  })
  const advance = (seconds: number): void => {
    for (const end = time + seconds; time < end - 1e-9;) {
      time += 0.01
      const due = timers.filter((timer) => timer.at <= time)
      timers = timers.filter((timer) => timer.at > time)
      due.forEach((timer) => { timer.run() })
    }
  }
  return { lifecycle, log, states, advance }
}

describe('createLifecycle', () => {
  it('starts dark, and runs as soon as it has power when there is no boot sequence', () => {
    const { lifecycle, log, states } = setup()
    expect(lifecycle.state).toBe('booting')
    lifecycle.powerOn(0)
    expect(log).toEqual(['on'])
    expect(states).toEqual(['running'])
  })

  it('FX-01 shows the boot sequence for its length', () => {
    const { lifecycle, states, advance } = setup()
    lifecycle.powerOn(1.8)
    advance(1.7)
    expect(lifecycle.state).toBe('booting')
    advance(0.2)
    expect(states).toEqual(['running'])
  })

  it('FX-01 any key ends the boot sequence at once, and only once', () => {
    const { lifecycle, states, advance } = setup()
    lifecycle.powerOn(1.8)
    advance(0.3)
    lifecycle.keyPressed()
    expect(lifecycle.state).toBe('running')
    lifecycle.keyPressed()
    advance(3)
    expect(states).toEqual(['running'])
  })

  it('FX-01 a key pressed before the tube has power skips the sequence too', () => {
    const { lifecycle } = setup()
    lifecycle.keyPressed()
    lifecycle.powerOn(1.8)
    expect(lifecycle.state).toBe('running')
  })

  it('FX-05 leaves the last output on screen for a moment, collapses the picture, then closes, all within a second', () => {
    const { lifecycle, log, states, advance } = setup()
    lifecycle.powerOn(0)
    lifecycle.shellEnded('close')
    expect(lifecycle.state).toBe('running')
    advance(2)
    expect(states).toEqual(['running', 'powering-off'])
    expect(log.slice(0, 2)).toEqual(['on', 'off'])
    expect(log).toHaveLength(3)
    expect(log[2]).toMatch(/^close at 0\.[78]$/)
  })

  it('SHELL-06 waits for a key when the shell has failed, then powers off', () => {
    const { lifecycle, log, advance } = setup()
    lifecycle.powerOn(1.8)
    lifecycle.shellEnded('wait')
    expect(lifecycle.state).toBe('running')
    expect(lifecycle.hasFailed).toBe(true)
    advance(60)
    expect(log).toEqual(['on'])
    lifecycle.keyPressed()
    advance(2)
    expect(lifecycle.state).toBe('powering-off')
    expect(log.at(-1)).toMatch(/^close/)
  })

  it('SHELL-06 a shell that fails before the tube has power gets no boot sequence either', () => {
    const { lifecycle } = setup()
    lifecycle.shellEnded('wait')
    lifecycle.powerOn(1.8)
    expect(lifecycle.state).toBe('running')
  })

  it('keys change nothing while the tube goes out', () => {
    const { lifecycle, log, advance } = setup()
    lifecycle.powerOn(0)
    lifecycle.shellEnded('close')
    advance(0.3)
    lifecycle.keyPressed()
    advance(3)
    expect(log.filter((entry) => entry.startsWith('close'))).toHaveLength(1)
  })
})
