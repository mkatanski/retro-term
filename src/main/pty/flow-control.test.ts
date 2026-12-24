import { describe, expect, it } from 'vitest'
import { FlowControl, HIGH_WATER_CHARS, LOW_WATER_CHARS } from './flow-control'

function setup() {
  const calls: string[] = []
  const flow = new FlowControl({ pause: () => calls.push('pause'), resume: () => calls.push('resume') })
  return { calls, flow }
}

describe('SHELL-07 FlowControl', () => {
  it('keeps well under the 2 MB limit for unprocessed data', () => {
    expect(HIGH_WATER_CHARS).toBe(512 * 1024)
    expect(LOW_WATER_CHARS).toBe(128 * 1024)
  })

  it('pauses once above the high mark', () => {
    const { calls, flow } = setup()
    flow.received(HIGH_WATER_CHARS)
    expect(calls).toEqual([])
    flow.received(1)
    flow.received(1000)
    expect(calls).toEqual(['pause'])
    expect(flow.paused).toBe(true)
  })

  it('resumes once below the low mark', () => {
    const { calls, flow } = setup()
    flow.received(HIGH_WATER_CHARS + 1)
    flow.acknowledged(HIGH_WATER_CHARS + 1 - LOW_WATER_CHARS)
    expect(calls).toEqual(['pause'])
    flow.acknowledged(1)
    flow.acknowledged(1)
    expect(calls).toEqual(['pause', 'resume'])
    expect(flow.paused).toBe(false)
  })

  it('never counts below zero, so a wrong acknowledgement cannot raise the limit', () => {
    const { calls, flow } = setup()
    flow.received(10)
    flow.acknowledged(1_000_000)
    flow.received(HIGH_WATER_CHARS + 1)
    expect(calls).toEqual(['pause'])
  })
})
