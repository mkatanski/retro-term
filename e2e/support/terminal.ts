import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import type { MenuCommand } from '../../src/shared/ipc'
import type { PhosphorId, Settings } from '../../src/shared/settings'
import type { ScreenKind, TestStats } from '../../src/renderer/contracts/test-api'
import { normalizeAccelerator } from './accelerator'
import { PROMPT, type RunningApp, type TestDirs } from './app'
import { cellCentre, type Cell } from './geometry'
import { decodePng, difference, type Image, type Region } from './pixels'
import { shellChildPids } from './processes'

export type KnobName = 'Brightness' | 'Glow' | 'Interference'
export type LedName = 'power' | 'activity' | 'fault' | 'call'

const PHOSPHOR_NAMES: Readonly<Record<PhosphorId, string>> = { color: 'Color', ice: 'Ice', green: 'Green', amber: 'Amber', p7: 'P7' }

export interface MenuEntry {
  /** Position in the menu tree, to click it again. */
  readonly path: readonly number[]
  readonly label: string
  /** Normalised, or null when the item has no shortcut. */
  readonly shortcut: string | null
}

/** Shortcuts Electron gives these roles without saying so on the item. */
const ROLE_SHORTCUTS: Readonly<Record<string, string>> = { quit: 'Cmd+Q', close: 'Cmd+W', minimize: 'Cmd+M' }

const squash = (text: string): string => text.replace(/\s+/g, '')

/** The app as a user sees it: its text, its controls and its picture. */
export class Terminal {
  readonly app: ElectronApplication
  readonly page: Page
  readonly dirs: TestDirs
  private readonly running: RunningApp

  constructor(running: RunningApp, dirs: TestDirs) {
    this.running = running
    this.app = running.app
    this.page = running.page
    this.dirs = dirs
  }

  close(): Promise<void> {
    return this.running.close()
  }

  get root(): Locator {
    return this.page.locator('html')
  }

  get mirror(): Locator {
    return this.page.getByTestId('terminal-mirror')
  }

  get input(): Locator {
    return this.page.getByTestId('terminal-input')
  }

  get surface(): Locator {
    return this.page.getByTestId('screen')
  }

  get osd(): Locator {
    return this.page.getByTestId('osd')
  }

  get sound(): Locator {
    return this.page.getByRole('switch', { name: 'Sound' })
  }

  /** The settings screen, a dialog over the glass. */
  get settingsPanel(): Locator {
    return this.page.getByRole('dialog', { name: 'Settings' })
  }

  /** The name plate, which opens and closes the settings. */
  get settingsButton(): Locator {
    return this.page.getByRole('button', { name: 'Settings', exact: true })
  }

  /** The switch for the channels; its value is the number of the channel shown. */
  get channelSwitch(): Locator {
    return this.page.getByRole('slider', { name: 'Channel' })
  }

  get radar(): Locator {
    return this.page.getByTestId('radar')
  }

  knob(name: KnobName): Locator {
    return this.page.getByRole('slider', { name })
  }

  /** The switch for the colour of the tube; its value in words is the name of the preset. */
  get phosphorSwitch(): Locator {
    return this.page.getByRole('slider', { name: 'Phosphor' })
  }

  /** The lamp of a preset beside the phosphor switch. A click chooses it. */
  phosphor(id: PhosphorId): Locator {
    return this.page.getByTestId(`phosphor-${id}`)
  }

  async expectPhosphor(id: PhosphorId): Promise<void> {
    await expect(this.phosphorSwitch).toHaveAttribute('aria-valuetext', PHOSPHOR_NAMES[id])
    await expect(this.phosphor(id)).toHaveAttribute('data-state', 'shown')
  }

  /** A programmable key of the chassis, 1..5. */
  key(number: number): Locator {
    return this.page.getByTestId(`key-${number}`)
  }

  led(name: LedName): Locator {
    return this.page.getByTestId(`led-${name}`)
  }

