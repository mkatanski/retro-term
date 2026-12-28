// @vitest-environment jsdom
import type { RemoteQuestion, StreamHeard } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createFakeTimers } from '../channels/testing'
import { computeLayout } from '../chassis/layout'
import type { KeyClaim } from '../contracts/buttons'
import { createCellGrid, type CursorState } from '../contracts/cell-grid'
import type { ScreenGeometry } from '../input'
import { createRemote } from './remote'

const CURSOR: CursorState = { col: 5, row: 4, visible: true, style: 'block', blink: true, focused: true, movedAt: 0 }
const METRICS = { cols: 80, rows: 10, cellWidth: 10, cellHeight: 20, originX: 20, originY: 20 }

function setUp() {
  document.body.innerHTML = '<input id="shell"><div id="dialog" hidden><span id="text"></span><button id="once">Once</button><button id="no">No</button></div>'
  const find = <Type extends HTMLElement>(id: string): Type => {
    const element = document.getElementById(id)
    if (element === null) throw new Error(id)
    return element as Type
  }
  const elements = { dialog: find('dialog'), text: find('text'), answers: { once: find<HTMLButtonElement>('once'), no: find<HTMLButtonElement>('no') } }
  const timers = createFakeTimers()
  const log: string[] = []
  let ask: (question: RemoteQuestion) => void = () => undefined
  let withdraw: (number: number) => void = () => undefined
  let light: (sessions: readonly string[]) => void = () => undefined
  let keys: ReadonlyMap<number, KeyClaim> = new Map()
  const place = { session: 'one' as string | null, isFree: true, cursor: CURSOR }
  const geometry: ScreenGeometry = { layout: computeLayout({ width: 900, height: 700 }, { size: 1, mode: 'housing' }), metrics: METRICS, curvature: 0, sag: 0 }
  const remote = createRemote({
    bridge: {
      hear: (session: string, { kind }: StreamHeard) => { log.push(`hear ${session} ${kind}`); return Promise.resolve() },
      onQuestion: (listener) => { ask = listener; return () => undefined },
      onWithdrawn: (listener) => { withdraw = listener; return () => undefined },
      answer: (question, verdict) => { log.push(`answer ${question} ${verdict}`) },
      onLights: (listener) => { light = listener; return () => undefined },
      takeBack: (session) => { log.push(`take back ${session}`) },
    },
    elements, now: timers.now, later: timers.later, geometry: () => geometry, place: () => place,
    setKeys: (next) => { keys = next }, onCall: (session) => { log.push(`call ${session}`) }, onChange: () => undefined,
  })
  const grid = createCellGrid(80, 10)
  const draw = (t = timers.now()) => remote.apply({ grid, cursor: place.cursor, plates: [], metrics: METRICS }, t)
  const row = (number: number): string => draw().grid.chars.slice(number * 80, (number + 1) * 80).map((char) => char || ' ').join('').trimEnd()
  const pass = (seconds: number): void => {
    timers.pass(seconds)
    draw()
  }
  return {
    remote, elements, log, place, grid, draw, row, pass, shell: find('shell'),
    ask: (number = 1, session = 'one', server: string | null = 'ada@harbour.example') => { ask({ number, session, server }) },
    withdraw: (number: number) => { withdraw(number) }, light: (sessions: readonly string[]) => { light(sessions) }, get keys() { return keys },
  }
}

