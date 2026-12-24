export interface MessagePanel {
  readonly title: string
  readonly text: string
  readonly actions: readonly { readonly label: string; readonly run: () => void }[]
}

export interface Message {
  /** Covers the window and takes the keyboard. */
  show(panel: MessagePanel): void
  /** For assistive technology only: the same words are drawn on the CRT. */
  announce(text: string): void
  clear(): void
}

/** What is said in plain DOM when the CRT cannot say it. The element is an alert region and hidden while empty. */
export function createMessage(element: HTMLElement): Message {
  const { ownerDocument: document } = element

  const paragraph = (className: string, text: string): HTMLElement => {
    const line = document.createElement('p')
    line.className = className
    line.textContent = text
    return line
  }

  return {
    show({ title, text, actions }) {
      delete element.dataset.quiet
      const buttons = actions.map(({ label, run }) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = label
        button.addEventListener('click', run)
        return button
      })
      const row = document.createElement('div')
      row.className = 'message-actions'
      row.append(...buttons)
      element.replaceChildren(paragraph('message-title', title), paragraph('message-text', text), row)
      buttons[0]?.focus()
    },
    announce(text) {
      element.dataset.quiet = 'true'
      element.replaceChildren(text)
    },
    clear() {
      element.replaceChildren()
    },
  }
}
