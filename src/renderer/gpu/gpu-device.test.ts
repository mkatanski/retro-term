import { describe, expect, it } from 'vitest'
import { adapterName } from './gpu-device'

describe('PANEL-12 the name of the GPU', () => {
  it.each([
    [{ description: 'Apple M3 Pro', vendor: 'apple', architecture: 'metal-3' }, 'Apple M3 Pro'],
    [{ description: '', vendor: 'apple', architecture: 'metal-3' }, 'apple metal-3'],
    [{ description: '', vendor: 'apple', architecture: '' }, 'apple'],
    [{ description: '', vendor: '', architecture: '' }, ''],
  ])('is what the browser tells: %o', (info, name) => {
    expect(adapterName(info)).toBe(name)
  })
})
