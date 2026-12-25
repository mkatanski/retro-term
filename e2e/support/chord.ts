import type { Page } from '@playwright/test'
import { normalizeAccelerator } from './accelerator'
import type { Terminal } from './terminal'

const CODES: Readonly<Record<string, string>> = {
  '-': 'Minus', '=': 'Equal', '[': 'BracketLeft', ']': 'BracketRight', '\\': 'Backslash', ';': 'Semicolon', "'": 'Quote', ',': 'Comma',
  '.': 'Period', '/': 'Slash', '`': 'Backquote', Esc: 'Escape', Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight',
}
const MODIFIERS: Readonly<Record<string, string>> = { Cmd: 'Meta', Ctrl: 'Control', Alt: 'Alt', Shift: 'Shift' }

const codeOf = (key: string): string => CODES[key] ?? (/^[A-Z]$/.test(key) ? `Key${key}` : /^\d$/.test(key) ? `Digit${key}` : key)

/** Presses the keys of an accelerator. They reach the page and nobody else. */
export async function pressKeys(page: Page, accelerator: string): Promise<void> {
  const high = /^F(1[3-9]|20)$/.exec(accelerator)
  // Playwright knows no function keys beyond F12.
  if (high !== null) await pressRaw(page, { code: accelerator, key: accelerator, windowsVirtualKeyCode: 111 + Number(high[1]) })
  else await page.keyboard.press(accelerator.split('+').map((part) => MODIFIERS[part] ?? codeOf(part)).join('+'))
}

export interface RawKey {
  readonly code: string
  readonly key: string
  readonly windowsVirtualKeyCode: number
  /** 1 Option, 2 Control, 4 Command, 8 Shift, added up. */
  readonly modifiers?: number
}

/** One key exactly as given, for layouts on which a key types something else than its name. */
export async function pressRaw(page: Page, key: RawKey): Promise<void> {
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('Input.dispatchKeyEvent', { ...key, type: 'rawKeyDown' })
    await session.send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' })
  } finally {
    await session.detach()
  }
}

/** Who took a shortcut: the global one, something on the page, or the menu. */
export type Taker = 'global' | 'page' | 'menu' | 'nobody'

/**
 * Presses a shortcut as somebody at a Mac would. Test keys end at the page, so the rest of their way is walked here:
 * macOS gives the global shortcut to the app first, then the page hears the keys, and what it leaves alone goes to
 * the menu, unless that has been told to ignore the keyboard.
 */
export async function strike(term: Terminal, accelerator: string): Promise<Taker> {
  const isGlobal = await term.app.evaluate((_electron, wanted) => globalThis.retroTermMain?.shortcuts.press(wanted) ?? false, accelerator)
  if (isGlobal) return 'global'

  const heard = await term.page.evaluateHandle(() => {
    const result = { isFree: false }
    addEventListener('keydown', function listen(event) {
      if (['Meta', 'Control', 'Alt', 'Shift'].includes(event.key)) return
      removeEventListener('keydown', listen)
      result.isFree = !event.defaultPrevented
    })
    return result
  })
  await pressKeys(term.page, accelerator)
  if (!(await heard.evaluate(({ isFree }) => isFree))) return 'page'

  const isDeaf = await term.app.evaluate(() => globalThis.retroTermMain?.recordsShortcut ?? false)
  const wanted = normalizeAccelerator(accelerator)
  if (isDeaf || !(await term.menuEntries()).some((entry) => entry.shortcut === wanted)) return 'nobody'
  await term.shortcut(accelerator)
  return 'menu'
}
