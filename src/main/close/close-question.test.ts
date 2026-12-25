import { describe, expect, it } from 'vitest'
import { closeQuestion } from './close-question'

describe('APP-11 closeQuestion', () => {
  it('names the job', () => {
    expect(closeQuestion(['sleep'])).toBe('sleep is still running and ends with it.')
  })

  it('names each program once', () => {
    expect(closeQuestion(['sleep', 'vim', 'sleep'])).toBe('sleep and vim are still running and end with it.')
    expect(closeQuestion(['ssh', 'ssh'])).toBe('ssh is still running and ends with it.')
  })

  it('names five at most', () => {
    expect(closeQuestion(['a', 'b', 'c', 'd', 'e'])).toBe('a, b, c, d and e are still running and end with it.')
    expect(closeQuestion(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toBe('a, b, c, d and 3 more are still running and end with it.')
  })
})
