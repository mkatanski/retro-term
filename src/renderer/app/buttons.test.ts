import type { ButtonAction } from '@shared/buttons'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import type { KeyClaim } from '../contracts/buttons'
import type { ScreenKind } from '../contracts/test-api'
import { createButtonBoard } from './buttons'

function setup(actions: readonly ButtonAction[] = []) {
  const log: string[] = []
  const state = {
    t: 10,
    shown: 'terminal' as ScreenKind,
    findOpen: false,
    fullScreen: false,
    settings: { ...DEFAULT_SETTINGS, buttons: [0, 1, 2, 3, 4].map((index) => actions[index] ?? null) } as Settings,
  }
  const board = createButtonBoard({
    now: () => state.t,
    settings: () => state.settings,
    shown: () => state.shown,
    isFullScreen: () => state.fullScreen,
    find: {
      get isOpen() { return state.findOpen },
      close: () => { log.push('close find') },
    },
    command: (command) => { log.push(`page ${command}`) },
    windowCommand: (command) => { log.push(`window ${command}`) },
    type: (text) => { log.push(`type ${JSON.stringify(text)}`) },
    onChange: () => undefined,
  })
  const click = (number: number): void => {
    board.press(number)
    board.release(number, true)
  }
  const claim = (legend: string, light = 0): KeyClaim => ({
    legend, light, press: () => { log.push(`${legend} down`) }, release: () => { log.push(`${legend} up`) },
  })
  return { log, state, board, click, claim }
}

describe('createButtonBoard', () => {
  it('CTRL-09 carries out a command here or in main, and types a text, with Return when it is to run', () => {
    const { log, click } = setup([{ command: 'channel-new' }, { command: 'full-screen' }, { text: 'git status', run: true }, { text: 'ssh ', run: false }, null])
    for (const number of [1, 2, 3, 4, 5]) click(number)
    expect(log).toEqual(['page channel-new', 'window full-screen', 'type "git status\\r"', 'type "ssh "'])
  })

  it('CTRL-09 does nothing until the key is let go, and nothing at all beside it', () => {
    const { log, board } = setup([{ command: 'radar' }])
    board.press(1)
    expect(log).toEqual([])
    board.release(1, false)
    expect(log).toEqual([])
  })

  it('CTRL-09 a shortcut presses the key for a moment', () => {
    const { log, state, board } = setup([null, { command: 'degauss' }])
    board.strike(2)
    expect(log).toEqual(['page degauss'])
    expect(board.struck(state.t)).toBe(1)
    expect(board.faces(state.t)[1]?.light).toBe(1)
    const up = board.nextChange(state.t)
    expect(up).toBeGreaterThan(state.t)
    expect(up).toBeLessThan(state.t + 0.3)
    expect(board.struck(up)).toBe(-1)
    expect(board.faces(up)[1]?.light).toBe(0)
    expect(board.nextChange(up)).toBe(Number.POSITIVE_INFINITY)
  })

  it('APP-14 APP-15 lights up in a compact monitor, and in full screen', () => {
    const { state, board } = setup([{ command: 'toggle-compact' }, { command: 'full-screen' }])
    const on = (): (boolean | null | undefined)[] => [0, 1].map((index) => board.faces(state.t)[index]?.on)
    expect(on()).toEqual([false, false])
    state.settings = { ...state.settings, compact: true }
    state.fullScreen = true
    expect(on()).toEqual([true, true])
  })

  it('CTRL-09 a switch says whether it is on, and lights its key', () => {
    const { state, board } = setup([{ command: 'radar' }, { command: 'toggle-sound' }, { command: 'phosphor-ice' }, { command: 'find' }, { command: 'channel-new' }])
    const on = (): (boolean | null)[] => board.faces(state.t).map((face) => face.on)
    expect(on()).toEqual([false, false, false, false, null])
    Object.assign(state, { shown: 'radar', findOpen: true, settings: { ...state.settings, sound: true, phosphor: 'ice' } })
    expect(on()).toEqual([true, true, true, true, null])
    expect(board.faces(state.t).map(({ light }) => light)).toEqual([1, 1, 1, 1, 0])
  })

  it('CTRL-09 FIND-03 the lit key of the search closes it', () => {
    const { state, log, click } = setup([{ command: 'find' }])
    click(1)
    state.findOpen = true
    click(1)
    expect(log).toEqual(['page find', 'close find'])
  })

  it('CTRL-10 shows the letters and the name of every key', () => {
    const { state, board } = setup([{ command: 'channel-new' }, { text: 'make test', run: true }])
    expect(board.faces(state.t).map(({ name, legend }) => [name, legend])).toEqual([
      ['New Channel', 'NEW'], ['Runs make test', 'MAKE'], ['Nothing', ''], ['Nothing', ''], ['Nothing', ''],
    ])
  })

  it('API-05 a key claimed by a program goes to it, down and up, wherever it is let go', () => {
    const { log, state, board, click, claim } = setup([{ command: 'radar' }, { command: 'degauss' }])
    board.setClaims(new Map([[1, claim('SCAN', 0.5)]]))
    expect(board.faces(state.t)[0]).toEqual({ name: 'SCAN', legend: 'SCAN', light: 0.5, on: null })
    click(1)
    board.press(1)
    board.release(1, false)
    board.strike(1)
    click(2)
    expect(log).toEqual(['SCAN down', 'SCAN up', 'SCAN down', 'SCAN up', 'SCAN down', 'SCAN up', 'page degauss'])
  })

  it('API-05 A11Y-02 a claimed key without letters still has a name', () => {
    const { state, board, claim } = setup([{ command: 'radar' }])
    board.setClaims(new Map([[1, claim('')]]))
    expect(board.faces(state.t)[0]).toMatchObject({ name: 'Program', legend: '' })
  })

  it('API-05 whoever was told of the press hears of the release, and nobody else', () => {
    const { log, board, claim } = setup([{ command: 'radar' }])
    board.setClaims(new Map([[1, claim('ONE')]]))
    board.press(1)
    board.setClaims(new Map([[1, claim('TWO')]]))
    board.release(1, true)
    board.press(1)
    board.setClaims(new Map())
    board.release(1, true)
    expect(log).toEqual(['ONE down', 'ONE up', 'TWO down', 'TWO up'])
  })

  it('API-05 a program that takes a key while it is held does not hear of a release alone', () => {
    const { log, board, claim } = setup([{ command: 'radar' }])
    board.press(1)
    board.setClaims(new Map([[1, claim('LATE')]]))
    board.release(1, true)
    expect(log).toEqual([])
  })
})
