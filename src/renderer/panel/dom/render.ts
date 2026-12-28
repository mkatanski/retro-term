import type { Box, Widget } from './widgets'

/** Where a box of the flat picture lies in the window. */
export type Placer = (box: Box) => Box

const PLACED = 'rt-panel-part'

function setAttributes(element: HTMLElement, attrs: Readonly<Record<string, string>>): void {
  for (const name of element.getAttributeNames()) {
    if (name !== 'style' && !(name in attrs)) element.removeAttribute(name)
  }
  for (const [name, value] of Object.entries(attrs)) {
    if (element.getAttribute(name) !== value) element.setAttribute(name, value)
  }
  // The value of a field is a property once it has been shown: the attribute alone would not change it.
  if (element instanceof HTMLInputElement && 'value' in attrs && element.value !== attrs.value) element.value = attrs.value ?? ''
}

/** Only when it differs: setting it would end what an input method is doing. */
function select(element: HTMLElement, [from, to]: readonly [number, number]): void {
  if (element instanceof HTMLInputElement && (element.selectionStart !== from || element.selectionEnd !== to)) element.setSelectionRange(from, to)
}

function place(element: HTMLElement, box: Box | null, placer: Placer): void {
  if (box === null) {
    element.style.cssText = ''
    return
  }
  const { x, y, width, height } = placer(box)
  const css = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${Math.max(1, width).toFixed(1)}px;height:${Math.max(1, height).toFixed(1)}px`
  if (element.style.cssText !== css) element.style.cssText = css
}

/**
 * Keeps real elements like their description: elements stay while their key does, so the keyboard focus and what a
 * screen reader is reading survive every redraw.
 */
export class WidgetTree {
  readonly #document: Document
  readonly #elements = new Map<string, HTMLElement>()
  readonly #clicks = new WeakMap<Element, NonNullable<Widget['click']>>()

  constructor(document: Document) {
    this.#document = document
  }

  /** The element of a key, once rendered. */
  element(key: string): HTMLElement | undefined {
    return this.#elements.get(key)
  }

  /** What a click on this element, or on one inside it, means. */
  clickOf(target: EventTarget | null): Widget['click'] {
    for (let element = target instanceof Element ? target : null; element !== null; element = element.parentElement) {
      const click = this.#clicks.get(element)
      if (click !== undefined) return click
    }
    return undefined
  }

  /** Brings the elements in line with `widget`; returns the root element and the one that should have the focus. */
  render(widget: Widget, placer: Placer): { readonly root: HTMLElement; readonly focus: HTMLElement | null } {
    const seen = new Set<string>()
    let focus: HTMLElement | null = null
    const build = (item: Widget): HTMLElement => {
      seen.add(item.key)
      let element = this.#elements.get(item.key)
      if (element?.localName !== item.tag) {
        element?.remove()
        element = this.#document.createElement(item.tag)
        this.#elements.set(item.key, element)
      }
      setAttributes(element, { class: PLACED, ...item.attrs })
      if (item.selection !== undefined) select(element, item.selection)
      place(element, item.box, placer)
      if (item.click === undefined) this.#clicks.delete(element)
      else this.#clicks.set(element, item.click)
      const children = (item.children ?? []).map(build)
      if (item.children === undefined) {
        if (element.textContent !== (item.text ?? '')) element.textContent = item.text ?? ''
      } else {
        // It was a text until now, which would be read out in front of them.
        if (element.childNodes.length > element.childElementCount) element.textContent = ''
        children.forEach((child, index) => {
          if (element.children[index] !== child) element.insertBefore(child, element.children[index] ?? null)
        })
        while (element.children.length > children.length) element.lastElementChild?.remove()
      }
      if (item.focus === true) focus = element
      return element
    }
    const root = build(widget)
    for (const [key, element] of this.#elements) {
      if (!seen.has(key)) {
        element.remove()
        this.#elements.delete(key)
      }
    }
    return { root, focus }
  }
}
