import type { Rect } from '../layout'

export function createElement<K extends keyof HTMLElementTagNameMap>(
  document: Document,
  tag: K,
  className: string,
  attributes: Readonly<Record<string, string>> = {},
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  element.className = className
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
  return element
}

/** Writes only on change: this runs every frame. */
export function setAttribute(element: Element, name: string, value: string): void {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value)
}

export function place(element: HTMLElement, rect: Rect): void {
  element.style.left = `${rect.x}px`
  element.style.top = `${rect.y}px`
  element.style.width = `${rect.width}px`
  element.style.height = `${rect.height}px`
}

export interface PointerUse {
  readonly down?: (event: PointerEvent) => void
  /** The button was let go, wherever the pointer is by then. */
  readonly up: () => void
}

/**
 * Follows a primary-button press on an element. The press never moves focus, so the terminal keeps the
 * keyboard while the mouse works the controls (CTRL-07). Returns a function that stops listening.
 */
export function trackPointer(element: HTMLElement, { down, up }: PointerUse): () => void {
  const view = element.ownerDocument.defaultView
  let held = false
  const release = (): void => {
    if (!held) return
    held = false
    view?.removeEventListener('pointerup', release)
    view?.removeEventListener('pointercancel', release)
    up()
  }
  element.addEventListener('mousedown', (event) => event.preventDefault())
  element.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    if (event.button !== 0) return
    held = true
    view?.addEventListener('pointerup', release)
    view?.addEventListener('pointercancel', release)
    down?.(event)
  })
  return () => {
    held = false
    view?.removeEventListener('pointerup', release)
    view?.removeEventListener('pointercancel', release)
  }
}
