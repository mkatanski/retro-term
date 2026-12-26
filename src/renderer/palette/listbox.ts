import { pictureToPoint, type ScreenGeometry } from '../input'
import type { PaletteEntry } from './entries'
import type { PaletteLayout } from './layout'
import type { ListView } from './list-view'

export interface ListboxView extends ListView {
  /** Those that were found. */
  readonly entries: readonly PaletteEntry[]
  readonly isIdle: (entry: PaletteEntry) => boolean
  readonly layout: PaletteLayout
  readonly geometry: ScreenGeometry
}

/** The list as assistive technology has it (PAL-04): the options in view, each over the row that is drawn for it. Nothing of it is seen. */
export interface Listbox {
  show(view: ListboxView): void
  clear(): void
}

const set = (element: HTMLElement, name: string, value: string | null): void => {
  if (element.getAttribute(name) === value) return
  if (value === null) element.removeAttribute(name)
  else element.setAttribute(name, value)
}

function boxOf(row: number, { col, cols }: PaletteLayout, geometry: ScreenGeometry): string {
  const { originX, originY, cellWidth, cellHeight } = geometry.metrics
  const [left, top] = [originX + col * cellWidth, originY + row * cellHeight]
  const from = pictureToPoint({ x: left, y: top }, geometry)
  const to = pictureToPoint({ x: left + cols * cellWidth, y: top + cellHeight }, geometry)
  return `left: ${Math.round(from.x)}px; top: ${Math.round(from.y)}px; width: ${Math.round(to.x - from.x)}px; height: ${Math.round(to.y - from.y)}px;`
}

export function createListbox(list: HTMLElement, input: HTMLElement, onChoose: (id: string) => void): Listbox {
  const { ownerDocument: document } = list
  /** By entry: what a screen reader is reading stays the same element while the list moves. */
  const options = new Map<string, HTMLElement>()

  list.addEventListener('click', ({ target }) => {
    for (const [id, option] of options) {
      if (option !== target) continue
      onChoose(id)
      return
    }
  })

  const optionOf = (id: string): HTMLElement => {
    const known = options.get(id)
    if (known !== undefined) return known
    const option = document.createElement('div')
    option.id = `palette:${id}`
    option.setAttribute('role', 'option')
    options.set(id, option)
    return option
  }

  return {
    show({ entries, first, marked, isIdle, layout, geometry }) {
      const inView = entries.slice(first, first + layout.room)
      const ids = new Set(inView.map(({ id }) => id))
      for (const [id, option] of options) {
        if (ids.has(id)) continue
        option.remove()
        options.delete(id)
      }
      inView.forEach((entry, index) => {
        const option = optionOf(entry.id)
        if (option.textContent !== entry.spoken) option.textContent = entry.spoken
        set(option, 'aria-posinset', String(first + index + 1))
        set(option, 'aria-setsize', String(entries.length))
        set(option, 'aria-selected', String(first + index === marked))
        set(option, 'aria-disabled', isIdle(entry) ? 'true' : null)
        set(option, 'aria-keyshortcuts', entry.keys)
        const box = boxOf(layout.listRow + index, layout, geometry)
        if (option.style.cssText !== box) option.style.cssText = box
        if (list.children[index] !== option) list.insertBefore(option, list.children[index] ?? null)
      })
      const active = entries[marked]
      set(input, 'aria-activedescendant', active === undefined ? null : optionOf(active.id).id)
    },
    clear() {
      options.clear()
      list.replaceChildren()
      input.removeAttribute('aria-activedescendant')
    },
  }
}
