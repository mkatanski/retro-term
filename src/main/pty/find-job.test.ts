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

  it('finds nothing when the shell is gone or has no terminal', async () => {
    expect(await finder('')(100)).toBeNull()
    expect(await finder('??         100     0\n')(100)).toBeNull()
  })

  it('SCRIPT-03 never calls it no job when ps fails: a script would close the channel', async () => {
    await expect(finder(new Error('no ps'))(100)).rejects.toThrow('no ps')
    await expect(finder('ttys012    100   200\n', new Error('no ps'))(100)).rejects.toThrow('no ps')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('gives up when no answer comes in time, so that closing never hangs', async () => {
    const failed = vi.fn()
    createJobFinder(() => new Promise(() => undefined))(100).catch(failed)
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT_MS - 1)
    expect(failed).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(failed).toHaveBeenCalledOnce()
  })
})
