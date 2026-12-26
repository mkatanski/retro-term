import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator } from '@playwright/test'
import { openChannel } from './support/channels'
import { expect, test } from './support/fixtures'
import { luminance, meanColor } from './support/pixels'
import { cells } from './support/stage'
import type { Terminal } from './support/terminal'

const mode = (term: Terminal): Locator => term.page.getByRole('application', { name: 'Copy mode' })
const said = (term: Terminal): Locator => term.page.getByTestId('copy-line')

async function openCopyMode(term: Terminal): Promise<void> {
  await term.shortcut('Cmd+Shift+C')
  await expect(mode(term)).toBeFocused()
}

async function keys(term: Terminal, names: readonly string[]): Promise<void> {
  for (const name of names) await term.press(name)
}

const expectClipboard = (term: Terminal, text: string): Promise<void> => expect.poll(() => term.clipboard()).toBe(text)
/** Nothing of what was pressed has come to the shell. */
async function expectEmptyPrompt(term: Terminal): Promise<void> {
  await expect(term.input).toBeFocused()
  await term.run('echo untouched')
  await expect.poll(async () => (await term.lines()).slice(-3)).toEqual(['ready> echo untouched', 'untouched', 'ready>'])
}

const LISTING = 'clear; seq 1 100; print -r -- "alpha beta(gamma) delta"'

test('SEL-01 SEL-04 copy mode reads the text with keys, y copies and ends it, and the shell hears nothing', async ({ term }) => {
  await term.run(LISTING)
  await openCopyMode(term)
  await expect(said(term)).toHaveText('Copy mode')
  await keys(term, ['k', '0', 'w', 'v', 'e', 'y'])
  await expectClipboard(term, 'beta')
  await expect(term.osd).toHaveText('COPIED')
  await expect(said(term)).toHaveText('Copy mode ended')
  await expectEmptyPrompt(term)
})

test('SEL-01 the view stays on its text while output arrives', async ({ term }) => {
  await term.run('clear; seq 1 100')
  await term.start('for i in 1 2 3 4 5 6; do sleep 0.3; echo "tick $i"; done; touch ~/all-ticks')
  await openCopyMode(term)
  const { rows } = (await term.stats()).metrics
  await term.press('PageUp')
  const top = await term.waitForFirstRow((row) => Number(row) < 100 - rows)
  await expect.poll(() => existsSync(join(term.dirs.home, 'all-ticks'))).toBe(true)
  expect((await term.rows())[0]).toBe(top)
  await term.press('q')
  await expect(term.input).toBeFocused()
})

test('SEL-02 the ends of the scrollback, prompts and pages are a key away', async ({ term }) => {
  await term.run('clear; echo first; seq 1 200')
  await term.run('echo second')
  await openCopyMode(term)
  await term.press('g')
  await term.waitForFirstRow((row) => row.includes('echo first') || row === 'first')
  await term.press('Shift+G')
  await expect.poll(() => term.rows()).toContain('second')
  await keys(term, ['[', 'Shift+Y'])
  await expectClipboard(term, 'ready> echo second')
  await openCopyMode(term)
  await keys(term, ['PageUp', 'Control+u'])
  await expect.poll(() => term.rows()).not.toContain('second')
  await term.press('Escape')
})

test('SEL-03 whole lines and Shift with an arrow', async ({ term }) => {
  await term.run(LISTING)
  await openCopyMode(term)
  await keys(term, ['k', 'Shift+V', 'k', 'y'])
  await expectClipboard(term, '100\nalpha beta(gamma) delta')
  await openCopyMode(term)
  await keys(term, ['k', '0', 'Shift+ArrowRight', 'Shift+ArrowRight'])
  await term.copy()
  await expectClipboard(term, 'al')
  await expect(mode(term), 'Cmd+C copies and stays').toBeFocused()
  await term.press('Alt+Shift+ArrowRight')
  await term.press('y')
  await expectClipboard(term, 'alpha')
  await expectEmptyPrompt(term)
})

test('SEL-05 the mouse selects in the mode, and the keys go on from there', async ({ term }) => {
  await term.run(LISTING)
  const beta = await term.findCell('beta', /^alpha/)
  await openCopyMode(term)
  const lifted = await term.findCell('beta', /^alpha/)
  await term.drag({ ...beta, row: lifted.row - 1 }, { row: lifted.row - 1, col: beta.col + 3 })
  await keys(term, ['l', 'y'])
  await expectClipboard(term, 'beta(')
  await expectEmptyPrompt(term)
})

test('SEL-06 SEL-07 y copies what the mouse has selected, once, and typing lets go of it', async ({ launch }) => {
  const term = await launch({ settings: { effects: 'off', interference: 0, brightness: 60 } })
  await term.run('clear; echo; echo "     needle"; echo')
  const needle = await term.findCell('needle', /^ +needle$/)
  const light = async (): Promise<number> => luminance(meanColor(await term.shot(), await cells(term, needle.col, needle.row, 6, 1)))
  const dark = await light()
  const select = async (): Promise<void> => {
    await term.clickCell(needle, { clickCount: 2 })
    await expect.poll(async () => (await light()) > dark * 1.3).toBe(true)
  }
  const expectDark = (): Promise<void> => expect.poll(async () => Math.abs((await light()) - dark) < dark * 0.1).toBe(true)
  await select()
  await term.press('y')
  await expectClipboard(term, 'needle')
  await expectDark()
  await term.press('y')
  await expect.poll(() => term.lastLine()).toBe('ready> y')
  await select()
  await term.typeText('es')
  await expect.poll(() => term.lastLine()).toBe('ready> yes')
  await expectDark()
  await select()
  await term.copy()
  await term.press('y')
  await expect.poll(() => term.lastLine(), 'it was copied already').toBe('ready> yesy')
})

test('SEL-06 with the setting off y is always for the shell', async ({ launch }) => {
  const term = await launch({ settings: { selectionKeys: false } })
  await term.run('clear; echo needle')
  await term.clickCell(await term.findCell('needle', /^needle$/), { clickCount: 2 })
  await term.press('y')
  await expect.poll(() => term.lastLine()).toBe('ready> y')
})

test('SEL-08 another channel, the settings, the find line and an erased screen end the mode', async ({ term }) => {
  await term.run(LISTING)
  await openCopyMode(term)
  await term.press('v')
  await openChannel(term, 2)
  await expect(mode(term)).toBeHidden()
  await expect(term.input).toBeFocused()
  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  await term.setClipboard('none')
  await term.copy()

  await openCopyMode(term)
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await expect(mode(term)).toBeHidden()
  await term.shortcut('Cmd+,')
  await term.expectScreen('terminal')

  await openCopyMode(term)
  await term.press('/')
  await expect(term.page.getByRole('searchbox', { name: 'Find' })).toBeFocused()
  await term.press('Escape')

  await openCopyMode(term)
  await term.shortcut('Cmd+K')
  await expect(mode(term)).toBeHidden()
  await term.run('echo untouched')
  expect(await term.clipboard(), 'nothing was selected in the channel that was left').toBe('none')
})

test('SEL-09 a screen reader hears what is selected', async ({ term }) => {
  await term.run(LISTING)
  await openCopyMode(term)
  await keys(term, ['k', '0', 'v', 'e'])
  await expect(said(term)).toHaveText('alpha')
  await term.press('Escape')
  await expect(said(term)).toHaveText('Copy mode ended')
})
