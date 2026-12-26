import { describe, expect, it, vi } from 'vitest'
import { createPromptProbe } from './at-prompt'

const modes = (local: string): string => `speed 9600 baud; 24 rows; 80 columns;\nlflags: ${local} echoe -echok\n\t-echoprt\niflags: -istrip icrnl\n`

describe('SCRIPT-03 createPromptProbe', () => {
  it.each([
    ['reads single keys, as a shell does at its prompt', '-icanon isig -echo', true],
    ['reads whole lines, as it does while it carries something out', 'icanon isig echo', false],
  ])('looks at the terminal: it %s', async (_name, local, expected) => {
    const run = vi.fn(() => Promise.resolve(modes(local)))
    expect(await createPromptProbe(run)('/dev/ttys012')).toBe(expected)
    expect(run).toHaveBeenCalledWith('/dev/ttys012')
  })

  it('takes it for work when nobody can say', async () => {
    expect(await createPromptProbe(() => Promise.reject(new Error('no stty')))('/dev/ttys012')).toBe(false)
    expect(await createPromptProbe(() => Promise.resolve(''))('/dev/ttys012')).toBe(false)
  })
})
