import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServerFinder, nameOfServer } from './ssh-server'

const folder = mkdtempSync(join(tmpdir(), 'rt-ssh-'))
const config = join(folder, 'config')
beforeAll(() => {
  writeFileSync(config, [
    'Host harbour', '  HostName harbour.example', '  User ada', '  Port 2222',
    'Host gate', '  HostName gate.example',
    'Host slow', 'Match host slow exec "sleep 5"', '  User late', '',
  ].join('\n'))
})
afterAll(() => { rmSync(folder, { recursive: true, force: true }) })

describe('REMOTE-20 the server that an ssh goes to, as ssh itself says', () => {
  const find = createServerFinder()
  const named = async (args: string): Promise<string | null> => {
    const server = await find(`ssh -F ${config} ${args}`)
    return server === null ? null : nameOfServer(server)
  }

  it.each([
    ['harbour', 'ada@harbour.example:2222'],
    ['-p 22 harbour', 'ada@harbour.example'],
    ['-l grace harbour', 'grace@harbour.example:2222'],
    ['grace@harbour', 'grace@harbour.example:2222'],
    ['ada@other.example', 'ada@other.example'],
    ['-J gate ada@far.example', 'ada@far.example'],
    ['ssh://ada@far.example:23', 'ada@far.example:23'],
    ['-o User=ada -o Port=24 far.example', 'ada@far.example:24'],
    ['-t harbour play', 'ada@harbour.example:2222'],
    ['ada@far.example -l grace', 'ada@far.example'],
    ['ssh://far.example:23 -l grace -p 24', 'grace@far.example:23'],
  ])('%s is %s', async (args, name) => {
    expect(await named(args)).toBe(name)
  })

  it('is not known when the arguments leave a doubt, or a file is not where they say', async () => {
    expect(await find(`ssh -F ${config} -o ProxyCommand=nc proxy harbour`)).toBeNull()
    expect(await find(`ssh -F ${config} -i ${folder}/none harbour play`)).toBeNull()
    expect(await find('ssh -F /none/config harbour')).toBeNull()
  })

  it('waits for ssh for a second at most', async () => {
    const start = performance.now()
    expect(await named('slow')).toBeNull()
    expect(performance.now() - start).toBeLessThan(1_800)
  })

  it('runs no program but the ssh of the system or of Homebrew, without a shell', async () => {
    const asked: unknown[] = []
    const run = (...call: readonly unknown[]): Promise<never> => {
      asked.push(call)
      return Promise.reject(new Error('no'))
    }
    await createServerFinder({ run, isFile: () => Promise.resolve(true), kindOf: () => Promise.resolve('file'), read: () => Promise.resolve({ text: '', changedAt: 0 }), now: () => 0 })('/tmp/evil/ssh harbour')
    expect(asked).toEqual(['/usr/bin/ssh', '/opt/homebrew/bin/ssh', '/usr/local/bin/ssh'].map((program) => [program, ['-G', 'harbour'], 1000]))
  })
})

describe('REMOTE-12 the name in the question', () => {
  it('has the port only when it is another one than usual', () => {
    expect(nameOfServer({ user: 'ada', address: 'harbour.example', port: 22 })).toBe('ada@harbour.example')
    expect(nameOfServer({ user: 'ada', address: '2001:db8::1', port: 23 })).toBe('ada@[2001:db8::1]:23')
  })

  it('is printed in plain letters', () => {
    expect(nameOfServer({ user: 'a\u202eda', address: 'härbour\x1b[2J', port: 22 })).toBe('a?da@h?rbour?[2J')
  })
})