  async writeHome(name: string, content: string): Promise<void> {
    await writeFile(join(this.dirs.home, name), content)
  }

  /** Waits until the tube shows this. */
  async expectScreen(kind: ScreenKind): Promise<void> {
    await expect(this.root).toHaveAttribute('data-screen', kind)
  }

  /** Waits until the glass, the title bar and the mirror belong to this channel, whose shell is at its prompt. */
  async expectChannel(number: number): Promise<void> {
    await expect(this.root).toHaveAttribute('data-channel', String(number))
    await expect(this.channelSwitch).toHaveAttribute('aria-valuenow', String(number))
  }

  /** Lets this many seconds pass for the burn-in and the radar, with nothing happening. */
  passTime(seconds: number): Promise<void> {
    return this.page.evaluate((passed) => { window.retroTermTest?.passTime(passed) }, seconds)
  }

  // Text

  rows(): Promise<string[]> {
    return this.mirror.locator(':scope > div').allTextContents()
  }

  /** The rows that show something, top to bottom. */
  async lines(): Promise<string[]> {
    return (await this.rows()).filter((row) => row.trim() !== '')
  }

  async screenText(): Promise<string> {
    return (await this.rows()).join('\n')
  }

  async lastLine(): Promise<string> {
    return (await this.lines()).at(-1) ?? ''
  }

  async waitForText(expected: string | RegExp, timeout?: number): Promise<void> {
    const poll = expect.poll(() => this.screenText(), timeout === undefined ? {} : { timeout })
    if (typeof expected === 'string') await poll.toContain(expected)
    else await poll.toMatch(expected)
  }

  /** The first row once it is the one that is waited for; the mirror follows a scroll with a delay. */
  async waitForFirstRow(matches: (row: string) => boolean): Promise<string> {
    let first = ''
    await expect
      .poll(async () => {
        first = (await this.rows())[0] ?? ''
        return matches(first)
      })
      .toBe(true)
    return first
  }

  async waitForPrompt(timeout?: number): Promise<void> {
    await expect.poll(() => this.lastLine(), timeout === undefined ? {} : { timeout }).toBe(PROMPT)
  }

  // Keyboard

  typeText(text: string): Promise<void> {
    return this.page.keyboard.type(text)
  }

  press(key: string): Promise<void> {
    return this.page.keyboard.press(key)
  }

  /** Types a command and Enter, without waiting for it to end. Waits for the echo first. */
  async start(command: string): Promise<void> {
    await this.typeText(command)
    await expect.poll(async () => squash(await this.screenText())).toMatch(new RegExp(`${escapeRegExp(squash(command))}$`))
    await this.press('Enter')
  }

  /** Runs a command and returns the screen once the prompt is back. */
  async run(command: string, timeout?: number): Promise<string> {
    await this.start(command)
    await this.waitForPrompt(timeout)
    return this.screenText()
  }

  // State behind the picture

  stats(): Promise<TestStats> {
    return this.page.evaluate(() => {
      if (window.retroTermTest === undefined) throw new Error('window.retroTermTest is missing')
      return window.retroTermTest.stats()
    })
  }

  settings(): Promise<Settings> {
    return this.page.evaluate(() => window.retroTerm.settings.get())
  }

  /** The in-memory clipboard of e2e mode, never the machine's. */
  clipboard(): Promise<string> {
    return this.page.evaluate(() => window.retroTerm.clipboard.readText())
  }

  setClipboard(text: string): Promise<void> {
    return this.page.evaluate((value) => window.retroTerm.clipboard.writeText(value), text)
  }

  shellPids(): number[] {
    const { pid } = this.app.process()
    return pid === undefined ? [] : shellChildPids(pid)
  }

  // Menu. Synthesised keys never reach native accelerators, so the item is clicked in main.

