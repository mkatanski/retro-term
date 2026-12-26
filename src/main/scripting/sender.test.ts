import { describe, expect, it } from 'vitest'
import type { ProcessOrigin } from '../native/native-addon'
import { isFromOutside } from './sender'

const APP = 500
const LAUNCHD = 1
const TERMINAL = '/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal'
/** This app, started by the Finder. */
const OURS: ProcessOrigin = { responsible: APP, group: 50, parents: [APP, LAUNCHD], program: '/Applications/Retro-Term.app/Contents/MacOS/Retro-Term' }
/** osascript in the shell of another terminal. */
const OTHER: ProcessOrigin = { responsible: 700, group: 70, parents: [703, 702, 700, LAUNCHD], program: TERMINAL }

/** Such a program, as both notes of macOS about the sender describe it. */
const isLetIn = (origin: Partial<ProcessOrigin>, ours = OURS): boolean => {
  const sender = { ...OTHER, ...origin }
  return isFromOutside({ senders: [sender, sender], ours }, APP)
}

describe('SCRIPT-03 API-06 whom an event comes from', () => {
  it('SCRIPT-03 lets in a program of another app, and that app itself', () => {
    expect(isLetIn({})).toBe(true)
    expect(isLetIn({ parents: [700, LAUNCHD] })).toBe(true)
  })

  it('SCRIPT-03 refuses what this app is responsible for, also when nothing else tells', () => {
    expect(isLetIn({ responsible: APP })).toBe(false)
  })

  it('SCRIPT-03 refuses a program in a channel that has made macOS hold itself responsible', () => {
    expect(isLetIn({ responsible: 503, group: 50, parents: [503, 502, APP, LAUNCHD] })).toBe(false)
    expect(isLetIn({ responsible: 503, parents: [503, 502, APP, LAUNCHD] })).toBe(false)
  })

  it('SCRIPT-03 refuses one that has left its parents as well, since launchd did not start it', () => {
    expect(isLetIn({ responsible: 503, group: 50, parents: [503, LAUNCHD] })).toBe(false)
    expect(isLetIn({ responsible: 503, group: 50, parents: [503, -1] })).toBe(false)
  })

  it('SCRIPT-03 refuses one whose parent has ended, which may be a channel of an earlier run', () => {
    expect(isLetIn({ parents: [703, 702, -1] })).toBe(false)
  })

  it('SCRIPT-03 refuses one that sends in the name of another', () => {
    const inside: ProcessOrigin = { ...OURS, parents: [503, 502, APP, LAUNCHD] }
    expect(isFromOutside({ senders: [OTHER, inside], ours: OURS }, APP)).toBe(false)
    expect(isFromOutside({ senders: [inside, OTHER], ours: OURS }, APP)).toBe(false)
  })

  it('SCRIPT-03 refuses the terminal that has started this app, since its programs cannot be told from ours', () => {
    const ours: ProcessOrigin = { ...OTHER, parents: [APP, 702, 700, LAUNCHD] }
    expect(isLetIn({}, ours)).toBe(false)
    expect(isLetIn({ responsible: 703, group: 71 }, ours)).toBe(false)
  })

  it.each([
    ['osascript in Terminal', TERMINAL, [703, 702, 700, LAUNCHD]],
    ['Script Editor', '/System/Applications/Utilities/Script Editor.app/Contents/MacOS/Script Editor', [700, LAUNCHD]],
    ['Shortcuts', '/System/Applications/Shortcuts.app/Contents/MacOS/Shortcuts', [700, LAUNCHD]],
    ['a script that was saved as an app', '/Users/someone/Applications/Morning.app/Contents/MacOS/applet', [700, LAUNCHD]],
    ['an app within another', '/Applications/One.app/Contents/Library/Two.app/Contents/MacOS/Two', [700, LAUNCHD]],
  ])('SCRIPT-03 lets in %s', (_, program, parents) => {
    expect(isLetIn({ program, parents })).toBe(true)
  })

  it.each([
    ['osascript', '/usr/bin/osascript'],
    ['a shell', '/bin/zsh'],
    ['a tool in the folder of a program in a channel', '/Users/someone/osascript'],
    ['a tool that an app brings along', '/Applications/One.app/Contents/Resources/tool'],
    ['a service', '/System/Library/PrivateFrameworks/One.framework/XPCServices/Two.xpc/Contents/MacOS/Two'],
    ['a folder that is only called like an app', '/Users/someone/One.app/osascript'],
    ['a tool below the program of an app', '/Applications/One.app/Contents/MacOS/bin/tool'],
    ['a path that is not from the root', 'One.app/Contents/MacOS/One'],
    ['a path that cannot be read', ''],
  ])('SCRIPT-03 refuses what launchd has started when it is %s, since a program in a channel can have it do so', (_, program) => {
    // Its own group, its own parents and its own responsibility: nothing else tells.
    expect(isLetIn({ responsible: 900, group: 90, parents: [900, LAUNCHD], program })).toBe(false)
  })

  it('SCRIPT-03 refuses when anything cannot be found out', () => {
    for (const responsible of [-1, 0, Number.NaN]) expect(isLetIn({ responsible })).toBe(false)
    for (const group of [0, -1, Number.NaN]) expect(isLetIn({ group })).toBe(false)
    for (const parents of [[], [-1], [LAUNCHD], [703], [703, 702], [703, -1, LAUNCHD], [703, 0, LAUNCHD]]) expect(isLetIn({ parents }), String(parents)).toBe(false)
    expect(isFromOutside({ senders: [], ours: OURS }, APP)).toBe(false)
    expect(isFromOutside({ senders: [OTHER], ours: { ...OURS, responsible: -1 } }, APP)).toBe(false)
    expect(isFromOutside({ senders: [OTHER], ours: { ...OURS, group: 0 } }, APP)).toBe(false)
  })
})
