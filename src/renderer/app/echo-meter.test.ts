import { describe, expect, it } from 'vitest'
import { createEchoMeter } from './echo-meter'

describe('createEchoMeter', () => {
  it('NFR-01 measures from the arrival of output to the frame that shows it', () => {
    const meter = createEchoMeter()
    meter.arrived(100)
    meter.frame(103, true)
    meter.parsed()
    meter.frame(108, true)
    expect(meter.values).toEqual([8])
  })

  it('output that arrives before the frame belongs to the same measurement', () => {
    const meter = createEchoMeter()
    meter.arrived(100)
    meter.parsed()
    meter.arrived(104)
    meter.frame(106, true)
    meter.frame(110, true)
    expect(meter.values).toEqual([6])
  })

  it('output that changes nothing visible is not measured', () => {
    const meter = createEchoMeter()
    meter.arrived(100)
    meter.parsed()
    meter.frame(101, false)
    meter.frame(900, true)
    expect(meter.values).toEqual([])
  })
})
