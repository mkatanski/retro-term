// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { draw } from '../draw/draw'
import type { HitArea, Target } from '../draw/surface'
import { metricsOf, playerAt, viewOf } from '../draw/testing'
import { pageKey, type Player } from '../model/testing'
import { areaAt, cursorFor } from './gestures'
import { watchMouse } from './mouse'

interface Bench {
  readonly player: Player
  readonly layer: HTMLElement
  areas(): readonly HitArea[]
  area(matches: (target: Target) => boolean): HitArea
  mouse(type: string, x: number, y: number, more?: MouseEventInit & { deltaY?: number; deltaMode?: number }): MouseEvent
  stop(): void
}

const stops: (() => void)[] = []

function bench(player: Player): Bench {
  const layer = document.createElement('div')
  document.body.append(layer)
  // jsdom has no pointer capture.
  Object.assign(layer, { setPointerCapture: () => undefined, hasPointerCapture: () => false, releasePointerCapture: () => undefined })
  let pressing = false
  const areas = (): readonly HitArea[] => draw(viewOf(player), metricsOf(player.state.size.cols, player.state.size.rows)).areas
  const stop = watchMouse({
    layer, areas, toPicture: (point) => point, state: () => player.state, rowHeight: () => 26.5,
    send: (event) => {
      player.send(event)
    },
  })
  stops.push(() => {
    stop()
    layer.remove()
  })
  return {
    player, layer, areas, stop,
    area(matches) {
      const found = areas().findLast(({ target }) => matches(target))
      if (found === undefined) throw new Error('no such area')
      return found
    },
    mouse(type, x, y, more = {}) {
      if (type === 'pointerdown' || type === 'pointerup') pressing = type === 'pointerdown'
      const event = type === 'wheel'
        ? new WheelEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, ...more })
        : new MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons: pressing ? 1 : 0, bubbles: true, cancelable: true, ...more })
      layer.dispatchEvent(event)
      return event
    },
  }
}

const middle = ({ x, y, width, height }: HitArea): [number, number] => [x + width / 2, y + height / 2]
const scaleOf = (made: Bench, row: string): HitArea => made.area((target) => target.kind === 'row' && target.row === row && target.part === 'scale')
const at = (scale: HitArea, value: number): number => (scale.from ?? 0) + (((scale.to ?? 0) - (scale.from ?? 0)) * value) / 100

afterEach(() => {
  for (const stop of stops.splice(0)) stop()
})

describe('PANEL-05 the mouse on a slider', () => {
  it('jumps to where the scale is pressed and follows the pointer, in whole steps of one', () => {
    const made = bench(playerAt(104, 20))
    const scale = scaleOf(made, 'glow')
    const y = scale.y + scale.height / 2
    made.mouse('pointerdown', at(scale, 80), y)
    expect([made.player.settings.glow, made.player.focus]).toEqual([0.8, 'glow'])
    made.mouse('pointermove', at(scale, 33.4), y)
    expect(made.player.settings.glow).toBe(0.33)
    made.mouse('pointermove', at(scale, 140), y - 300)
    expect(made.player.settings.glow).toBe(1)
    made.mouse('pointerup', at(scale, 140), y)
    expect(made.player.state.drag).toBeNull()
    made.mouse('pointermove', at(scale, 10), y)
    expect(made.player.settings.glow).toBe(1)
  })

  it('takes the needle within 8 px without moving it, and moves it only after 1 px of travel along the scale', () => {
    const made = bench(playerAt(104, 20))
    const scale = scaleOf(made, 'glow')
    const y = scale.y + scale.height / 2
    const needle = at(scale, 50)
    made.mouse('pointerdown', needle + 7, y)
    expect(made.player.settings.glow).toBe(0.5)
    made.mouse('pointermove', needle + 7.5, y + 40)
    expect(made.player.settings.glow).toBe(0.5)
    made.mouse('pointermove', needle + 7, y + 90)
    expect(made.player.settings.glow).toBe(0.5)
    // It keeps the place at which it was taken: one step of travel is one step, not a jump to the pointer.
    made.mouse('pointermove', at(scale, 52) + 7, y)
    expect(made.player.settings.glow).toBe(0.52)
    made.mouse('pointermove', at(scale, 60) + 7, y)
    expect(made.player.settings.glow).toBe(0.6)
    made.mouse('pointerup', at(scale, 60) + 7, y)
    made.player.press('KeyU')
    expect(made.player.settings.glow).toBe(0.5)
  })

  it('turns the wheel into steps for the row under the pointer only when it scrolls nothing', () => {
    const made = bench(playerAt(74, 15).press(pageKey('keys')))
    const before = made.player.state.scroll ?? 0
    const event = made.mouse('wheel', 200, 200, { deltaY: 80 })
    expect(event.defaultPrevented).toBe(true)
    expect(made.player.state.scroll).toBe(before + 3)
    made.mouse('wheel', 200, 200, { deltaY: -1.2, deltaMode: 1 })
    expect(made.player.state.scroll).toBe(before + 2)
  })
})

