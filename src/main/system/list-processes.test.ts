import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { listProcesses } from './list-processes'

describe('listProcesses', () => {
  const cleanUp: (() => void)[] = []
  afterEach(() => {
    for (const step of cleanUp.splice(0)) step()
  })

  it('RADAR-02 finds real processes by the name of their program, without arguments', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'retro-term-ps-'))
    cleanUp.push(() => { rmSync(dir, { recursive: true }) })
    const start = async (program: string, argv0 = program): Promise<number | undefined> => {
      // A copy in another place keeps its signature, so macOS runs it.
      copyFileSync('/bin/sleep', program)
      const child = spawn(program, ['31.4159'], { argv0, stdio: 'ignore' })
      cleanUp.unshift(() => { child.kill('SIGKILL') })
      await new Promise((resolve) => child.once('spawn', resolve))
      return child.pid
    }
    const bundle = join(dir, 'żółw z ogonkiem ą.app')
    mkdirSync(bundle)
    const turtle = await start(join(bundle, 'żółw z ogonkiem ą'))
    const server = join(dir, 'a-very-long-server')
    const boastful = await start(server, `${server} 27.1828`)

    const list = await listProcesses(new AbortController().signal)
    const found = list.find(({ pid }) => pid === turtle)
    expect(found).toMatchObject({ parent: process.pid, name: 'żółw z ogonkiem ą' })
    expect(found?.memory).toBeGreaterThan(0)
    expect(list.find(({ pid }) => pid === boastful)?.name).toBe('a-very-long-serv')
    expect(JSON.stringify(list)).not.toMatch(/31\.4159|27\.1828/)
    expect(list.some(({ name, parent }) => name === 'ps' && parent === process.pid)).toBe(false)
  })

  it('RADAR-04 can be stopped', async () => {
    const controller = new AbortController()
    const list = listProcesses(controller.signal)
    controller.abort()
    await expect(list).rejects.toThrow()
  })
})
