import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator } from '@playwright/test'
import { displayToContent } from '../../src/renderer/gpu/crt-geometry'
import type { CommandId } from '../../src/shared/commands'
import type { Settings } from '../../src/shared/settings'
import { cellCentre } from './geometry'
import { luminance, meanColor, type Image, type Region } from './pixels'
import type { Terminal } from './terminal'

/** The stations of the dial, left to right; their digits open them. */
export const PAGES = ['Picture', 'Behaviour', 'Text & Keys', 'Sound', 'Calls', 'Window', 'Programs', 'Buttons', 'Keys', 'Service'] as const
export type PageName = (typeof PAGES)[number]
/** As the page calls itself in `data-page`. */
export const pageId = (page: PageName): string => (page === 'Text & Keys' ? 'typing' : page.toLowerCase())

/** Where things stand in a row, in cells (docs/design/settings-screen.md, section 2). */
const LABEL = { col: 2, cols: 20 }
const CONTROL_COL = 24
const READING_COLS = 7

/** The columns that the rows take of a screen this wide. */
const controlCols = (cols: number): number =>
  (cols >= 104 ? Math.min(74, Math.max(55, Math.floor(cols / 2))) : cols >= 74 ? 55 : cols)

export const commandRow = (command: CommandId): string => `key:${command}`

/** The settings on the tube, for somebody with a keyboard and a mouse. */
export class SettingsScreen {
  readonly term: Terminal

  constructor(term: Terminal) {
    this.term = term
  }

  get dialog(): Locator {
    return this.term.settingsPanel
  }

  /** The name plate. On the page with the shortcuts a row has its name, too. */
  get plate(): Locator {
    return this.term.page.locator('button[aria-label="Settings"][aria-haspopup="dialog"]')
  }

  /** The help line: what the focused row does, or what has just happened. */
  get status(): Locator {
    return this.dialog.getByRole('status')
  }

  /** The drawer with a question: the recorder, or whether to restore. */
  get question(): Locator {
    return this.dialog.getByRole('alertdialog')
  }

  /** The list that a row has opened. */
  get list(): Locator {
    return this.dialog.getByRole('listbox')
  }

  option(name: string): Locator {
    return this.list.getByRole('option', { name, exact: true })
  }

  /** The row of a key of the chassis, or of the shell: it says what is chosen, and opens a list. */
  box(name: string): Locator {
    return this.dialog.getByRole('combobox', { name, exact: true })
  }

  /** The line in which the text of a key is written. */
  get text(): Locator {
    return this.dialog.getByRole('textbox')
  }

  get find(): Locator {
    return this.dialog.getByRole('searchbox', { name: 'Find' })
  }

  tab(page: PageName): Locator {
    return this.dialog.getByRole('tab', { name: page, exact: true })
  }

  /** A row by the name of what it sets: a key of Settings, `key:` and a command, or a fact. */
  row(id: string): Locator {
    return this.dialog.locator(`[data-row="${id}"]`)
  }

  slider(name: string): Locator {
    return this.dialog.getByRole('slider', { name, exact: true })
  }

