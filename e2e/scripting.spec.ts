import { EVENTS } from '../src/main/scripting/dictionary'
import { all, channel, channelId, property, type } from '../src/main/scripting/testing'
import { passTime } from './support/away'
import { expectLamps, openChannel, startJob } from './support/channels'
import { PROMPT } from './support/app'
import { expect, test } from './support/fixtures'
import { sendEvent, sendEventFromInside } from './support/scripting'

const ON = { settings: { scripting: true } } as const

test('SCRIPT-01 a script learns which channels there are, and what is told about them', async ({ launch }) => {
  const term = await launch(ON)
  await openChannel(term, 2)
  expect(await sendEvent(term, EVENTS.count, { kocl: type('RTch') })).toEqual({ value: 2 })
  expect(await sendEvent(term, EVENTS.get, { '----': property('ID  ', channel(all)) })).toEqual({ value: [1, 2] })
  expect(await sendEvent(term, EVENTS.get, { '----': property('RTsc') })).toEqual({ value: channelId(2) })
  expect(await sendEvent(term, EVENTS.get, { '----': property('RTsh', channel(1)) })).toEqual({ value: false })
  const finish = await startJob(term)
  expect(await sendEvent(term, EVENTS.get, { '----': property('RTbu', channel(all)) })).toEqual({ value: [false, true] })
  await finish()
  await term.waitForPrompt()
  await term.run('cd /tmp')
  await expect.poll(() => sendEvent(term, EVENTS.get, { '----': property('RTfo', channel(2)) })).toEqual({ value: expect.stringMatching(/^(?:\/private)?\/tmp$/) })
})

test('SCRIPT-02 a script opens a channel in a folder', async ({ launch }) => {
  const term = await launch(ON)
  expect(await sendEvent(term, EVENTS.newChannel, { RTfo: '/usr/bin' })).toEqual({ value: channelId(2) })
  await term.expectChannel(2)
  await term.waitForPrompt()
  await term.run('echo in-$PWD')
  await term.waitForText(/^in-\/usr\/bin$/m)
  await expectLamps(term, 'open', 'shown')
  expect(await sendEvent(term, EVENTS.newChannel, { RTfo: '/not/there' })).toEqual({ error: { number: -1728, message: 'There is no folder /not/there.' } })
  await expectLamps(term, 'open', 'shown')
})

test('SCRIPT-02 a script shows a channel that is there', async ({ launch }) => {
  const term = await launch(ON)
  await openChannel(term, 2)
  expect(await sendEvent(term, EVENTS.show, { '----': channel(1) })).toEqual({ value: null })
  await term.expectChannel(1)
  expect(await sendEvent(term, EVENTS.show, { '----': channel(5) })).toEqual({ error: { number: -1728, message: 'There is no channel 5.' } })
  await expectLamps(term, 'shown', 'open')
})

test('SCRIPT-02 RADAR-01 a channel that a script shows, or asks about, is not covered by the radar again', async ({ launch }) => {
  const term = await launch({ settings: { scripting: true, idleMinutes: 3 } })
  await openChannel(term, 2)
  await startJob(term)
  expect(await passTime(term, 181)).toBe('radar')
  // To ask is not to touch.
  expect(await sendEvent(term, EVENTS.count, { kocl: type('RTch') })).toEqual({ value: 2 })
  expect(await passTime(term, 1)).toBe('radar')
  expect(await sendEvent(term, EVENTS.show, { '----': channel(1) })).toEqual({ value: null })
  expect(await passTime(term, 1)).toBe('terminal')
  await term.expectChannel(1)
  expect(await passTime(term, 181)).toBe('radar')
  expect(await sendEvent(term, EVENTS.close, { '----': channel(2) })).toMatchObject({ error: { number: -10_000 } })
  expect(await passTime(term, 1)).toBe('terminal')
  await term.shortcut('Cmd+W')
  await expectLamps(term, 'shown')
})

test('SCRIPT-02 APP-11 a script closes an idle channel, but only the user one in which a program runs', async ({ launch }) => {
  const term = await launch(ON)
  await openChannel(term, 2)
  await openChannel(term, 3)
  expect(await sendEvent(term, EVENTS.close, { '----': channel(3) })).toEqual({ value: null })
  await expectLamps(term, 'open', 'shown')
  await startJob(term)
  await sendEvent(term, EVENTS.show, { '----': channel(1) })
  for (let n = 0; n < 3; n += 1) {
    expect(await sendEvent(term, EVENTS.close, { '----': channel(2) })).toMatchObject({ error: { number: -10_000, message: expect.stringContaining('running in channel 2') } })
  }
  await term.expectChannel(2)
  await expect(term.osd).toHaveText(/IS RUNNING - AGAIN TO CLOSE$/)
  await expectLamps(term, 'open', 'shown')
  await term.shortcut('Cmd+W')
  await expectLamps(term, 'shown')
})

