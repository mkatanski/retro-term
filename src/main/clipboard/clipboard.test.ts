import { describe, expect, it } from 'vitest'
import { createMemoryClipboard } from './clipboard'

describe('createMemoryClipboard', () => {
  it('starts empty and gives back the last text', async () => {
    const clipboard = createMemoryClipboard()
    expect(await clipboard.readText()).toBe('')
    await clipboard.writeText('zażółć\n')
    await clipboard.writeText('gęślą\n')
    expect(await clipboard.readText()).toBe('gęślą\n')
  })

  it('shares nothing between two clipboards', async () => {
    await createMemoryClipboard().writeText('x')
    expect(await createMemoryClipboard().readText()).toBe('')
  })
})
