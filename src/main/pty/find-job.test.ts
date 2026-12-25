import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANSWER_LIMIT_MS, createJobFinder } from './find-job'

const terminal = (foreground: number): string => [
  `  100    50   100 ${foreground} Ss   zsh              /bin/zsh -l`,
  `  200   100   200 ${foreground} S+   sleep            sleep 100`,
].join('\n')

describe('APP-11 createJobFinder', () => {
  let asked: string[]
  beforeEach(() => {
    vi.useFakeTimers()
    asked = []
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  const finder = (...answers: readonly (string | Error)[]) => {
    const rest = [...answers]
    return createJobFinder((args) => {
      asked.push(args.join(' '))
      const answer = rest.shift() ?? new Error('asked once too often')
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)
    })
  }

  it('asks about the shell first, and then about its terminal only', async () => {
    expect(await finder('ttys012    100   200\n', terminal(200))(100)).toBe('sleep')
    expect(asked[0]).toMatch(/-p 100$/)
    expect(asked[1]).toMatch(/-t ttys012 /)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('needs one look only while the shell is in the foreground', async () => {
    expect(await finder('ttys012    100   100\n')(100)).toBeNull()
    expect(asked).toHaveLength(1)
  })

  it('finds nothing when the shell is gone, has no terminal, or ps fails', async () => {
    expect(await finder('')(100)).toBeNull()
    expect(await finder('??         100     0\n')(100)).toBeNull()
    expect(await finder(new Error('no ps'))(100)).toBeNull()
    expect(await finder('ttys012    100   200\n', new Error('no ps'))(100)).toBeNull()
  })

  it('finds nothing when no answer comes in time, so that closing never hangs', async () => {
    const found = vi.fn()
    void createJobFinder(() => new Promise(() => undefined))(100).then(found)
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT_MS - 1)
    expect(found).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(found).toHaveBeenCalledWith(null)
  })
})
