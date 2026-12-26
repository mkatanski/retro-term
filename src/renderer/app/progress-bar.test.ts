// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createProgressBar } from './progress-bar'

function setup() {
  const element = document.createElement('div')
  element.hidden = true
  const show = createProgressBar(element)
  return { element, show, said: () => [element.hidden, element.getAttribute('aria-valuenow'), element.getAttribute('aria-valuetext')] }
}

describe('createProgressBar TERM-13', () => {
  it('is there only while there is progress', () => {
    const { show, said } = setup()
    show({ state: 'value', value: 40 })
    expect(said()).toEqual([false, '40', '40%'])
    show(null)
    expect(said()).toEqual([true, null, null])
  })

  it('has no value when nobody knows how long it will take', () => {
    const { show, said } = setup()
    show({ state: 'value', value: 40 })
    show({ state: 'unknown', value: null })
    expect(said()).toEqual([false, null, 'Working'])
  })

  it('says error and pause in words', () => {
    const { show, said } = setup()
    show({ state: 'error', value: 40 })
    expect(said()).toEqual([false, '40', 'Error at 40%'])
    show({ state: 'paused', value: 7 })
    expect(said()).toEqual([false, '7', 'Paused at 7%'])
    show({ state: 'error', value: null })
    expect(said()).toEqual([false, null, 'Error'])
  })

  it('writes only when something has changed: it is called for every frame', async () => {
    const { element, show } = setup()
    const progress = { state: 'value', value: 40 } as const
    show(progress)
    const writes: MutationRecord[] = []
    const observer = new MutationObserver((records) => { writes.push(...records) })
    observer.observe(element, { attributes: true })
    show(progress)
    show(progress)
    await Promise.resolve()
    expect(writes).toHaveLength(0)
    observer.disconnect()
  })
})
