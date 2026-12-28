import { Program, readDoor, type Door, type Reply } from './support/api'
import { openChannel, showChannel } from './support/channels'
import { expect, test } from './support/fixtures'
import type { Terminal } from './support/terminal'

// The whole way: a program outside of the app, the socket, main, and the monitor on the page.

const hello = async (door: Door): Promise<{ readonly program: Program; readonly welcome: Reply }> => {
  const program = new Program(door)
  const welcome = await program.reply(program.call('hello', { token: door.token, name: 'game' }))
  return { program, welcome }
}
const events = (program: Program, method: string): Reply[] => program.replies.filter((reply) => reply.method === method)
const expectAmber = async (term: Terminal): Promise<void> => {
  await term.expectPhosphor('amber')
  expect(await term.stats()).toMatchObject({ held: [], scenes: [] })
}

test('API-04 a program takes the monitor over, hears of its keys, and a crash gives all of it back', async ({ term }) => {
  const { program, welcome } = await hello(await readDoor(term))
  const { cols, rows } = (await term.stats()).metrics
  expect(welcome.result).toMatchObject({ channel: 1, shown: true, cols, rows, values: { phosphor: 'amber', load: null } })
  const before = await term.settings()

  program.call('monitor.set', { phosphor: 'green', brightness: 0.3 })
  program.call('lamps.set', { fault: 1 })
  program.call('keys.set', { 1: { legend: 'SCAN', light: 1 } })
  const shown = await program.reply(program.call('scene.show', { id: 'hud', elements: [{ type: 'dot', at: [5, 5] }] }))
  expect(shown.error).toBeUndefined()
  await term.expectPhosphor('green')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
  await expect(term.key(1)).toHaveAccessibleName('Key 1: SCAN')
  expect((await term.stats()).scenes).toMatchObject([{ id: 'hud', place: 'terminal', elements: 1 }])
  await term.key(1).click()
  await expect.poll(() => events(program, 'key')).toMatchObject([{ params: { key: 1, action: 'press' } }, { params: { key: 1, action: 'release' } }])
  expect((await program.reply(program.call('scene.update', { id: 'other' }))).error?.message).toBe('There is no scene "other"')

  program.socket.destroy()
  await expectAmber(term)
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
  await expect(term.key(1)).not.toHaveAccessibleName('Key 1: SCAN')
  expect(await term.settings()).toEqual(before)
})

test('API-05 a program has its own channel and no other', async ({ term }) => {
  const door = await readDoor(term)
  await openChannel(term, 2)
  const { program, welcome } = await hello(door)
  expect(welcome.result).toMatchObject({ channel: 1, shown: false })
  await program.reply(program.call('monitor.set', { phosphor: 'green' }))
  await expectAmber(term)
  await showChannel(term, 1)
  await term.expectPhosphor('green')
  await expect.poll(() => events(program, 'shown')).toMatchObject([{ params: { shown: true } }])
  program.socket.destroy()
  await expectAmber(term)
})

test('API-08 a scene with more than there is room for is refused and changes nothing', async ({ term }) => {
  const { program } = await hello(await readDoor(term))
  const sonar = (id: string): object => ({ type: 'sonar', id, center: [5, 5], radius: 4, echoes: Array.from({ length: 512 }, (_, index) => ({ id: `e${index}`, bearing: index / 2, distance: 0.5 })) })
  const names = ['a', 'b', 'c', 'd']
  for (const name of names) {
    const shown = await program.reply(program.call(name === 'a' ? 'scene.show' : 'scene.update', { id: 'busy', [name === 'a' ? 'elements' : 'set']: [sonar(name)] }))
    expect(shown.error).toBeUndefined()
  }
  const refused = await program.reply(program.call('scene.update', { id: 'busy', set: [sonar('e')] }))
  expect(refused.error?.message).toBe('A scene has at most 2048 echoes in all its sonars')
  expect((await term.stats()).scenes).toMatchObject([{ id: 'busy', place: 'terminal', elements: 4 }])
  program.socket.destroy()
  await expectAmber(term)
})
