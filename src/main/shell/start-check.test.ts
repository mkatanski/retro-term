import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { BEGIN_LIMIT_MS, CHECK_LIMIT_MS, createStartCheck, runTest, type RunTest } from './start-check'

let root: string
const at = (name: string): string => join(root, name)

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'retro-term-start-')))
  for (const folder of ['work', 'żółw & co', 'closed']) mkdirSync(at(folder))
  for (const file of ['shell', 'text']) writeFileSync(at(file), '')
  chmodSync(at('shell'), 0o755)
  chmodSync(at('closed'), 0o600)
  symlinkSync(at('work'), at('link'))
})
afterAll(() => {
  chmodSync(at('closed'), 0o700)
  rmSync(root, { recursive: true, force: true })
})

describe('createStartCheck', () => {
  it('APP-17 a shell can start in a folder that may be entered, and nowhere else', async () => {
    const check = createStartCheck()
    for (const name of ['work', 'żółw & co', 'link']) expect(await check('folder', at(name)), name).toBe(true)
    for (const name of ['nowhere', 'closed', 'text', 'shell']) expect(await check('folder', at(name)), name).toBe(false)
    for (const path of ['', '.', 'work', '-x']) expect(await check('folder', path), path).toBe(false)
  })

  it('APP-17 the process says when it begins to look, or a dead volume would cost ten seconds', async () => {
    const onBegun = vi.fn()
    expect(await runTest('folder', at('nowhere'), onBegun)).toBe(false)
    expect(onBegun).toHaveBeenCalledOnce()
  })

  it('APP-17 a shell is a file that can be run', async () => {
    const check = createStartCheck()
    for (const path of ['/bin/zsh', at('shell')]) expect(await check('program', path), path).toBe(true)
    for (const path of [at('text'), at('work'), at('nowhere'), 'zsh', '']) expect(await check('program', path), path).toBe(false)
  })

  describe('with a clock from outside', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })

    /** Begins after so many milliseconds and answers so many later; null for never. */
    const slow = (begins: number | null, answers: number | null): RunTest => (_kind, _path, onBegun) => new Promise((resolve) => {
      if (begins === null) return
      setTimeout(() => {
        onBegun()
        if (answers !== null) setTimeout(() => { resolve(true) }, answers)
      }, begins)
    })
    /** The answer and when it came. */
    const ask = (run: RunTest): (readonly [boolean, number])[] => {
      const [from, found] = [performance.now(), [] as (readonly [boolean, number])[]]
      void createStartCheck(run)('folder', '/Volumes/work').then((can) => found.push([can, performance.now() - from]))
      return found
    }

    it('APP-17 a volume that does not answer costs a second, and only the one who asks for it', async () => {
      const [gone, here] = [ask(slow(0, null)), ask(slow(0, 5))]
      await vi.advanceTimersByTimeAsync(CHECK_LIMIT_MS + BEGIN_LIMIT_MS)
      expect([gone, here]).toEqual([[[false, CHECK_LIMIT_MS]], [[true, 5]]])
      expect(vi.getTimerCount()).toBe(0)
    })

    it('APP-17 a Mac so busy that a program needs seconds to begin is no reason to lose the folder', async () => {
      const busy = ask(slow(4 * CHECK_LIMIT_MS, 5))
      const busyAndGone = ask(slow(4 * CHECK_LIMIT_MS, null))
      await vi.advanceTimersByTimeAsync(CHECK_LIMIT_MS + BEGIN_LIMIT_MS)
      expect([busy, busyAndGone]).toEqual([[[true, 4 * CHECK_LIMIT_MS + 5]], [[false, 5 * CHECK_LIMIT_MS]]])
    })

    it('APP-17 one that never begins is not waited for without end', async () => {
      const never = ask(slow(null, null))
      await vi.advanceTimersByTimeAsync(BEGIN_LIMIT_MS)
      expect(never).toEqual([[false, BEGIN_LIMIT_MS]])
      expect(vi.getTimerCount()).toBe(0)
    })
  })
})