  async menuEntries(): Promise<MenuEntry[]> {
    const items = await this.app.evaluate(({ Menu }) => {
      interface Found {
        path: number[]
        label: string
        accelerator: string | null
        role: string | null
      }
      const found: Found[] = []
      const walk = (menu: Electron.Menu, prefix: number[]): void => {
        menu.items.forEach((item, index) => {
          const path = [...prefix, index]
          if (item.submenu) walk(item.submenu, path)
          else found.push({ path, label: item.label, accelerator: item.accelerator ?? null, role: item.role ?? null })
        })
      }
      const menu = Menu.getApplicationMenu()
      if (menu !== null) walk(menu, [])
      return found
    })
    return items.map(({ path, label, accelerator, role }) => ({
      path,
      label,
      shortcut: accelerator === null ? (ROLE_SHORTCUTS[role?.toLowerCase() ?? ''] ?? null) : normalizeAccelerator(accelerator),
    }))
  }

  private async clickMenuEntry(matches: (entry: MenuEntry) => boolean, description: string): Promise<void> {
    const entry = (await this.menuEntries()).find(matches)
    if (entry === undefined) throw new Error(`No menu item ${description}`)
    await this.app.evaluate(({ Menu, BrowserWindow }, path) => {
      let items = Menu.getApplicationMenu()?.items ?? []
      let target: Electron.MenuItem | undefined
      for (const index of path) {
        target = items[index]
        items = target?.submenu?.items ?? []
      }
      const window = BrowserWindow.getAllWindows()[0]
      const clickable = target as unknown as { click(event: object, window?: Electron.BrowserWindow, contents?: Electron.WebContents): void }
      clickable.click({}, window, window?.webContents)
    }, [...entry.path])
  }

  shortcut(accelerator: string): Promise<void> {
    const wanted = normalizeAccelerator(accelerator)
    return this.clickMenuEntry((entry) => entry.shortcut === wanted, `with the shortcut ${wanted}`)
  }

  menuItem(label: RegExp): Promise<void> {
    return this.clickMenuEntry((entry) => label.test(entry.label), `labelled ${String(label)}`)
  }

  copy(): Promise<void> {
    return this.shortcut('Cmd+C')
  }

  /** Puts `text` on the clipboard and pastes it through the menu. */
  async paste(text: string): Promise<void> {
    await this.setClipboard(text)
    await this.shortcut('Cmd+V')
  }

  command(command: Extract<MenuCommand, 'select-all' | 'clear' | 'cycle-effects'>): Promise<void> {
    const shortcuts = { 'select-all': 'Cmd+A', clear: 'Cmd+K', 'cycle-effects': 'Cmd+Shift+E' }
    return this.shortcut(shortcuts[command])
  }

  // Controls

  /** Sets a knob from the keyboard and gives the keyboard back to the shell. */
  async setKnob(name: KnobName, value: number): Promise<void> {
    const knob = this.knob(name)
    await knob.press('Home')
    for (let step = 0; step < Math.floor(value / 5); step += 1) await knob.press('ArrowUp')
    for (let step = 0; step < value % 5; step += 1) await knob.press('Shift+ArrowUp')
    await expect(knob).toHaveAttribute('aria-valuenow', String(value))
    await knob.press('Escape')
    await expect(this.input).toBeFocused()
  }

  async pickPhosphor(id: PhosphorId): Promise<void> {
    await this.phosphor(id).click()
    await expect(this.root).toHaveAttribute('data-phosphor', id)
  }

  async setEffects(level: Settings['effects']): Promise<void> {
    for (let step = 0; step < 3; step += 1) {
      const current = await this.root.getAttribute('data-effects')
      if (current === level) return
      await this.command('cycle-effects')
      await expect(this.root).not.toHaveAttribute('data-effects', current ?? '')
    }
    await expect(this.root).toHaveAttribute('data-effects', level)
  }

  // Window and picture