  button(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  /** A button of the question or the recorder; the hints below may offer the same by the same name. */
  answer(name: string): Locator {
    return this.question.getByRole('button', { name, exact: true })
  }

  /** The control of the monitor's body that sets the same thing as a row. */
  chassis(role: 'slider' | 'button' | 'switch', name: string): Locator {
    return this.term.page.locator(`[role="${role}"][aria-label="${name}"]:not([role="dialog"] *)`)
  }

  /** Shows the window as a display with this many pixels per point does. */
  async setPixelRatio(ratio: number): Promise<void> {
    const { page } = this.term
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setDeviceMetricsOverride', { width: 0, height: 0, deviceScaleFactor: ratio, mobile: false })
    // Another display announces itself; an emulated one does not.
    await page.evaluate(() => dispatchEvent(new Event('resize')))
    await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(ratio)
  }

  async open(): Promise<void> {
    await this.term.shortcut('Cmd+,')
    await this.term.expectScreen('settings')
    // stats() knows their text size, by which everything on them is found, from their first frame on.
    await this.term.page.evaluate(() => new Promise<void>((done) => {
      requestAnimationFrame(() => { requestAnimationFrame(() => { done() }) })
    }))
  }

  async close(): Promise<void> {
    await this.term.press('Escape')
    await this.term.expectScreen('terminal')
    await expect(this.term.input).toBeFocused()
  }

  /** Opens a page by its digit. */
  async page(page: PageName): Promise<void> {
    // The tenth page is on 0.
    await this.term.press(String((PAGES.indexOf(page) + 1) % 10))
    await expect(this.tab(page)).toHaveAttribute('aria-selected', 'true')
  }

  /** The row that has the keyboard, or that the find line works on; '' for none of them. */
  focusedRow(): Promise<string> {
    return this.term.page.evaluate(() => {
      const focused = document.activeElement
      const row = document.getElementById(focused?.getAttribute('aria-activedescendant') ?? '') ?? focused?.closest('[data-row]')
      return row?.getAttribute('data-row') ?? ''
    })
  }

  /** Walks down to a row of the open page with the arrow keys. */
  async goTo(row: string): Promise<void> {
    const ids = await this.rows()
    const steps = ids.indexOf(row) - ids.indexOf(await this.focusedRow())
    for (let step = 0; step < Math.abs(steps); step += 1) await this.term.press(steps > 0 ? 'ArrowDown' : 'ArrowUp')
    expect(await this.focusedRow()).toBe(row)
  }

  /** The rows of the open page in the order in which the arrow keys reach them. */
  rows(): Promise<string[]> {
    return this.dialog.locator('[data-row]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-row') ?? ''))
  }

  // What is stored

  /** The settings file, which a change reaches within about 0.3 s; the first one creates it. */
  stored(): Partial<Settings> | null {
    const path = join(this.term.dirs.userData, 'settings.json')
    return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Partial<Settings>) : null
  }

  // Where things are drawn

  /** Window coordinates of a cell of the settings; fractions address parts of it. */
  point(line: number, col: number): Promise<{ x: number; y: number }> {
    return this.term.stats().then(({ layout, shownMetrics, curvature }) => cellCentre(layout, shownMetrics, curvature, { row: line, col }))
  }

  /** The line in which a row is drawn. */
  async lineOf(row: string): Promise<number> {
    const box = await this.row(row).boundingBox()
    if (box === null || box.height <= 1) throw new Error(`The row ${row} is not in view`)
    const { layout: { screen }, shownMetrics, curvature } = await this.term.stats()
    const middle = { x: (box.x + box.width / 2 - screen.x) / screen.width, y: (box.y + box.height / 2 - screen.y) / screen.height }
    return Math.floor((displayToContent(middle, curvature).y * screen.height - shownMetrics.originY) / shownMetrics.cellHeight)
  }

  /** The column in which a row begins; on the overview of all shortcuts there are several side by side. */
  async firstCol(row: string): Promise<number> {
    const box = await this.row(row).boundingBox()
    if (box === null) throw new Error(`The row ${row} is not in view`)
    const { layout: { screen }, shownMetrics, curvature } = await this.term.stats()
    const start = { x: (box.x - screen.x) / screen.width, y: (box.y + box.height / 2 - screen.y) / screen.height }
    return Math.max(0, Math.ceil((displayToContent(start, curvature).x * screen.width - shownMetrics.originX) / shownMetrics.cellWidth))
  }

  async click(line: number, col: number): Promise<void> {
    const { x, y } = await this.point(line, col)
    await this.term.page.mouse.click(x, y)
  }

  /** Clicks into the column of a row. */
  async clickRow(row: string, col: number): Promise<void> {
    await this.click(await this.lineOf(row), col)
  }

  /** Where the needle of a slider stands at this value: the scale runs from the middle of its first cell to that of its last. */
  async scalePoint(row: string, value: number): Promise<{ x: number; y: number }> {
    const last = controlCols((await this.term.stats()).shownMetrics.cols) - READING_COLS - 1
    return this.point(await this.lineOf(row), CONTROL_COL + ((last - CONTROL_COL) * value) / 100)
  }

  /** The figures at the end of a slider. */
  async readingPoint(row: string): Promise<{ x: number; y: number }> {
    return this.point(await this.lineOf(row), controlCols((await this.term.stats()).shownMetrics.cols) - 2)
  }

  /** Clicks what is drawn there, in the middle or that far across it. */
  async clickOn(element: Locator, across = 0.5): Promise<void> {
    const box = await element.boundingBox()
    if (box === null) throw new Error('There is nothing to click on')
    await this.term.page.mouse.click(box.x + box.width * across, box.y + box.height / 2)
  }

  /** Rests the pointer on what is drawn there. The glass hears the mouse, not the hidden elements, so `hover` waits in vain. */
  async restOn(element: Locator): Promise<void> {
    const box = await element.boundingBox()
    if (box === null) throw new Error('There is nothing to point at')
    await this.term.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  }

  /** How bright the label of a row is on a picture of the window: the one with the focus is filled. */
  async labelLight(image: Image, row: string): Promise<number> {
    const line = await this.lineOf(row)
    const [from, to] = [await this.point(line - 0.3, LABEL.col), await this.point(line + 0.3, LABEL.col + LABEL.cols - 1)]
    const region: Region = { x: from.x, y: Math.min(from.y, to.y), width: to.x - from.x, height: Math.abs(to.y - from.y) }
    return luminance(meanColor(image, region))
  }
}
