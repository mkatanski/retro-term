import type { Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { hintsOf } from './hints'
import { statusOf } from './status'
import { keyInput, pageKey, Player } from './testing'

const SERVERS = [{ id: 1, name: 'ada@harbour.example', since: '2026-12-28' }, { id: 2, name: 'grace@far.example:2222', since: '2027-01-02' }, { id: 7, name: 'ada@far.example', since: '2027-01-03' }]
const FACTS = { version: '', electron: '', chrome: '', gpu: '', shell: '', openChannels: 1, runningChannels: 1, calling: [], startedAt: 0, terminal: { cols: 80, rows: 24 }, notice: '' }
const status = (player: Player): string => statusOf(player.state, { facts: FACTS, dropDown: 'off', uptime: 0 }, player.t)
const hints = (player: Player): string[] => hintsOf(player.state).map(({ key, does }) => `${key} ${does}`)

const onServers = (servers = SERVERS, settings: Partial<Settings> = {}): Player =>
  new Player(settings).send({ type: 'servers', servers }).press(pageKey('programs')).send({ type: 'focus', row: 'trusted-servers' })
const forgotten = (player: Player): unknown[] => player.effects.flatMap((effect) => (effect.type === 'forget' ? [effect.server] : []))
const marked = (player: Player): number | undefined => player.state.picker?.marked

describe('REMOTE-25 the trusted servers, by keyboard', () => {
  it('says what trust means, and how one comes there when there is none', () => {
    expect(status(onServers())).toBe('All programs on these servers may work the monitor.')
    const empty = onServers([])
    expect([status(empty), hints(empty)]).toEqual(['ALWAYS, the answer to a question, puts one here.', ['/ find', 'ESC close']])
    expect(empty.press('Enter', 'Space', 'KeyR').state.picker).toBeNull()
  })

  it('opens the list, asks about the marked one, and takes it off after Return', () => {
    const player = onServers().press('Enter', 'ArrowDown')
    expect([marked(player), status(player), hints(player)]).toEqual([1, 'No program on this server asks. RETURN takes it off.', ['RETURN take off', 'A-Z go to', 'ESC leave it']])
    player.press('Enter')
    expect([player.state.picker?.asking, status(player)]).toMatchObject([{ server: 2, choice: 'remove' }, 'A light that comes from there goes out at once.'])
    expect(forgotten(player)).toEqual([])
    player.press('Enter')
    expect([forgotten(player), player.message, player.patches]).toEqual([[2], 'grace@far.example:2222 has to ask again.', []])
    // The list stays open for the next one, and the mark where it was.
    player.send({ type: 'servers', servers: SERVERS.filter(({ id }) => id !== 2) })
    expect([marked(player), player.state.picker?.asking]).toEqual([1, null])
    expect(forgotten(player.press('Delete', 'Enter'))).toEqual([2, 7])
  })

  it('never moves the mark onto ALL OF THEM by itself: the same two keys again take off one more', () => {
    const player = onServers().press('Enter', 'ArrowDown', 'ArrowDown', 'Enter', 'Enter')
    player.send({ type: 'servers', servers: SERVERS.slice(0, 2) }).press('Enter', 'Enter')
    expect([forgotten(player), marked(player)]).toEqual([[7, 2], 1])
    player.send({ type: 'servers', servers: SERVERS.slice(0, 1) })
    expect(marked(player)).toBe(0)
  })

  it('all of them at the end of the list, or with R, and only by the other button than the one with the focus', () => {
    expect(forgotten(onServers().press('Enter', 'End', 'Enter', 'Enter'))).toEqual([])
    expect(forgotten(onServers().press('Enter', 'End', 'Enter', 'ArrowRight', 'Enter'))).toEqual(['all'])
    const player = onServers()
    expect(hints(player)).toContain('R back to NONE')
    player.press('KeyR')
    expect([player.state.picker?.asking, forgotten(player)]).toMatchObject([{ server: 'all', choice: 'keep' }, []])
    player.press('ArrowLeft', 'Enter')
    expect([forgotten(player), player.state.picker, player.message]).toEqual([['all'], null, 'All of them have to ask again.'])
  })

  it('keeps it with Esc, with the other button, and when nobody has let go of the key yet', () => {
    const player = onServers().press('Enter', 'Enter')
    player.press('ArrowRight', 'Enter')
    expect([forgotten(player), player.state.picker?.asking]).toEqual([[], null])
    player.press('Enter', 'Escape')
    expect([forgotten(player), player.state.picker?.asking, marked(player)]).toEqual([[], null, 0])
    player.press('Enter').send({ type: 'key', key: keyInput('Enter', true) }).send({ type: 'key', key: keyInput('Enter') })
    expect([forgotten(player), player.state.picker?.asking === null]).toEqual([[], false])
  })

  it('takes nothing back: undo is for settings', () => {
    const player = onServers().press('Enter', 'Enter', 'Enter', 'Escape', 'KeyU')
    expect([player.message, player.effects.map(({ type }) => type)]).toEqual(['Nothing to undo.', ['forget']])
  })

  it('a question about one that has gone meanwhile goes, too, and an empty list closes', () => {
    const player = onServers().press('Enter', 'Enter')
    player.send({ type: 'servers', servers: SERVERS.slice(1) })
    expect([player.state.picker?.asking, marked(player)]).toEqual([null, 0])
    player.send({ type: 'servers', servers: [] })
    expect(player.state.picker).toBeNull()
  })
})

describe('REMOTE-25 the trusted servers, by mouse', () => {
  it('a click opens, a click on an entry asks, and a click on the button takes it off', () => {
    const player = onServers().send({ type: 'activate', row: 'trusted-servers' }).send({ type: 'mark', index: 2 }).wait(1).send({ type: 'choose', index: 2 })
    // The second half of a double click.
    player.send({ type: 'button', button: 'remove' })
    expect(forgotten(player)).toEqual([])
    player.wait(1).send({ type: 'choose', index: 0 }).send({ type: 'mark', index: 0 }).send({ type: 'button', button: 'remove' })
    expect(forgotten(player)).toEqual([7])
  })

  it('a click beside the question takes nothing off', () => {
    const player = onServers().send({ type: 'activate', row: 'trusted-servers' }).send({ type: 'choose', index: 0 }).wait(1).send({ type: 'focus', row: 'api' })
    expect([forgotten(player), player.state.picker, player.focus]).toEqual([[], null, 'api'])
  })
})

describe('REMOTE-25 FACTORY SETTINGS', () => {
  const restore = (player: Player): Player => player.press(pageKey('service'), 'End', 'Enter', 'ArrowRight', 'Enter')

  it('takes all of them off, says so, and U does not bring them back', () => {
    const player = restore(onServers(SERVERS, { glow: 0.1 }))
    expect([player.effects.map(({ type }) => type), forgotten(player), player.message]).toEqual([['set', 'forget'], ['all'], 'Restored. U brings your settings back, not the servers.'])
    player.send({ type: 'servers', servers: [] }).press('KeyU')
    expect([player.settings.glow, forgotten(player)]).toEqual([0.1, ['all']])
  })

  it('is there also when they are all that differs, and leaves alone who keeps theirs', () => {
    const player = restore(onServers())
    expect([forgotten(player), player.patches, player.message]).toEqual([['all'], [], 'Nobody is trusted now.'])
    expect(forgotten(onServers().press(pageKey('service'), 'End', 'Enter', 'Enter'))).toEqual([])
    const none = onServers([]).press(pageKey('service'), 'End')
    expect(status(none)).toBe('Nothing differs from the factory.')
  })
})
