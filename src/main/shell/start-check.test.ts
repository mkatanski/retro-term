import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { CHECK_LIMIT_MS, createStartCheck } from './start-check'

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

  it('APP-17 a shell is a file that can be run', async () => {
    const check = createStartCheck()
    for (const path of ['/bin/zsh', at('shell')]) expect(await check('program', path), path).toBe(true)
    for (const path of [at('text'), at('work'), at('nowhere'), 'zsh', '']) expect(await check('program', path), path).toBe(false)
  })

  it('APP-17 a volume that does not answer costs a second, and only the one who asks for it', async () => {
    vi.useFakeTimers()
    try {
      const check = createStartCheck(([, path]) => (path === '/Volumes/gone/x' ? new Promise(() => undefined) : Promise.resolve(true)))
      const answers: unknown[] = []
      void check('folder', '/Volumes/gone/x').then((answer) => answers.push(['gone', answer]))
      void check('folder', '/Users/me').then((answer) => answers.push(['here', answer]))
      await vi.advanceTimersByTimeAsync(CHECK_LIMIT_MS - 1)
      expect(answers).toEqual([['here', true]])
      await vi.advanceTimersByTimeAsync(1)
      expect(answers).toEqual([['here', true], ['gone', false]])
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
