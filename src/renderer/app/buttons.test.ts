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
    listOpen: false,
    fullScreen: false,
    secureByHand: false,
    settings: { ...DEFAULT_SETTINGS, buttons: [0, 1, 2, 3, 4].map((index) => actions[index] ?? null) } as Settings,
  }
  const board = createButtonBoard({
    now: () => state.t,
    settings: () => state.settings,
    shown: () => state.shown,
    isFullScreen: () => state.fullScreen,
    isSecureByHand: () => state.secureByHand,
    find: {
      get mode() { return state.findOpen ? 'field' as const : null },
      close: () => { log.push('close find') },
    },
    palette: { get isOpen() { return state.listOpen } },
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

  it('SEC-03 is lit for as long as secure keyboard entry is on by hand', () => {
    const { log, state, board, click } = setup([{ command: 'secure-input' }])
    expect(board.faces(state.t)[0]).toMatchObject({ on: false, light: 0 })
    click(1)
    expect(log).toEqual(['page secure-input'])
    state.secureByHand = true
    expect(board.faces(state.t)[0]).toMatchObject({ on: true, light: 1 })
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

  it('PAL-01 the key of the list is lit while that is open, and closes it as its shortcut does', () => {
    const { state, log, board, click } = setup([{ command: 'palette' }])
    expect(board.faces(state.t)[0]).toMatchObject({ legend: 'LIST', light: 0, on: false })
    state.listOpen = true
    expect(board.faces(state.t)[0]).toMatchObject({ light: 1, on: true })
    click(1)
    expect(log).toEqual(['page palette'])
  })

  it('PAL-03 knows which key does nothing', () => {
    const { board, claim } = setup([{ command: 'radar' }, null])
    expect([1, 2].map(board.isIdle)).toEqual([false, true])
    board.setClaims(new Map([[2, claim('SCAN')]]))
    expect(board.isIdle(2)).toBe(false)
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

  it('REMOTE-10 keys that answer the monitor go before those of a program and of the user, and give them back', () => {
    const { log, board, click, claim } = setup([{ command: 'channel-new' }, { command: 'find' }, { command: 'radar' }])
    board.setClaims(new Map([[1, claim('SCAN')]]))
    const answer = (legend: string, name: string): KeyClaim => ({ legend, name, light: 1, press: () => undefined, release: (clicked) => { log.push(`${name} ${clicked}`) } })
    board.setQuestion(new Map([[1, answer('ONCE', 'Once')], [2, answer('', 'Nothing')], [3, answer('NO', 'No')]]))
    expect(board.faces(10).map(({ name, legend }) => [name, legend])).toEqual([['Once', 'ONCE'], ['Nothing', ''], ['No', 'NO'], ['Nothing', ''], ['Nothing', '']])
    click(1)
    board.press(3)
    board.release(3, false)
    board.strike(2)
    expect(log).toEqual(['Once true', 'No false', 'Nothing true'])
    board.setQuestion(new Map())
    click(1)
    click(3)
    expect(log.slice(3)).toEqual(['SCAN down', 'SCAN up', 'page radar'])
  })
})
