import { beforeEach, describe, expect, it } from 'vitest'
import { ChannelKeeper } from './channel-keeper'

const ZSH = '/bin/zsh'
const HOME = '/Users/me'

describe('ChannelKeeper', () => {
  let stored: unknown
  let saves: unknown[]
  let isOn: boolean
  /** Folder in which each shell was started that still runs. */
  let shells: Map<string, string>

  /** The app after a start. */
  const start = (): ChannelKeeper =>
    new ChannelKeeper({
      file: { read: () => stored as Record<string, unknown> | undefined, save: (value) => { stored = structuredClone(value); saves.push(stored) } },
      isOn: () => isOn,
      startedAs: (id) => {
        const folder = shells.get(id)
        return folder === undefined ? null : { shell: ZSH, folder }
      },
    })
  const channel = (number: number, folder: string | null = null, id = `shell ${number}`) => ({ number, id, folder })

  beforeEach(() => {
    stored = undefined
    saves = []
    isOn = true
    shells = new Map([1, 2, 3, 5].map((number) => [`shell ${number}`, HOME]))
  })

  it('APP-17 brings back numbers, shells, folders and the one that was shown', () => {
    start().remember({ open: [channel(1, '/tmp'), channel(3, '/usr'), channel(5)], shown: 3 })
    const next = start()
    expect(next.restored()).toEqual({ open: [1, 3, 5], shown: 3 })
    expect(next.recall(1)).toEqual({ number: 1, shell: ZSH, folder: '/tmp' })
    expect(next.recall(3)).toEqual({ number: 3, shell: ZSH, folder: '/usr' })
    // It has not said where it is: where it was started.
    expect(next.recall(5)).toEqual({ number: 5, shell: ZSH, folder: HOME })
  })

  it('APP-17 the first start ever, a damaged file and the setting give one ordinary channel', () => {
    expect(start().restored()).toBeNull()
    stored = { open: 'damaged' }
    expect(start().restored()).toBeNull()
    stored = { open: [{ number: 2, shell: ZSH, folder: '/tmp' }], shown: 2 }
    isOn = false
    const keeper = start()
    expect(keeper.restored()).toBeNull()
    expect(keeper.recall(2)).toBeNull()
  })

  it('APP-17 a shell comes back once: whoever opens that number later gets an ordinary one', () => {
    stored = { open: [{ number: 2, shell: ZSH, folder: '/tmp' }], shown: 2 }
    const keeper = start()
    // Nobody has been told of it yet.
    expect(keeper.recall(2)).toBeNull()
    keeper.restored()
    expect(keeper.recall(2)).not.toBeNull()
    expect(keeper.recall(2)).toBeNull()
    expect(keeper.recall(3)).toBeNull()
  })

  it('APP-17 nothing comes back once the user has closed everything', () => {
    const keeper = start()
    keeper.remember({ open: [channel(1, '/tmp')], shown: 1 })
    keeper.remember({ open: [], shown: 1 })
    expect(start().restored()).toBeNull()
    expect(stored).toEqual({ open: [], shown: 1 })
  })

  it('APP-17 shells that were killed with the page take nothing along: the page that comes next gets all', () => {
    const keeper = start()
    keeper.remember({ open: [channel(1, '/tmp'), channel(2)], shown: 2 })
    shells.clear()
    keeper.remember({ open: [channel(1, '/usr'), channel(2)], shown: 1 })
    expect(keeper.restored()).toEqual({ open: [1, 2], shown: 2 })
    expect(keeper.recall(1)?.folder).toBe('/tmp')
  })

  it('leaves out a shell that has just ended', () => {
    shells.delete('shell 2')
    start().remember({ open: [channel(1), channel(2)], shown: 2 })
    expect(start().restored()).toEqual({ open: [1], shown: 1 })
  })

  it('APP-17 whoever is on another machine comes back where the shell was on this one', () => {
    const keeper = start()
    keeper.remember({ open: [channel(1, '/tmp')], shown: 1 })
    // ssh: the folder told now means nothing here.
    keeper.remember({ open: [channel(1, null)], shown: 1 })
    start()
    expect(stored).toEqual({ open: [{ number: 1, shell: ZSH, folder: '/tmp' }], shown: 1 })
    // Another shell under the same number knows nothing of it.
    shells.set('other', HOME)
    keeper.remember({ open: [channel(1, null, 'other')], shown: 1 })
    expect(stored).toEqual({ open: [{ number: 1, shell: ZSH, folder: HOME }], shown: 1 })
  })

  it('APP-18 writes only what has changed', () => {
    const keeper = start()
    for (let round = 0; round < 3; round += 1) keeper.remember({ open: [channel(1, '/tmp')], shown: 1 })
    keeper.settingChanged()
    expect(saves).toHaveLength(1)
    // The same as before the restart.
    const next = start()
    next.remember({ open: [channel(1, '/tmp')], shown: 1 })
    expect(saves).toHaveLength(1)
  })

  it('APP-18 turned off, nothing is stored and what was there goes; turned on again, the channels of now are', () => {
    const keeper = start()
    keeper.remember({ open: [channel(1, '/tmp')], shown: 1 })
    isOn = false
    keeper.settingChanged()
    expect(stored).toEqual({ open: [], shown: 1 })
    keeper.remember({ open: [channel(1, '/tmp'), channel(2, '/usr')], shown: 2 })
    expect(stored).toEqual({ open: [], shown: 1 })
    isOn = true
    keeper.settingChanged()
    expect(stored).toEqual({ open: [{ number: 1, shell: ZSH, folder: '/tmp' }, { number: 2, shell: ZSH, folder: '/usr' }], shown: 2 })
  })
})