describe('REMOTE-10 the question on the tube, on the keys and for the mouse', () => {
  it('comes over the first row, with its words on the keys 1 and 3, and 2 empty', () => {
    const rig = setUp()
    rig.ask()
    expect(rig.row(0)).toBe(' ada@harbour.example ASKS FOR THE MONITOR     1 ONCE   3 NO')
    expect([...rig.keys].map(([number, { legend, name }]) => [number, legend, name])).toEqual([[1, 'ONCE', 'Once'], [2, '', 'Nothing'], [3, 'NO', 'No']])
    expect([rig.elements.dialog.hidden, rig.elements.text.textContent]).toEqual([false, 'ada@harbour.example asks for the monitor'])
    expect(rig.elements.answers.once.style.left).not.toBe(rig.elements.answers.no.style.left)
    expect(rig.draw().plates).toHaveLength(1)
  })

  it.each([['once', 1], ['no', 3]] as const)('%s is answered by a click on the word, or with key %i', (verdict, number) => {
    const click = setUp()
    click.ask()
    click.draw()
    click.elements.answers[verdict].click()
    click.pass(1)
    expect(click.log).toEqual([])
    click.elements.answers[verdict].click()
    click.draw()
    expect([click.log, click.elements.dialog.hidden, click.keys.size, click.row(0)]).toEqual([[`answer 1 ${verdict}`], true, 0, ''])
    const key = setUp()
    key.ask()
    key.draw()
    key.pass(1)
    key.keys.get(number)?.press()
    key.keys.get(number)?.release(false)
    expect(key.log).toEqual([])
    key.keys.get(number)?.release(true)
    expect(key.log).toEqual([`answer 1 ${verdict}`])
  })

  it('key 2 does nothing', () => {
    const rig = setUp()
    rig.ask()
    rig.draw()
    rig.pass(1)
    rig.keys.get(2)?.press()
    rig.keys.get(2)?.release(true)
    expect(rig.log).toEqual([])
  })
})

describe('REMOTE-18 the line', () => {
  it('takes the last row when the cursor is in the first, and stays there', () => {
    const rig = setUp()
    rig.place.cursor = { ...CURSOR, row: 0 }
    rig.ask()
    expect([rig.row(0), rig.row(9).trim().slice(0, 3)]).toEqual(['', 'ada'])
    rig.place.cursor = { ...CURSOR, row: 9 }
    expect(rig.row(9).trim().slice(0, 3)).toBe('ada')
    // Nobody looks for the cursor in there.
    expect(rig.draw().cursor.visible).toBe(false)
    expect(rig.remote.rowOfLine).toBe(9)
  })

  it('never takes the focus', () => {
    const rig = setUp()
    rig.shell.focus()
    rig.ask()
    rig.draw()
    expect(document.activeElement).toBe(rig.shell)
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    rig.elements.answers.once.dispatchEvent(down)
    expect(down.defaultPrevented).toBe(true)
  })

  it('leaves the picture as it was, and with a revision that is drawn', () => {
    const rig = setUp()
    const before = rig.draw()
    expect(before.grid).toBe(rig.grid)
    rig.ask()
    const { revision } = rig.draw().grid
    expect(rig.draw().grid.revision).toBe(revision)
    rig.withdraw(1)
    const after = rig.draw()
    expect([after.grid === rig.grid, after.grid.revision > revision, rig.elements.dialog.hidden, rig.keys.size]).toEqual([true, true, true, 0])
  })
})

describe('REMOTE-15, REMOTE-16 other channels and the light', () => {
  it('a question of another channel calls and is not to be seen', () => {
    const rig = setUp()
    rig.ask(1, 'two')
    expect([rig.row(0), rig.log]).toEqual(['', ['call two']])
  })

  it('knows where a program has the light, and takes it back in the channel shown', () => {
    const rig = setUp()
    expect(rig.remote.hasLight).toBe(false)
    rig.light(['two', 'one'])
    expect(rig.remote.hasLight).toBe(true)
    rig.remote.takeBack()
    rig.place.session = 'three'
    expect(rig.remote.hasLight).toBe(false)
    rig.remote.takeBack()
    expect(rig.log).toEqual(['take back one'])
  })

  it('hands on what programs of a channel say', () => {
    const rig = setUp()
    void rig.remote.stream({ id: 'one' }).said('hello;1', 7)
    expect(rig.log).toEqual(['hear one hello'])
  })
})