describe('PANEL-05 the mouse elsewhere', () => {
  it('chooses a stop, and dragging on moves the frame along the same row only', () => {
    const made = bench(playerAt(104, 20))
    const stop = (row: string, index: number): [number, number] => middle(made.area((target) => target.kind === 'stop' && target.row === row && target.index === index))
    made.mouse('pointerdown', ...stop('phosphor', 0))
    expect([made.player.settings.phosphor, made.player.focus]).toEqual(['color', 'phosphor'])
    made.mouse('pointermove', ...stop('phosphor', 2))
    expect(made.player.settings.phosphor).toBe('green')
    made.mouse('pointermove', ...stop('effects', 0))
    expect([made.player.settings.phosphor, made.player.settings.effects]).toEqual(['green', 'full'])
    made.mouse('pointerup', ...stop('effects', 0))
    made.mouse('pointermove', ...stop('phosphor', 4))
    expect(made.player.settings.phosphor).toBe('green')
  })

  it('drags nothing on when the button was released where nobody could hear it', () => {
    const made = bench(playerAt(104, 20))
    const stop = (index: number): [number, number] => middle(made.area((target) => target.kind === 'stop' && target.row === 'phosphor' && target.index === index))
    made.mouse('pointerdown', ...stop(0))
    // The screen closed under the pressed pointer and was opened again.
    made.mouse('pointermove', ...stop(2), { buttons: 0 })
    expect([made.player.settings.phosphor, made.player.state.hover]).toEqual(['color', 'phosphor'])
  })

  it('turns the dial, dragging too', () => {
    const made = bench(playerAt(104, 20))
    const tab = (page: string): [number, number] => middle(made.area((target) => target.kind === 'tab' && target.page === page))
    made.mouse('pointerdown', ...tab('sound'))
    made.mouse('pointermove', ...tab('keys'))
    expect([made.player.state.page, made.player.state.focus.kind]).toEqual(['keys', 'dial'])
  })

  it('flips a switch, presses a button and focuses a row by its label', () => {
    const made = bench(playerAt(104, 20).press('Digit2'))
    made.mouse('pointerdown', ...middle(made.area((target) => target.kind === 'row' && target.row === 'bootSequence' && target.part === 'switch')))
    expect(made.player.settings.bootSequence).toBe(false)
    made.mouse('pointerdown', ...middle(made.area((target) => target.kind === 'row' && target.row === 'loadReaction' && target.part === 'body')))
    expect([made.player.focus, made.player.settings.loadReaction]).toEqual(['loadReaction', false])
    made.mouse('pointerdown', ...middle(made.area((target) => target.kind === 'row' && target.row === 'radar' && target.part === 'button')))
    expect(made.player.effects.at(-1)).toEqual({ type: 'run', action: 'radar' })
  })

  it('opens the recorder with a double click on a row of KEYS, or one click on its caps', () => {
    const made = bench(playerAt(104, 20).press(pageKey('keys'), 'ArrowDown'))
    const [x, y] = middle(made.area((target) => target.kind === 'row' && target.row === 'key:degauss' && target.part === 'body'))
    made.mouse('pointerdown', x, y)
    expect(made.player.state.recorder).toBeNull()
    made.mouse('dblclick', x, y)
    expect(made.player.state.recorder?.row).toBe('key:degauss')
    made.player.press('Escape')
    made.mouse('pointerdown', ...middle(made.area((target) => target.kind === 'row' && target.row === 'key:degauss' && target.part === 'caps')))
    expect(made.player.state.recorder?.row).toBe('key:degauss')
  })

  it('PANEL-15 opens a list on its row, marks what the pointer is on and takes what is clicked', () => {
    const made = bench(playerAt(106, 21).press(pageKey('buttons')))
    const option = (index: number): [number, number] => middle(made.area((target) => target.kind === 'option' && target.index === index))
    made.mouse('pointerdown', ...middle(made.area((target) => target.kind === 'row' && target.row === 'button-2' && target.part === 'list')))
    expect(made.player.state.picker?.row).toBe('button-2')
    const marked = made.player.state.picker?.marked ?? 0
    made.mouse('pointermove', ...option(marked + 2))
    expect(made.player.state.picker?.marked).toBe(marked + 2)
    expect(made.layer.dataset.cursor).toBe('pointer')
    made.mouse('wheel', ...option(marked), { deltaY: 3, deltaMode: 1 })
    expect(made.player.state.picker?.scroll).not.toBeNull()
    made.mouse('pointerdown', ...option(marked + 1))
    expect([made.player.state.picker, made.player.settings.buttons[1]]).toEqual([null, { command: 'find-next' }])
  })

  it('REMOTE-25 a double click on a server asks, however slow it is, and takes nothing off', () => {
    const servers = Array.from({ length: 5 }, (_, index) => ({ id: index + 1, name: `ada@harbour-${index}.example`, since: '2026-12-28' }))
    let hits = 0
    for (const [cols, rows] of [[58, 12], [78, 17], [106, 21]] as const) {
      for (let index = 0; index < servers.length; index += 1) {
        const made = bench(playerAt(cols, rows).send({ type: 'servers', servers }).press(pageKey('programs')).send({ type: 'focus', row: 'trusted-servers' }).press('Enter'))
        const entry = made.area((target) => target.kind === 'option' && target.index === index)
        const [x, y] = [entry.x + entry.width * 0.12, middle(entry)[1]]
        made.mouse('pointerdown', x, y)
        const remove = made.area((target) => target.kind === 'button' && target.button === 'remove')
        if (x >= remove.x && x < remove.x + remove.width && y >= remove.y && y < remove.y + remove.height) hits += 1
        // Longer than the question itself waits, and still one double click.
        made.player.wait(0.4)
        made.mouse('pointerdown', x, y)
        expect([made.player.state.picker?.asking?.server, made.player.effects], `${cols} columns, server ${index + 1}`).toEqual([index + 1, []])
      }
    }
    // Else this would show nothing.
    expect(hits).toBeGreaterThan(0)
  })

  it('PANEL-15 opens a list with a double click and takes nothing with its second half', () => {
    for (const [cols, rows] of [[58, 12], [106, 21]] as const) {
      const made = bench(playerAt(cols, rows).press(pageKey('buttons')))
      const [x, y] = middle(made.area((target) => target.kind === 'row' && target.row === 'button-5' && target.part === 'list'))
      made.mouse('pointerdown', x, y)
      made.mouse('pointerdown', x, y)
      made.mouse('dblclick', x, y)
      expect([made.player.state.picker?.row, made.player.patches], `${cols} columns`).toEqual(['button-5', []])
      made.player.press('Escape')
      const [labelX, labelY] = middle(made.area((target) => target.kind === 'row' && target.row === 'button-1' && target.part === 'body'))
      made.mouse('dblclick', labelX - 100, labelY)
      expect(made.player.state.picker?.row).toBe('button-1')
    }
  })

  it('PANEL-15 takes an entry where the first press was, once the pointer has been elsewhere or the wheel has turned', () => {
    for (const between of ['pointermove', 'wheel'] as const) {
      const made = bench(playerAt(58, 12).press(pageKey('buttons')))
      const [x, y] = middle(made.area((target) => target.kind === 'row' && target.row === 'button-5' && target.part === 'list'))
      made.mouse('pointerdown', x, y)
      if (between === 'wheel') made.mouse('wheel', x, y, { deltaY: -3, deltaMode: 1 })
      else {
        made.mouse('pointermove', x, y - 60)
        made.mouse('pointermove', x, y)
      }
      const under = areaAt(made.areas(), { x, y })?.target.kind
      made.mouse('pointerdown', x, y)
      expect([under, made.player.state.picker], between).toEqual(['option', null])
    }
  })

  it('PANEL-15 puts the cursor into the text that is written, and turns and presses what is below it', () => {
    const made = bench(playerAt(106, 21).press(pageKey('buttons'), 'Enter', 'Home', 'ArrowDown', 'Enter').send({ type: 'write', text: 'make', from: 4, to: 4 }))
    made.mouse('pointerdown', ...middle(made.area((target) => target.kind === 'letter' && target.at === 2)))
    expect(made.player.state.picker?.writing).toMatchObject({ from: 2, to: 2 })
    made.mouse('pointermove', ...middle(made.area((target) => target.kind === 'writing')))
    expect(made.layer.dataset.cursor).toBe('text')
    made.mouse('pointerdown', ...middle(made.area((target) => target.kind === 'writing')))
    expect(made.player.state.picker?.writing).toMatchObject({ from: 4, to: 4 })
    made.mouse('pointerdown', ...middle(made.area((target) => target.kind === 'button' && target.button === 'run')))
    made.mouse('pointerdown', ...middle(made.area((target) => target.kind === 'button' && target.button === 'set')))
    expect(made.player.settings.buttons[0]).toEqual({ text: 'make', run: false })
  })

  it('records with the drawn keyboard and answers with the drawn buttons', () => {
    const made = bench(playerAt(104, 20).press(pageKey('keys'), 'Enter').send({ type: 'focus', row: 'key:degauss' }).press('Enter'))
    const cap = (key: string): [number, number] => middle(made.area((target) => target.kind === 'cap' && target.key === key))
    made.mouse('pointerdown', ...cap('Cmd'))
    made.mouse('pointerdown', ...cap('Shift'))
    made.mouse('pointerdown', ...cap('E'))
    expect(made.player.state.recorder?.mode).toBe('taken')
    made.mouse('pointerdown', ...middle(made.area((target) => target.kind === 'button' && target.button === 'leave')))
    expect([made.player.state.recorder, made.player.settings.shortcuts]).toEqual([null, {}])
  })

  it('presses the hints of the last line', () => {
    const made = bench(playerAt(104, 20))
    made.mouse('pointerdown', ...middle(made.area((target) => target.kind === 'hint' && target.hint === 'find')))
    expect(made.player.state.find).not.toBeNull()
  })

  it('tells what the pointer rests on, shows the hand over what can be pressed, and forgets it on leaving', () => {
    const made = bench(playerAt(104, 20))
    const scale = scaleOf(made, 'glow')
    made.mouse('pointermove', ...middle(scale))
    expect([made.player.state.hover, made.layer.dataset.cursor]).toEqual(['glow', 'grab'])
    made.mouse('pointermove', ...middle(made.area((target) => target.kind === 'tab' && target.page === 'keys')))
    expect([made.player.state.hover, made.layer.dataset.cursor]).toEqual([null, 'pointer'])
    made.mouse('pointermove', 2, 2)
    expect(made.layer.dataset.cursor).toBe('default')
    made.mouse('pointermove', ...middle(scale))
    made.mouse('pointerleave', 0, 0)
    expect(made.player.state.hover).toBeNull()
    expect(cursorFor(null)).toBe('default')
  })

  it('marks the row under the pointer again when it moves after a key took the mark away', () => {
    const made = bench(playerAt(104, 20))
    const [x, y] = middle(scaleOf(made, 'glow'))
    made.mouse('pointermove', x, y)
    made.player.press('ArrowDown')
    expect(made.player.state.hover).toBeNull()
    made.mouse('pointermove', x + 1, y)
    expect(made.player.state.hover).toBe('glow')
  })

  it('marks the row that a scrolled list brings under the pointer', () => {
    const made = bench(playerAt(74, 15).press(pageKey('keys')))
    const under = (): string | null => {
      const target = areaAt(made.areas(), { x: 200, y: 200 })?.target
      return target?.kind === 'row' ? target.row : null
    }
    made.mouse('pointermove', 200, 200)
    const before = under()
    expect(made.player.state.hover).toBe(before)
    made.mouse('wheel', 200, 200, { deltaY: 80 })
    expect(under()).not.toBe(before)
    expect(made.player.state.hover).toBe(under())
  })

  it('never takes the keyboard focus, ignores the other buttons and stops listening when told', () => {
    const made = bench(playerAt(104, 20))
    const [x, y] = middle(made.area((target) => target.kind === 'tab' && target.page === 'keys'))
    expect(made.mouse('mousedown', x, y).defaultPrevented).toBe(true)
    expect(made.mouse('pointerdown', x, y, { button: 2 }).defaultPrevented).toBe(true)
    expect(made.player.state.page).toBe('picture')
    made.stop()
    made.mouse('pointerdown', x, y)
    expect(made.player.state.page).toBe('picture')
  })
})
