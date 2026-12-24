import type { CDPSession, Page } from '@playwright/test'

const ALT = 1

async function withSession(page: Page, use: (session: CDPSession) => Promise<void>): Promise<void> {
  const session = await page.context().newCDPSession(page)
  try {
    await use(session)
  } finally {
    await session.detach()
  }
}

/** Option+letter as the macOS Polish layout delivers it: the Alt modifier and the composed letter. */
export function typeWithOption(page: Page, letters: string): Promise<void> {
  return withSession(page, async (session) => {
    for (const letter of letters) {
      const base = letter.normalize('NFD')[0] ?? letter
      const latin = letter === 'ł' ? 'l' : letter === 'Ł' ? 'L' : base
      const physical = letter.toLowerCase() === 'ź' ? 'x' : latin.toLowerCase()
      const modifiers = letter === letter.toUpperCase() ? ALT | 8 : ALT
      const event = {
        modifiers,
        key: letter,
        code: `Key${physical.toUpperCase()}`,
        windowsVirtualKeyCode: physical.toUpperCase().charCodeAt(0),
      }
      await session.send('Input.dispatchKeyEvent', { ...event, type: 'keyDown', text: letter, unmodifiedText: physical })
      await session.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' })
    }
  })
}

/** Shows `text` as the input method's uncommitted composition. */
export function compose(page: Page, text: string): Promise<void> {
  return withSession(page, async (session) => {
    await session.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
  })
}

export function commit(page: Page, text: string): Promise<void> {
  return withSession(page, async (session) => {
    await session.send('Input.insertText', { text })
  })
}

/** A key pressed while the input method owns the keyboard: macOS reports key code 229. */
export function pressInsideComposition(page: Page, key: 'Enter' | 'Backspace' | 'ArrowLeft'): Promise<void> {
  return withSession(page, async (session) => {
    await session.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: 229 })
    await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key })
  })
}
