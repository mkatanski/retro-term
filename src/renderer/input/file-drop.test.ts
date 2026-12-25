// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listenForFiles } from './file-drop'

let surface: HTMLDivElement
let knob: HTMLButtonElement
let isOpen: boolean
let log: string[]
let controller: AbortController

beforeEach(() => {
  surface = document.createElement('div')
  knob = document.createElement('button')
  document.body.replaceChildren(surface, knob)
  isOpen = true
  log = []
  controller = new AbortController()
  listenForFiles({
    window, surface, signal: controller.signal,
    mayDrop: () => isOpen,
    onOver: () => { log.push('over') },
    onFiles: (files) => { log.push(files.map(({ name }) => name).join()) },
  })
})
afterEach(() => { controller.abort() })

/** jsdom has no DataTransfer. */
function drag(type: string, target: EventTarget, names: readonly string[]) {
  const transfer = { types: names.length > 0 ? ['Files'] : ['text/plain'], files: names.map((name) => new File([], name)), dropEffect: 'none' }
  const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: transfer })
  target.dispatchEvent(event)
  return { effect: transfer.dropEffect, prevented: event.defaultPrevented }
}

describe('listenForFiles', () => {
  it('INPUT-12 takes files that are dropped on the glass', () => {
    expect(drag('dragover', surface, ['a', 'b'])).toEqual({ effect: 'copy', prevented: true })
    expect(drag('drop', surface, ['a', 'b']).prevented).toBe(true)
    expect(log).toEqual(['over', 'a,b'])
  })

  it.each(['the chassis', 'covered glass', 'text'])('INPUT-12 takes nothing else, and never leaves it to the browser: %s', (where) => {
    isOpen = where !== 'covered glass'
    const target = where === 'the chassis' ? knob : surface
    const names = where === 'text' ? [] : ['a']
    expect(drag('dragover', target, names)).toEqual({ effect: 'none', prevented: true })
    expect(drag('drop', target, names).prevented).toBe(true)
    expect(log).toEqual([])
  })
})
