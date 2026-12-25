import { describe, expect, it } from 'vitest'
import { computeLayout, type Circle, type Rect } from '../layout'
import { lampTargets } from './lamp-targets'
import { squareAround } from './lamps'

describe.each([
  { width: 720, height: 520 },
  { width: 1283, height: 861 },
  { width: 2560, height: 700 },
  { width: 760, height: 1400 },
  { width: 3840, height: 2160 },
])('lampTargets at $width x $height (CHAN-08, CTRL-08)', (size) => {
  const layout = computeLayout(size)
  const switches = [layout.channelSwitch, layout.phosphorSwitch]
  const targets = switches.flatMap((rotary) => lampTargets(rotary, layout.scale))
  const apart = (a: Circle, b: Circle): number => Math.hypot(a.cx - b.cx, a.cy - b.cy) - a.radius - b.radius
  const overlaps = (a: Rect, b: Rect): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

  it('are centred on the lamps and large enough to hit', () => {
    const lamps = switches.flatMap((rotary) => rotary.lamps)
    expect(targets).toHaveLength(13)
    targets.forEach((target, index) => {
      expect(target.cx).toBe(lamps[index]?.cx)
      expect(target.cy).toBe(lamps[index]?.cy)
      expect(target.radius * 2).toBeGreaterThanOrEqual(12)
    })
  })

  it('never overlap each other, another control, or the glass', () => {
    targets.forEach((target, index) => {
      for (const other of targets.slice(index + 1)) expect(apart(target, other)).toBeGreaterThan(0)
      for (const other of [...layout.keys, layout.speaker, layout.recess]) expect(overlaps(squareAround(target), other)).toBe(false)
    })
  })

  it('leave the knobs their own faces', () => {
    for (const target of targets) {
      for (const { knob } of switches) expect(apart(target, { ...knob, radius: 0 })).toBeGreaterThan(knob.radius * 0.9)
    }
  })
})
