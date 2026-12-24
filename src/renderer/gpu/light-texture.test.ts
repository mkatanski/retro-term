import { describe, expect, it } from 'vitest'
import { lightTextureSize } from './light-texture'

describe('lightTextureSize', () => {
  it('is the screen rect in whole device px, and never empty', () => {
    expect(lightTextureSize({ width: 1113.2, height: 614 }, 2)).toEqual({ width: 2226, height: 1228 })
    expect(lightTextureSize({ width: 0.1, height: 0 }, 1)).toEqual({ width: 1, height: 1 })
  })
})
