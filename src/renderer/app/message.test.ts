// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createMessage } from './message'

function setup() {
  const element = document.createElement('div')
  document.body.append(element)
  return { element, message: createMessage(element) }
}

describe('createMessage', () => {
  it('APP-07 shows a panel with its actions and puts the keyboard on the first', () => {
    const { element, message } = setup()
    const retry = vi.fn<() => void>()
    message.show({ title: 'No picture', text: 'The GPU is gone.', actions: [{ label: 'Retry', run: retry }, { label: 'Quit', run: () => undefined }] })
    expect(element.textContent).toContain('The GPU is gone.')
    const buttons = [...element.querySelectorAll('button')]
    expect(buttons.map((button) => button.textContent)).toEqual(['Retry', 'Quit'])
    expect(document.activeElement).toBe(buttons[0])
    buttons[0]?.click()
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('can speak without covering the picture', () => {
    const { element, message } = setup()
    message.announce('zsh exited with code 1.')
    expect(element.textContent).toBe('zsh exited with code 1.')
    expect(element.dataset.quiet).toBe('true')
    message.show({ title: 'No picture', text: '', actions: [] })
    expect(element.dataset.quiet).toBeUndefined()
  })

  it('goes away without a trace', () => {
    const { element, message } = setup()
    message.show({ title: 'No picture', text: 'x', actions: [] })
    message.clear()
    expect(element.childNodes).toHaveLength(0)
  })
})
