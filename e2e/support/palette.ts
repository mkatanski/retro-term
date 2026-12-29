import { expect, type Locator } from '@playwright/test'
import type { Terminal } from './terminal'

export const paletteField = (term: Terminal): Locator => term.page.getByRole('combobox', { name: 'Command palette' })
export const paletteList = (term: Terminal): Locator => term.page.getByRole('listbox', { name: 'Commands, channels and settings' })
export const markedOption = (term: Terminal): Locator => paletteList(term).getByRole('option', { selected: true })

/** Opens it and types into it. An order of the menu goes through main and a key does not, so a key that does not wait may be there first. */
export async function openPalette(term: Terminal, text = ''): Promise<void> {
  await term.shortcut('Cmd+Shift+P')
  await expect(paletteField(term)).toBeFocused()
  // The options come with the picture.
  await expect(markedOption(term)).toBeVisible()
  if (text !== '') await term.typeText(text)
}