// The bash of macOS tells of a command only when it is over, and ksh tells nothing.
for (const shell of ['/bin/zsh', '/bin/bash', '/bin/ksh']) test(`SCRIPT-03 a script does not close a channel whose ${shell} is at work itself, with no program to be seen`, async ({ launch }) => {
  const profile = `PS1='${PROMPT} '\nset -o emacs\n`
  const term = await launch({ env: { RETRO_TERM_SHELL: undefined }, settings: { scripting: true, shell }, files: { '.bash_profile': profile, '.profile': profile } })
  await openChannel(term, 2)
  await term.waitForPrompt()
  const busy = (): Promise<unknown> => sendEvent(term, EVENTS.get, { '----': property('RTbu', channel(all)) })
  await expect.poll(busy).toEqual({ value: [false, false] })
  await term.start('until [[ -e go ]]; do :; done')
  await expect.poll(busy).toEqual({ value: [false, true] })
  expect(await sendEvent(term, EVENTS.close, { '----': channel(2) })).toMatchObject({ error: { number: -10_000 } })
  await expect(term.osd).toHaveText('A PROGRAM IS RUNNING - AGAIN TO CLOSE')
  await term.writeHome('go', '')
  await expect.poll(busy).toEqual({ value: [false, false] })
  expect(await sendEvent(term, EVENTS.close, { '----': channel(2) })).toEqual({ value: null })
  await expectLamps(term, 'shown')
})

test('SCRIPT-02 a script gives a command of the menu', async ({ launch }) => {
  const term = await launch(ON)
  expect(await sendEvent(term, EVENTS.press, { '----': 'Green' })).toEqual({ value: null })
  await term.expectPhosphor('green')
  expect(await sendEvent(term, EVENTS.press, { '----': 'Full Screen' })).toEqual({ value: null })
  await expect.poll(() => term.app.evaluate(() => globalThis.retroTermMain?.fullScreen.isOn)).toBe(true)
  expect(await sendEvent(term, EVENTS.press, { '----': 'Copy' })).toMatchObject({ error: { number: -10_004 } })
})

test('SCRIPT-03 API-06 no script types into a shell, neither from the clipboard nor with a key', async ({ launch }) => {
  const term = await launch({ settings: { scripting: true, confirmPaste: false, buttons: [{ text: 'echo from-a-key', run: true }, { command: 'paste' }, null, null, null] } })
  await term.page.evaluate(() => window.retroTerm.clipboard.writeText('echo from-the-clipboard\n'))
  for (const name of ['Paste', 'Press Key 1', 'Press Key 2']) {
    expect(await sendEvent(term, EVENTS.press, { '----': name }), name).toEqual({ error: { number: -10_004, message: 'A script cannot type into a channel.' } })
  }
  await term.run('echo after')
  expect(await term.screenText()).not.toMatch(/from-/)
})

test('SCRIPT-03 every event is refused until the user turns it on, and at once when it is turned off', async ({ term }) => {
  const press = { '----': 'Green' }
  expect(await sendEvent(term, EVENTS.press, press)).toMatchObject({ error: { number: -10_004, message: expect.stringMatching(/^AppleScript is off/) } })
  expect(await sendEvent(term, EVENTS.count, { kocl: type('RTch') })).toMatchObject({ error: { number: -10_004 } })
  const turn = (scripting: boolean): Promise<unknown> => term.page.evaluate((on) => window.retroTerm.settings.set({ scripting: on }), scripting)
  await turn(true)
  expect(await sendEvent(term, EVENTS.count, { kocl: type('RTch') })).toEqual({ value: 1 })
  await turn(false)
  expect(await sendEvent(term, EVENTS.press, press)).toMatchObject({ error: { number: -10_004 } })
  await term.expectPhosphor('amber')
})

test('SCRIPT-03 API-06 a program in a channel cannot use it, also when it is on', async ({ launch }) => {
  const term = await launch(ON)
  for (const sender of ['inside', 'runaway', 'submitted'] as const) {
    for (const kind of Object.values(EVENTS)) {
      expect(await sendEventFromInside(term, sender, kind, { '----': channel(1) }), `${sender} ${kind}`)
        .toEqual({ error: { number: -10_004, message: 'Retro-Term answers the scripts of apps, but none of programs that run in it.' } })
    }
  }
})