  async resizeWindow(width: number, height: number): Promise<void> {
    await this.app.evaluate(({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setSize(size.width, size.height)
    }, { width, height })
    await expect.poll(async () => (await this.stats()).layout.window).toEqual({ width, height })
  }

  /** The window as it is composited, one pixel per CSS px, so layout coordinates address it. */
  async shot(): Promise<Image> {
    return decodePng(await this.page.screenshot({ scale: 'css', omitBackground: true }))
  }

  /**
   * A shot taken once two in a row agree, after transitions and afterglow have ended. Two shots alone may agree in
   * the slow end of a wobble, which still splits the colours, so the signal has to be calm before the second one.
   */
  async settledShot(region?: Region): Promise<Image> {
    let previous = await this.shot()
    await expect
      .poll(async () => {
        const { glitch, flash, roll } = (await this.stats()).signal
        const next = await this.shot()
        const { changed } = difference(previous, next, region)
        previous = next
        return glitch === 0 && flash === 0 && roll === 0 ? changed : 1
      })
      .toBeLessThan(0.002)
    return previous
  }

  /** The middle part of the glass, away from its rounded edge. */
  async glass(): Promise<Region> {
    const { screen } = (await this.stats()).layout
    return { x: screen.x + 20, y: screen.y + 20, width: screen.width - 40, height: screen.height - 40 }
  }

  /** Window coordinates of a cell's drawn centre; `col` may be fractional. */
  async cellPoint(cell: Cell): Promise<{ x: number; y: number }> {
    const { layout, metrics, curvature, sag } = await this.stats()
    return cellCentre(layout, metrics, curvature, cell, sag)
  }

  /** The cell where `text` starts, searching only rows that match `row`. */
  async findCell(text: string, row = /(?:)/): Promise<Cell> {
    let found: Cell | undefined
    await expect
      .poll(async () => {
        const rows = await this.rows()
        const index = rows.findIndex((line) => row.test(line) && line.includes(text))
        found = index < 0 ? undefined : { row: index, col: rows[index]?.indexOf(text) ?? 0 }
        return found
      })
      .toBeDefined()
    if (found === undefined) throw new Error(`"${text}" is not on the screen`)
    return found
  }

  async clickCell(cell: Cell, { withCmd = false, ...options }: { clickCount?: number; withCmd?: boolean } = {}): Promise<void> {
    const point = await this.cellPoint(cell)
    if (withCmd) await this.page.keyboard.down('Meta')
    await this.page.mouse.click(point.x, point.y, options)
    if (withCmd) await this.page.keyboard.up('Meta')
  }

  /** Drags from the left part of one cell to the right part of another, so both are covered. */
  async drag(from: Cell, to: Cell): Promise<void> {
    const start = await this.cellPoint({ row: from.row, col: from.col - 0.35 })
    const end = await this.cellPoint({ row: to.row, col: to.col + 0.35 })
    await this.page.mouse.move(start.x, start.y)
    await this.page.mouse.down()
    await this.page.mouse.move(end.x, end.y, { steps: 8 })
    await this.page.mouse.up()
  }

  /** Turns the wheel over the screen; negative goes back into the scrollback. */
  async wheel(lines: number): Promise<void> {
    const { layout, metrics } = await this.stats()
    await this.page.mouse.move(layout.screen.x + layout.screen.width / 2, layout.screen.y + layout.screen.height / 2)
    await this.page.mouse.wheel(0, lines * metrics.cellHeight)
  }

  /** `stty size` as the shell sees it, next to the grid the app draws. */
  async expectSttyToMatchGrid(): Promise<void> {
    await expect
      .poll(async () => {
        await this.run('clear')
        const size = /^(\d+) (\d+)$/m.exec(await this.run('stty size'))
        const { rows, cols } = (await this.stats()).metrics
        return size === null ? 'no answer' : [Number(size[1]) - rows, Number(size[2]) - cols].join()
      })
      .toBe('0,0')
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
