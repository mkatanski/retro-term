import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isFromOutside } from '../scripting/sender'
import { createSharedPictureReader } from '../shared-memory/read-shared-picture'
import { loadNativeAddon, type NativeAddon } from './native-addon'

const root = join(import.meta.dirname, '../../..')
const hasCompiler = spawnSync('xcode-select', ['-p']).status === 0

describe('SCRIPT-01 IMG-12 the native addon', () => {
  it('is missed by nobody when it was not built', () => {
    expect(loadNativeAddon('/nowhere/retro-term.node')).toBeNull()
  })
})

describe.skipIf(!hasCompiler)('IMG-12 the native addon, compiled', () => {
  let folder: string
  let addon: NativeAddon
  const name = `/retro-${process.pid}`
  const share = (size: number, as = name): void => { execFileSync(join(folder, 'share'), [as], { input: 'x'.repeat(size) }) }

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'retro-term-native-'))
    const file = join(folder, 'retro-term.node')
    execFileSync(process.execPath, [join(root, 'scripts/build-native.mjs'), file])
    for (const helper of ['share', 'leave']) execFileSync('clang', [join(root, `native/testing/${helper}.c`), '-o', join(folder, helper)])
    const loaded = loadNativeAddon(file)
    if (loaded === null) throw new Error('It was built but does not load')
    addon = loaded
  }, 60_000)

  afterAll(() => {
    addon.unlinkSharedMemory(name)
    rmSync(folder, { recursive: true, force: true })
  })

  it('has the code for both architectures', () => {
    expect(execFileSync('lipo', ['-archs', join(folder, 'retro-term.node')], { encoding: 'utf8' }).trim().split(' ').sort()).toEqual(['arm64', 'x86_64'])
  })

  it('reads a shared memory object in whole pages, and takes it away', () => {
    share(5_000)
    const bytes = addon.readSharedMemory(name, 1_000_000)
    expect(bytes?.length).toBeGreaterThanOrEqual(5_000)
    expect(bytes?.subarray(0, 5_000).every((byte) => byte === 'x'.charCodeAt(0))).toBe(true)
    expect(addon.unlinkSharedMemory(name)).toBe(true)
    expect(addon.readSharedMemory(name, 1_000_000)).toBeNull()
    expect(addon.unlinkSharedMemory(name)).toBe(false)
  })

  it('gives a picture to the reader of pictures, once, and leaves the memory of others alone', async () => {
    const read = createSharedPictureReader({ isOn: () => true, memory: addon, now: () => 0, wait: () => Promise.resolve() })
    share(5_000)
    expect(await read({ path: name, offset: 0, size: 5_000, isRaw: true })).toBeNull()
    expect(addon.unlinkSharedMemory(name)).toBe(true)
    const request = { path: `/icat-${process.pid}`, offset: 0, size: 5_000, isRaw: true }
    share(5_000, request.path)
    expect((await read(request))?.length).toBe(5_000)
    expect(await read(request)).toBeNull()
  })

  it('reads none that is larger than allowed', () => {
    share(100_000)
    expect(addon.readSharedMemory(name, 50_000)).toBeNull()
    expect(addon.unlinkSharedMemory(name)).toBe(true)
  })

  it.each(['', '/', `/${'x'.repeat(40)}`, `/${'x'.repeat(4_000)}`, '/a\0b', '/not/there'])('answers a name that cannot be one like one that is not there: %j', (bad) => {
    expect(addon.readSharedMemory(bad, 1_000)).toBeNull()
    expect(addon.unlinkSharedMemory(bad)).toBe(false)
  })

  describe('REMOTE-21 how a process was started', () => {
    const script = 'process.stdout.write("on"); setInterval(() => undefined, 1000)'

    it('tells its file and each argument as it was given, whatever is in it, and nothing of its environment', async () => {
      const args = ['-e', script, 'x ada@harbour.example', '', 'zażółć', 'two\nlines', '-oUser=a\\ b']
      const before = Date.now()
      const child = spawn(process.execPath, args, { argv0: 'ssh ada@harbour.example', env: { SECRET: 'not told' }, stdio: ['ignore', 'pipe', 'ignore'] })
      await once(child.stdout, 'data')
      const start = addon.startedAs(child.pid ?? 0)
      child.kill('SIGKILL')
      expect(start).toEqual({ program: process.execPath, args, at: expect.any(Number) as number })
      // Closer than `ps`, which only knows the second.
      expect(start?.at).toBeGreaterThanOrEqual(before - 1)
      expect(start?.at).toBeLessThanOrEqual(Date.now())
    })

    it('says nothing when it was called by an empty name: then nobody can tell where the arguments begin, and the environment would pass for one', async () => {
      const child = spawn('/bin/bash', ['-c', `exec -a '' '${process.execPath}' -e '${script}' last`], { env: { SECRET: 'not told' }, stdio: ['ignore', 'pipe', 'ignore'] })
      await once(child.stdout, 'data')
      const start = addon.startedAs(child.pid ?? 0)
      child.kill('SIGKILL')
      expect(start).toBeNull()
    })

    it('finds the arguments behind a path of any length', async () => {
      for (let length = 1; length <= 9; length += 1) {
        const program = join(folder, 'n'.repeat(length))
        symlinkSync(process.execPath, program)
        const child = spawn(program, ['-e', script, 'last'], { stdio: ['ignore', 'pipe', 'ignore'] })
        await once(child.stdout, 'data')
        const start = addon.startedAs(child.pid ?? 0)
        child.kill('SIGKILL')
        expect(start, String(length)).toMatchObject({ program, args: ['-e', script, 'last'] })
      }
    })

    it('says nothing of a process that is gone, that is none, or that belongs to somebody else', () => {
      const { pid } = spawnSync('/usr/bin/true')
      for (const other of [pid, 0, -1, Number.NaN, 1]) expect(addon.startedAs(other), String(other)).toBeNull()
    })
  })

  describe('SCRIPT-03 where a process comes from', () => {
    const started: number[] = []
    const helper = (): string => realpathSync(join(folder, 'leave'))
    afterAll(() => { for (const pid of started) process.kill(pid) })
    /** The id that the helper writes; it lives on for some seconds. */
    const start = async (how: string): Promise<number> => {
      const { stdout } = spawn(join(folder, 'leave'), [how], { stdio: ['ignore', 'pipe', 'ignore'] })
      const [written] = await once(stdout, 'data') as [Buffer]
      const pid = Number(written.toString())
      started.push(pid)
      return pid
    }

    it('SCRIPT-03 follows this process up to launchd', () => {
      const { responsible, group, parents } = addon.originOf(process.pid)
      expect(parents.slice(0, 2)).toEqual([process.pid, process.ppid])
      expect(parents.length).toBeLessThanOrEqual(64)
      expect(responsible).toBeGreaterThan(0)
      expect(group).toBeGreaterThan(0)
    })

    it('SCRIPT-03 knows a child again, also when macOS holds the child itself responsible', async () => {
      const ours = addon.originOf(process.pid)
      const child = await start('stay')
      expect(addon.originOf(child)).toEqual({ ...ours, parents: [child, ...ours.parents] })
      const disclaimed = await start('disclaim')
      expect(addon.originOf(disclaimed)).toEqual({ responsible: disclaimed, group: ours.group, parents: [disclaimed, ...ours.parents], program: helper() })
    })

    it('SCRIPT-03 is not taken in by one that has also left its parents: its group stays, and launchd has not started it', async () => {
      const pid = await start('leave')
      expect(addon.originOf(pid)).toEqual({ responsible: pid, group: addon.originOf(process.pid).group, parents: [pid, -1], program: helper() })
    })

    it('SCRIPT-03 tells a tool that launchd has started from an app', () => {
      const processes = execFileSync('/bin/ps', ['-xo', 'pid=,ppid=,comm='], { encoding: 'utf8' }).split('\n').map((row) => /^ *(\d+) +(\d+) (.*)$/.exec(row))
      // Both run wherever somebody is logged in at the screen.
      for (const [program, isApp] of [['/usr/sbin/distnoted', false], ['/System/Library/CoreServices/Dock.app/Contents/MacOS/Dock', true]] as const) {
        const pid = Number(processes.find((found) => found?.[3] === program && found[2] === '1')?.[1])
        if (Number.isNaN(pid)) continue
        const origin = addon.originOf(pid)
        expect(origin).toMatchObject({ responsible: pid, parents: [pid, 1], program })
        const ours = { responsible: process.pid, group: addon.originOf(process.pid).group, parents: [process.pid, 1], program: '' }
        expect(isFromOutside({ senders: [origin, origin], ours }), program).toBe(isApp)
      }
    })

    it('SCRIPT-03 says of no process, or one that is gone, that it is not known', () => {
      const { pid } = spawnSync('/usr/bin/true')
      for (const gone of [pid, 0, -1, Number.NaN]) expect(addon.originOf(gone)).toEqual({ responsible: -1, group: 0, parents: [-1], program: '' })
    })
  })
})
