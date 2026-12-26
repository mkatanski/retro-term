import type { PopUpContext } from '@shared/ipc'
import { beforeEach, describe, expect, it } from 'vitest'
import type { FoundFile } from '../look-up/file-finder'
import { RecordingLookUp } from '../look-up/recording-look-up'
import { createPointerMenu } from './pointer-menu'
import { RecordingPopUp } from './recording-pop-up'

const NOTES: FoundFile = { path: '/tmp/notes.txt', name: 'notes.txt' }
const FILES = { session: 'one', folder: '/tmp', names: ['notes.txt'] }
const DEFINE = 'Look Up "notes"'
const PREVIEW = 'Quick Look "notes.txt"'

let popUp: RecordingPopUp
let lookUp: RecordingLookUp
let log: string[]
let timers: { readonly ms: number; readonly run: () => void }[]
let found: () => Promise<FoundFile | null>
let isThere: boolean
let open: (context: Partial<PopUpContext>) => Promise<void>

beforeEach(() => {
  popUp = new RecordingPopUp()
  lookUp = new RecordingLookUp()
  log = []
  timers = []
  found = () => Promise.resolve(NOTES)
  isThere = true
  const show = createPointerMenu({
    popUp, lookUp,
    findFile: (files, link) => {
      log.push(`find ${files.names.join()} ${link}`)
      return found()
    },
    isStillThere: () => Promise.resolve(isThere),
    actions: { onCommand: (command) => { log.push(command) }, openLink: () => undefined, copyText: () => undefined },
    onClosed: () => { log.push('closed') },
    after: (ms, run) => { timers.push({ ms, run }) },
  })
  open = (context) => show({ hasSelection: false, link: null, ...context })
})

describe('createPointerMenu', () => {
  it('APP-16 names a file only when there is one', async () => {
    await open({ files: FILES })
    expect(popUp.labels[0]).toBe(PREVIEW)
    found = () => Promise.resolve(null)
    await open({ files: FILES })
    expect(popUp.labels[0]).toBe('Copy')
    expect(log).toEqual(['find notes.txt null', 'find notes.txt null'])
  })

  it('APP-16 looks for none when the page has named none', async () => {
    await open({ word: 'notes' })
    expect(popUp.labels[0]).toBe(DEFINE)
    expect(log).toEqual([])
  })

  it('APP-16 looks up nothing by itself, only what the user chooses', async () => {
    await open({ word: 'notes', files: FILES })
    expect(lookUp.calls).toEqual([])
    popUp.choose(DEFINE)
    popUp.choose(PREVIEW)
    await Promise.resolve()
    expect(lookUp.calls).toEqual(['define notes', 'preview /tmp/notes.txt as notes.txt'])
  })

  it('APP-16 shows no file that has gone while the menu was open', async () => {
    await open({ files: FILES })
    isThere = false
    popUp.choose(PREVIEW)
    await Promise.resolve()
    expect(lookUp.calls).toEqual([])
  })

  it('APP-16 tells the page when the menu is gone, and with a word only once macOS has read that', async () => {
    await open({ word: 'notes' })
    popUp.close()
    expect(log).toEqual(['closed'])
    await open({ word: 'notes' })
    popUp.choose(DEFINE)
    expect(log).toEqual(['closed'])
    expect(timers.map(({ ms }) => ms)).toEqual([500])
    timers[0]?.run()
    expect(log).toEqual(['closed', 'closed'])
    await open({ word: 'notes' })
    popUp.choose('Paste')
    expect(log).toEqual(['closed', 'closed', 'paste', 'closed'])
  })

  it('APP-16 of two menus that were asked for only the second opens', async () => {
    let answer: (file: FoundFile | null) => void = () => undefined
    found = () => new Promise((resolve) => { answer = resolve })
    const first = open({ files: FILES })
    await open({ word: 'second' })
    answer(NOTES)
    await first
    expect(popUp.shown).toBe(1)
    expect(popUp.labels[0]).toBe('Look Up "second"')
  })
})
