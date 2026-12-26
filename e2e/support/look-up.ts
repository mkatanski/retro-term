import type { Region } from './pixels'
import type { Terminal } from './terminal'

/** What the dictionary and Quick Look would have shown; neither ever opens in a test. */
export const lookedUp = (term: Terminal): Promise<string[]> => term.app.evaluate(() => [...(globalThis.retroTermMain?.lookUp.calls ?? ['no double'])])

/** As Escape does. */
export const closeMenu = (term: Terminal): Promise<void> => term.app.evaluate(() => { globalThis.retroTermMain?.popUp.close() })

export interface TextInPage {
  readonly text: string
  /** CSS px; null without text. */
  readonly place: Region | null
}

/** The selection of the page, which is what macOS is asked to look up. */
export const selection = (term: Terminal): Promise<TextInPage> =>
  term.page.evaluate(() => {
    const selected = document.getSelection()
    const text = selected?.toString() ?? ''
    if (selected === null || text === '') return { text, place: null }
    const { x, y, width, height } = selected.getRangeAt(0).getBoundingClientRect()
    return { text, place: { x, y, width, height } }
  })

/** The text that Chromium finds under a point of the page, as it does for a force click. */
export const textAt = (term: Terminal, { x, y }: { readonly x: number; readonly y: number }): Promise<string> =>
  term.page.evaluate((point) => document.elementFromPoint(point.x, point.y)?.shadowRoot?.elementFromPoint(point.x, point.y)?.textContent ?? '', { x, y })
