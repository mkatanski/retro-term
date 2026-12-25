import type { SonarEcho } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createPlot, type Plot } from './plot'

const echo = (id: string, bearing: number, more: Partial<SonarEcho> = {}): SonarEcho => ({ id, bearing, distance: 0.5, size: 0.5, light: 0.5, label: '', ...more })
const TURNING = { since: 0, sweep: 4 }
const seen = ({ blips }: Plot): string[] => blips.map(({ echo: { id } }) => id)

describe('SCENE-04 the echoes on a scope', () => {
  it('come on when the beam strikes them', () => {
    const plot = createPlot()
    plot.update(0, [echo('east', 90), echo('west', 270)])
    plot.sweep(0.9, TURNING)
    expect(seen(plot)).toEqual([])
    plot.sweep(1.1, TURNING)
    expect(seen(plot)).toEqual(['east'])
    expect(plot.blips[0]?.struckAt).toBeCloseTo(1, 9)
    plot.sweep(3.1, TURNING)
    expect(seen(plot)).toEqual(['east', 'west'])
  })

  it('stay where they are until the beam comes round', () => {
    const plot = createPlot()
    plot.update(0, [echo('a', 90, { distance: 0.2 })])
    plot.sweep(1.5, TURNING)
    plot.update(2, [echo('a', 100, { distance: 0.9 })])
    plot.sweep(4.9, TURNING)
    expect(plot.blips[0]?.echo.distance).toBe(0.2)
    plot.sweep(5.2, TURNING)
    expect(plot.blips[0]?.echo.distance).toBe(0.9)
  })

  it('fade from the moment they are gone, and go when the beam finds nothing there', () => {
    const plot = createPlot()
    plot.update(0, [echo('a', 90), echo('b', 350)])
    plot.sweep(1.5, TURNING)
    plot.update(2, [])
    expect(plot.blips.map(({ echo: { id }, goneAt }) => [id, goneAt])).toEqual([['a', 2]])
    plot.sweep(5.1, TURNING)
    expect(seen(plot)).toEqual([])
  })

  it('change all at once where there is no beam, and only when something has changed', () => {
    const plot = createPlot()
    plot.update(0, [echo('a', 90, { label: 'A' }), echo('b', 270)])
    plot.redraw(1)
    expect(seen(plot)).toEqual(['a', 'b'])
    const { blips, labelVersion } = plot
    plot.redraw(2)
    expect(plot.blips).toBe(blips)
    expect(plot.labelVersion).toBe(labelVersion)
  })

  it('ask for new labels only when an echo with one is struck', () => {
    const plot = createPlot()
    plot.update(0, [echo('a', 90, { label: 'A' }), echo('b', 270)])
    const before = plot.labelVersion
    plot.sweep(2, TURNING)
    const after = plot.labelVersion
    expect(after).toBeGreaterThan(before)
    plot.sweep(3.5, TURNING)
    expect(plot.labelVersion).toBe(after)
  })

  it('NFR-09 do not pile up when a program gives them new names all the time', () => {
    const plot = createPlot()
    for (let index = 0; index < 100; index += 1) {
      const t = index / 100
      plot.update(t, Array.from({ length: 200 }, (_, at) => echo(`${index}:${at}`, t * 90)))
      plot.sweep(t + 0.005, TURNING)
    }
    expect(plot.blips.length).toBeLessThanOrEqual(200 + 512)
    expect(seen(plot)).toContain('99:199')
  })
})
