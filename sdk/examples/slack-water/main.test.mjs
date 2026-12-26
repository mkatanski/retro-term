import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, posix, sep } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { HELP } from './text/help.mjs'

// Starts Node, which takes a while on a busy machine.
vi.setConfig({ testTimeout: 60_000 })

const FOLDER = import.meta.dirname
const run = (...options) => spawnSync(process.execPath, [join(FOLDER, 'main.mjs'), ...options], { encoding: 'utf8', input: 'K 270\r' })
/** The files of the game itself, such as `text/page.mjs`. */
const files = readdirSync(FOLDER, { recursive: true }).map((name) => name.split(sep).join('/'))
  .filter((name) => name.endsWith('.mjs') && !name.endsWith('.test.mjs') && !name.startsWith('testing/'))
const read = (name) => readFileSync(join(FOLDER, name), 'utf8')
const isMonitor = (name) => name.startsWith('monitor/')
/** The client of Retro-Term, as `importsOf` names it. */
const CLIENT = '../../retro-term.mjs'
/** What a file imports: its own files as they stand in `files`, everything else by its name. */
const importsOf = (name) => [...read(name).matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)]
  .map(([, from]) => (from.startsWith('.') ? posix.join(dirname(name), from) : from))

const lines = (name) => read(name).trimEnd().split('\n')

describe('SW-14 options', () => {
  it('--help explains the game, also without a terminal', () => {
    const { status, stdout, stderr } = run('--help')
    expect([status, stderr]).toEqual([0, ''])
    for (const line of HELP) expect(stdout).toContain(line)
    for (const option of ['--seed', '--calm', '--help']) expect(stdout).toContain(option)
    expect(stdout).not.toContain('*')
    expect(stdout).not.toContain('\x1b')
    for (const line of stdout.split('\n')) expect(line.length).toBeLessThanOrEqual(80)
  })

  it.each([[['--sed', '4']], [['--seed', 'x']], [['--seed', '-4']], [['--seed']], [['harbour']]])('says in one line what is wrong with %j', (options) => {
    const { status, stdout, stderr } = run(...options)
    expect([status, stdout]).toEqual([1, ''])
    expect(stderr).toMatch(/^[^\n]+--help[^\n]*\n$/)
  })
})

describe('SW-34 without a terminal', () => {
  it('says so in one line and ends with code 1', () => {
    const { status, stdout, stderr } = run()
    expect([status, stdout]).toEqual([1, ''])
    expect(stderr).toMatch(/^[^\n]*needs a terminal[^\n]*\n$/)
  })
})

describe('SW-50 one folder knows of Retro-Term', () => {
  it('is the only one that imports the client, and only main.mjs imports it', () => {
    expect(files.filter((name) => importsOf(name).includes(CLIENT))).toEqual(['monitor/connect.mjs'])
    expect(files.filter((name) => !isMonitor(name) && importsOf(name).some(isMonitor))).toEqual(['main.mjs'])
    expect(importsOf('main.mjs').filter(isMonitor)).toEqual(['monitor/monitor.mjs'])
    // Nor does the rest know its variables.
    for (const name of files.filter((one) => !isMonitor(one))) expect(read(name)).not.toMatch(/RETRO_TERM/)
  })

  it('has one small file for each question, which stands in its first line, and at most 400 lines', () => {
    const parts = files.filter(isMonitor)
    for (const name of parts) expect(read(name)).toMatch(/^\/\/ [^\n]+\?/)
    expect(parts.reduce((sum, name) => sum + lines(name).length, 0)).toBeLessThanOrEqual(400)
    const guide = readFileSync(join(FOLDER, 'README.md'), 'utf8')
    for (const name of parts) expect(guide).toContain(`\`${name}\``)
  })
})

describe('SW-51 what it needs', () => {
  it('imports only its own files, the client, and two modules of Node that touch neither files nor the network', () => {
    const others = files.flatMap(importsOf).filter((from) => !files.includes(from))
    expect(new Set(others)).toEqual(new Set([CLIENT, 'node:readline', 'node:util']))
    // The client needs nothing either. Its socket is a file on this Mac, not the network.
    expect(importsOf(CLIENT).filter((from) => !from.startsWith('node:'))).toEqual([])
    expect(read(CLIENT)).toContain('createConnection(env.RETRO_TERM_SOCKET)')
    for (const name of files) expect(read(name)).not.toMatch(/\bfetch\(|WebSocket|getBuiltinModule|require\(/)
  })
})

describe('SW-52 it can be read in one evening', () => {
  it('has a guide that names every folder, and nothing that is not there', () => {
    const guide = readFileSync(join(FOLDER, 'README.md'), 'utf8')
    for (const part of new Set(files.map((name) => name.replace(/\/.*/, '/')))) expect(guide).toContain(`\`${part}\``)
    const named = [...guide.matchAll(/(?:`|node |\()((?:[a-z.]+\/)*[a-z]+\.mjs)/g)].map(([, name]) => name)
    expect(named.length).toBeGreaterThan(10)
    expect(named.filter((name) => !existsSync(join(FOLDER, name)))).toEqual([])
  })

  it('has at most 1400 lines without tests, the lines of the radio and monitor/, and no file that is longer than 180', () => {
    const counted = files.filter((name) => name !== 'radio/voices.mjs')
    expect(counted.filter((name) => lines(name).length > 180)).toEqual([])
    expect(counted.filter((name) => !isMonitor(name)).reduce((sum, name) => sum + lines(name).length, 0)).toBeLessThanOrEqual(1400)
    // Not by way of longer ones.
    const long = files.flatMap((name) => lines(name).filter((line) => line.length > 160).map((line) => `${name}: ${line}`))
    expect(long).toEqual([])
  })

  it('says at the top of each file what it is for', () => {
    expect(files.filter((name) => !/^(#!.*\n)?\/\/ [A-Z]/.test(read(name)))).toEqual([])
  })

  it('has folders that know only what lies beneath them, so that each can be read by itself', () => {
    const MAY_KNOW = {
      harbour: ['harbour'],
      radio: ['harbour', 'radio'],
      text: ['harbour', 'text'],
      monitor: ['harbour', 'monitor'],
      'game.mjs': ['harbour', 'radio'],
      'options.mjs': ['text'],
      'main.mjs': ['game.mjs', 'monitor', 'options.mjs', 'text'],
    }
    const partOf = (name) => name.split('/')[0]
    expect(new Set(files.map(partOf))).toEqual(new Set(Object.keys(MAY_KNOW)))
    const wrong = files.flatMap((name) => importsOf(name).filter((from) => files.includes(from) && !MAY_KNOW[partOf(name)].includes(partOf(from))).map((from) => `${name} knows ${from}`))
    expect(wrong).toEqual([])
  })
})
