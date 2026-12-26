import { describe, expect, it } from 'vitest'
import { packLight, unpackLight } from './packed-light'

describe('light in 32 bits', () => {
  it('keeps every channel to a five hundredth of the strongest one, far brighter than white, too', () => {
    for (const light of [[0, 0, 0], [1, 1, 1], [1, 0.5, 0.001], [0.02, 0.013, 0.0001], [0.774, 0.31, 0], [11.7, 3, 0.4], [0.9999, 0.9999, 0]] as const) {
      const back = unpackLight(packLight(light))
      const strongest = Math.max(...light)
      light.forEach((channel, index) => { expect(Math.abs((back[index] ?? -1) - channel)).toBeLessThanOrEqual(strongest / 500) })
    }
  })

  it('is one unsigned number, and 0 is dark', () => {
    expect(packLight([0, 0, 0])).toBe(0)
    const packed = packLight([65408, 1, 0])
    expect(packed).toBe(packed >>> 0)
    expect(Math.round(packLight([1e9, 0, 0]))).toBe(packLight([1e9, 0, 0]))
  })
})
