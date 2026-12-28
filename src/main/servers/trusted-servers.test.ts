import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JsonFile } from '../files/json-file'
import type { Server } from './ssh-server'
import { dayOf, TrustedServers } from './trusted-servers'

const HARBOUR: Server = { user: 'ada', address: 'harbour.example', port: 22 }
const OTHER: Server = { user: 'ada', address: 'far.example', port: 2222 }

let folder: string
let path: string
let today: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'rt-trusted-'))
  path = join(folder, 'trusted-servers.json')
  today = '2026-12-28'
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(folder, { recursive: true, force: true })
})
const open = (): TrustedServers => new TrustedServers({ file: new JsonFile(path, 0o600), today: () => today })
const stored = (): unknown => JSON.parse(readFileSync(path, 'utf8'))

describe('REMOTE-22 the list of trusted servers', () => {
  it('stores user, address, port and day, and nothing else, for the user alone, at once', () => {
    const servers = open()
    expect(existsSync(path)).toBe(false)
    // Whatever else is known about it stays here.
    servers.add({ ...HARBOUR, ...{ doubts: [], game: 'beacon', secret: 'f'.repeat(32) } })
    expect(stored()).toEqual({ servers: [{ user: 'ada', address: 'harbour.example', port: 22, since: '2026-12-28' }] })
    expect(statSync(path).mode & 0o777).toBe(0o600)
    expect(readdirSync(folder)).toEqual(['trusted-servers.json'])
  })

  it('knows them again after a restart, by user, address and port', () => {
    open().add(HARBOUR)
    const again = open()
    expect(again.has(HARBOUR)).toBe(true)
    for (const other of [{ ...HARBOUR, user: 'grace' }, { ...HARBOUR, address: 'harbour.example.com' }, { ...HARBOUR, port: 23 }, { ...HARBOUR, address: 'Harbour.example' }]) expect(again.has(other)).toBe(false)
  })

  it('tells servers apart whose names look alike in the question', () => {
    const servers = open()
    servers.add({ ...HARBOUR, address: 'żaba.example' })
    expect([servers.has({ ...HARBOUR, address: 'żaba.example' }), servers.has({ ...HARBOUR, address: 'łaba.example' })]).toEqual([true, false])
    servers.add({ ...HARBOUR, address: 'łaba.example' })
    expect(servers.list.map(({ name }) => name)).toEqual(['ada@\\u{17c}aba.example', 'ada@\\u{142}aba.example'])
  })

  it('takes the day of the calendar on the wall, also just before midnight', () => {
    expect([dayOf(new Date(2026, 11, 28, 23, 59)), dayOf(new Date(2027, 0, 2, 0, 1))]).toEqual(['2026-12-28', '2027-01-02'])
  })

  it('has a server once, with its first day', () => {
    const servers = open()
    servers.add(HARBOUR)
    today = '2027-01-02'
    servers.add(HARBOUR)
    servers.add(OTHER)
    expect(servers.list).toEqual([{ id: 1, name: 'ada@harbour.example', since: '2026-12-28' }, { id: 2, name: 'ada@far.example:2222', since: '2027-01-02' }])
  })

  it.each([
    ['no JSON', '{"servers": [{"us'], ['no list', '{}'], ['another list', '{"servers": {}}'], ['no object', '[]'],
    ['a server without a user', '{"servers":[{"address":"a","port":22,"since":"2026-12-28"}]}'],
    ['a port that is none', '{"servers":[{"user":"ada","address":"harbour.example","port":"22","since":"2026-12-28"}]}'],
    ['a port beyond all', '{"servers":[{"user":"ada","address":"harbour.example","port":65536,"since":"2026-12-28"}]}'],
    ['a day that is none', '{"servers":[{"user":"ada","address":"harbour.example","port":22,"since":"today"}]}'],
    ['an empty name', '{"servers":[{"user":"","address":"harbour.example","port":22,"since":"2026-12-28"}]}'],
    ['something beside the list', '{"servers":[{"user":"ada","address":"harbour.example","port":22,"since":"2026-12-28"}],"version":2}'],
    ['something that does not belong there', '{"servers":[{"user":"ada","address":"harbour.example","port":22,"since":"2026-12-28","secret":"x"}]}'],
    ['the same server twice, of which one would be left', '{"servers":[{"user":"ada","address":"harbour.example","port":22,"since":"2026-12-28"},{"user":"ada","address":"harbour.example","port":22,"since":"2026-12-29"}]}'],
    ['one good server and one bad', '{"servers":[{"user":"ada","address":"harbour.example","port":22,"since":"2026-12-28"},{"user":"ada"}]}'],
  ])('trusts nobody when the file is damaged: %s', (_, content) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    writeFileSync(path, content)
    const servers = open()
    expect([servers.list, servers.has(HARBOUR)]).toEqual([[], false])
    servers.add(OTHER)
    expect(open().list.map(({ name }) => name)).toEqual(['ada@far.example:2222'])
  })
})

describe('REMOTE-25 taking servers off the list', () => {
  it('one, or all, at once and for good', () => {
    const servers = open()
    servers.add(HARBOUR)
    servers.add(OTHER)
    servers.add({ ...OTHER, port: 24 })
    servers.forget(1)
    expect([servers.has(HARBOUR), servers.has(OTHER), open().has(HARBOUR)]).toEqual([false, true, false])
    servers.forget('all')
    expect([servers.list, stored()]).toEqual([[], { servers: [] }])
  })

  it('a number that is none takes nothing away, and none is given out twice', () => {
    const servers = open()
    servers.add(HARBOUR)
    servers.forget(1)
    servers.add(OTHER)
    servers.forget(1)
    servers.forget(7)
    expect(servers.list.map(({ id }) => id)).toEqual([2])
  })

  it('tells who listens what has gone, when it has', () => {
    const servers = open()
    const heard: unknown[] = []
    servers.onChange((gone) => { heard.push([gone, servers.list.length]) })
    servers.add(HARBOUR)
    servers.add(HARBOUR)
    servers.forget(9)
    servers.forget(1)
    servers.forget('all')
    expect(heard).toEqual([[[], 1], [[HARBOUR], 0]])
  })

  it('a server that was taken off while the disk cannot be written to is not trusted again either', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    let isFull = false
    const file = { read: () => undefined, write: () => !isFull, remove: vi.fn() }
    const servers = new TrustedServers({ file, today: () => today })
    servers.add(HARBOUR)
    expect(file.remove).not.toHaveBeenCalled()
    isFull = true
    servers.forget(1)
    // A list that says too much is worse than none.
    expect(file.remove).toHaveBeenCalledOnce()
    expect(servers.has(HARBOUR)).toBe(false)
    expect(warn).toHaveBeenCalled()
  })
})
