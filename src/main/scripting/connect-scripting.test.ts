import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IPC } from '@shared/ipc'
import type { ScriptRequest } from '@shared/scripting'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { connectScripting, type Scripting } from './connect-scripting'
import { EVENTS } from './dictionary'
import { FakeAppleEvents } from './fake-apple-events'
import { receiveAppleEvents } from './apple-events'
import { channelId, type } from './testing'

describe('connectScripting', () => {
  let folder: string
  let sent: [string, unknown][]
  let events: FakeAppleEvents
  let scripting: Scripting
  let isOn: boolean

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'retro-term-scripting-'))
    sent = []
    isOn = true
    events = new FakeAppleEvents(receiveAppleEvents(null))
    scripting = connectScripting({
      events,
      settings: { get: () => ({ ...DEFAULT_SETTINGS, scripting: isOn }) },
      about: { name: 'Retro-Term', version: '5.0.0' },
      home: folder,
      send: (channel, payload) => {
        sent.push([channel, payload])
        if (channel !== IPC.scriptRequest) return
        const { ticket } = payload as ScriptRequest
        scripting.answer({ ticket, channels: [{ number: 1, id: null, title: 'zsh', folder: null, isWorking: false, isShown: true }] })
      },
      jobOf: () => Promise.resolve(null),
      terminalOf: () => null,
      onWindowCommand: (command) => { sent.push(['window', command]) },
    })
  })
  afterEach(() => { rmSync(folder, { recursive: true }) })

  it('SCRIPT-01 answers once the page is there', async () => {
    const answer = events.send(EVENTS.count, { kocl: type('RTch') })
    await new Promise((resolve) => { setImmediate(resolve) })
    expect(sent).toEqual([])
    scripting.pageReady()
    await expect(answer).resolves.toEqual({ value: 1 })
    expect(scripting.isThere).toBe(true)
  })

  it('SCRIPT-02 opens a channel only in a folder that is there', async () => {
    scripting.pageReady()
    writeFileSync(join(folder, 'file'), '')
    await expect(events.send(EVENTS.newChannel, { RTfo: '~' })).resolves.toEqual({ value: channelId(1) })
    await expect(events.send(EVENTS.newChannel, { RTfo: '~/file' })).resolves.toMatchObject({ error: { number: -1728 } })
    await expect(events.send(EVENTS.newChannel, { RTfo: '~/nothing' })).resolves.toMatchObject({ error: { number: -1728 } })
    // No shell could start there.
    mkdirSync(join(folder, 'closed'))
    chmodSync(join(folder, 'closed'), 0o600)
    await expect(events.send(EVENTS.newChannel, { RTfo: '~/closed' })).resolves.toMatchObject({ error: { number: -1728 } })
    expect(sent.map(([, payload]) => payload)).toMatchObject([{ deed: { kind: 'new', folder } }])
  })

  it('SCRIPT-02 gives a command to whoever carries it out', async () => {
    await events.send(EVENTS.press, { '----': 'Degauss' })
    await events.send(EVENTS.press, { '----': 'Minimize' })
    expect(sent).toEqual([[IPC.menuCommand, 'degauss'], ['window', 'minimize']])
  })

  it('SCRIPT-03 follows the setting, off by default', async () => {
    expect(DEFAULT_SETTINGS.scripting).toBe(false)
    isOn = false
    await expect(events.send(EVENTS.press, { '----': 'Degauss' })).resolves.toMatchObject({ error: { number: -10_004 } })
    expect(sent).toEqual([])
  })
})
