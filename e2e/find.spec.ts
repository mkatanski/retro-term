import type { Locator } from '@playwright/test'
import { openChannel } from './support/channels'
import { expect, test } from './support/fixtures'
import { commit, compose, pressInsideComposition, typeWithOption } from './support/keys'
import { commandClick, opened } from './support/links'
import { luminance, meanColor } from './support/pixels'
import { cells } from './support/stage'
import { popUp, rightClick } from './support/pop-up'
import type { Terminal } from './support/terminal'

const field = (term: Terminal): Locator => term.page.getByRole('searchbox', { name: 'Find' })
const copyMode = (term: Terminal): Locator => term.page.getByRole('application', { name: 'Copy mode' })
const count = (term: Terminal): Locator => term.page.getByTestId('find-count')
const firstRow = async (term: Terminal): Promise<string> => (await term.rows())[0] ?? ''

/** 200 rows; every fiftieth has a cat. */
const LISTING = 'clear; for i in {1..200}; do (( i % 50 )) && echo "row $i" || echo "cat $i"; done'

async function openFind(term: Terminal, text = ''): Promise<void> {
  await term.shortcut('Cmd+F')
  await expect(field(term)).toBeFocused()
  if (text !== '') await term.typeText(text)
}

/** The rows that are shown contain this. */
const expectInView = (term: Terminal, text: string): Promise<void> => expect.poll(() => term.rows()).toContain(text)

test('FIND-01 typing narrows the search at once and the matches are counted, over wrapped rows, too', async ({ term }) => {
  await term.run('clear; s=; repeat 50 s+=abcde; print -r -- "${s}needle${s}"; echo Needle needles')
  await openFind(term, 'need')
  await expect(count(term)).toHaveText('3 of 3')
  await term.typeText('les')
  await expect(count(term)).toHaveText('1 of 1')
  await term.typeText('x')
  await expect(count(term)).toHaveText('No matches')
  await term.shortcut('Cmd+A')
  await term.typeText('Needle')
  await expect(count(term), 'FIND-04 a capital counts').toHaveText('1 of 1')
  await term.shortcut('Cmd+A')
  const { cols } = (await term.stats()).metrics
  await term.typeText('abcde'.repeat(Math.ceil(cols / 5) + 1))
  await expect(count(term), 'longer than a row').not.toHaveText('No matches')
  await expect(count(term)).toHaveText(/^\d+ of \d+$/)
})

test('FIND-01 the matches are lit, the current one most of all', async ({ launch }) => {
  const term = await launch({ settings: { effects: 'off', interference: 0, brightness: 60 } })
  await term.run('clear; echo "           cat"; echo; echo "           cat"; echo')
  const older = await term.findCell('cat', /^ +cat$/)
  const light = async (row: number): Promise<number> => luminance(meanColor(await term.shot(), await cells(term, older.col, row, 3, 1)))
  const dark = await light(older.row)
  await openFind(term, 'cat')
  await expect(count(term)).toHaveText('2 of 2')
  await expect.poll(async () => (await light(older.row)) > dark * 1.2).toBe(true)
  await expect.poll(async () => (await light(older.row + 2)) > (await light(older.row)) * 1.3, 'the current one is inverse').toBe(true)
  await term.press('Escape')
  await expect.poll(async () => Math.abs((await light(older.row)) - dark) < dark * 0.1).toBe(true)
})

test('FIND-05 Up and Cmd+G go to older matches, Down and Cmd+Shift+G to newer ones, around the ends', async ({ term }) => {
  await term.run(LISTING)
  await openFind(term, 'cat ')
  await expect(count(term)).toHaveText('4 of 4')
  await expectInView(term, 'cat 200')
  for (const [number, cat] of [[3, 150], [2, 100], [1, 50], [4, 200]] as const) {
    await term.press('ArrowUp')
    await expect(count(term)).toHaveText(`${number} of 4`)
    await expectInView(term, `cat ${cat}`)
  }
  await term.press('ArrowDown')
  await expect(count(term)).toHaveText('1 of 4')
  await expectInView(term, 'cat 50')
  await term.shortcut('Cmd+Shift+G')
  await expect(count(term)).toHaveText('2 of 4')
  await term.shortcut('Cmd+G')
  await expect(count(term)).toHaveText('1 of 4')
  await term.copy()
  await expect.poll(() => term.clipboard(), 'nothing is selected in the field').toBe('cat ')
  await term.typeText('5')
  await expect(count(term), 'the caret has stayed at the end').toHaveText('1 of 1')
})

test('FIND-06 Return takes the current match into copy mode, where Cmd+C and y copy it', async ({ term }) => {
  await term.run(LISTING)
  await openFind(term, 'cat ')
  await expect(count(term)).toHaveText('4 of 4')
  await term.press('Enter')
  await expect(copyMode(term)).toBeFocused()
  await expect(field(term)).toBeHidden()
  await expectInView(term, 'cat 200')
  await term.copy()
  await expect.poll(() => term.clipboard()).toBe('cat ')
  await term.setClipboard('')
  await term.press('y')
  await expect.poll(() => term.clipboard()).toBe('cat ')
  await expect(term.input).toBeFocused()
  await expect.poll(() => term.lastLine()).toBe('ready>')
})

test('FIND-07 after Return one Escape leaves the match in view, and nothing lit or selected', async ({ term }) => {
  await term.run(LISTING)
  await openFind(term, 'cat 1')
  await expect(count(term)).toHaveText('2 of 2')
  await term.press('ArrowUp')
  await expectInView(term, 'cat 100')
  await term.press('Enter')
  await expect(copyMode(term)).toBeFocused()
  await term.press('Escape')
  await expect(term.input).toBeFocused()
  await expectInView(term, 'cat 100')
  await term.setClipboard('as before')
  await term.copy()
  await expect.poll(() => term.clipboard()).toBe('as before')
  await term.run('echo still here')
})

test('FIND-08 Cmd+G without the line opens copy mode at the next match of the last search', async ({ term }) => {
  await term.run(LISTING)
  await term.shortcut('Cmd+G')
  await expect(field(term), 'nothing was looked for yet').toBeFocused()
  await term.typeText('cat ')
  await expect(count(term)).toHaveText('4 of 4')
  await term.press('Escape')
  await expect(term.input).toBeFocused()
  await term.shortcut('Cmd+G')
  await expect(copyMode(term)).toBeFocused()
  await term.shortcut('Cmd+G')
  await expectInView(term, 'cat 150')
  await term.shortcut('Cmd+Shift+G')
  await expectInView(term, 'cat 200')
  await term.copy()
  await expect.poll(() => term.clipboard()).toBe('cat ')
  await term.setClipboard('')
  await term.press('Escape')
  await term.copy()
  await term.run('echo still here')
  expect(await term.clipboard(), 'no selection is left behind').toBe('')
})

test('FIND-03 Escape puts the view back where it was, and nothing that was typed reached the shell', async ({ term }) => {
  await term.run(LISTING)
  await term.wheel(-40)
  const before = await term.waitForFirstRow((row) => row.startsWith('row') && row !== 'row 200')
  await openFind(term, 'cat 50')
  await expectInView(term, 'cat 50')
  await term.press('ArrowLeft')
  await term.press('Tab')
  await term.press('Escape')
  await expect(field(term)).toBeHidden()
  await expect.poll(() => firstRow(term)).toBe(before)
  await expect(term.input).toBeFocused()
  await term.press('Enter')
  await expect.poll(async () => (await term.lines()).slice(-2), 'the prompt was empty').toEqual(['ready>', 'ready>'])
})

test('FIND-03 output goes on being read and counted while the line is open', async ({ term }) => {
  await term.run('clear')
  await term.start('for i in 1 2 3 4 5 6; do sleep 0.4; echo "tick $i"; done')
  await openFind(term, 'tick')
  await expect(count(term)).toHaveText(/ of 7$/, { timeout: 10_000 })
  await term.press('Escape')
  await term.waitForPrompt()
})

test('FIND-01 the text under the line can be reached, with the mouse, too', async ({ term }) => {
  await term.run('clear; seq 1 100')
  await term.typeText('echo lowest')
  await openFind(term)
  const { rows } = (await term.stats()).metrics
  await term.clickCell({ row: rows - 1, col: 7 }, { clickCount: 2 })
  await expect(field(term), 'the line is no text of the terminal').toBeFocused()
  await term.wheel(3)
  const lowest = { row: rows - 2, col: 'ready> echo '.length + 1 }
  await expect
    .poll(async () => {
      await term.clickCell(lowest, { clickCount: 2 })
      await term.copy()
      return term.clipboard()
    })
    .toBe('lowest')
  await expect(field(term)).toBeFocused()
})

test('FIND-01 LINK-01 links under the lifted text open where they are seen', async ({ term }) => {
  await term.run('clear; seq 1 100')
  await term.typeText('echo https://example.com/lowest')
  await openFind(term)
  const { rows } = (await term.stats()).metrics
  await term.clickCell({ row: 3, col: 7 })
  await term.wheel(3)
  await expect.poll(async () => {
    await commandClick(term, { row: rows - 2, col: 'ready> echo https'.length })
    return opened(term)
  }).toContain('address https://example.com/lowest')
})

test('FIND-01 INPUT-12 the menu knows no link where the line covers it', async ({ term }) => {
  const { rows } = (await term.stats()).metrics
  await term.run('clear; repeat 200 echo https://example.com/x')
  await term.typeText('echo https://example.com/lowest')
  const covered = { row: rows - 1, col: 'ready> echo https'.length }
  const labels = async (): Promise<readonly string[]> => (await popUp(term)).labels.slice(0, 1)
  await expect.poll(() => term.rows().then((shown) => shown.at(-1))).toContain('lowest')
  await rightClick(term, covered)
  await expect.poll(labels).toEqual(['Open Link'])
  await openFind(term)
  await rightClick(term, covered)
  await expect.poll(labels).toEqual(['Copy'])
  await rightClick(term, { ...covered, row: rows - 3, col: 5 })
  await expect.poll(labels).toEqual(['Open Link'])
})

test('FIND-01 FIND-03 CTRL-09 the key of the search opens the line, is lit meanwhile, and closes it', async ({ term }) => {
  await term.run('clear; echo needle')
  await expect(term.key(2)).toHaveAttribute('aria-pressed', 'false')
  await term.key(2).click()
  await expect(field(term)).toBeFocused()
  await expect(term.key(2)).toHaveAttribute('aria-pressed', 'true')
  await term.typeText('needle')
  await expect(count(term)).toHaveText('1 of 1')
  await term.key(2).click()
  await expect(field(term)).toBeHidden()
  await expect(term.input).toBeFocused()
  await expect(term.key(2)).toHaveAttribute('aria-pressed', 'false')
})

test('FIND-01 Polish letters, dead keys and input methods work in the line', async ({ term }) => {
  await term.run('clear; echo zażółć 日本 日本')
  await openFind(term, 'za')
  await typeWithOption(term.page, 'żółć')
  await expect(field(term)).toHaveValue('zażółć')
  await expect(count(term)).toHaveText('1 of 1')
  await term.shortcut('Cmd+A')
  await compose(term.page, 'にほ')
  await pressInsideComposition(term.page, 'Enter')
  await commit(term.page, '日本')
  await expect(field(term)).toHaveValue('日本')
  await expect(count(term), 'Return belonged to the input method').toHaveText('2 of 2')
  await term.press('Escape')
  await expect.poll(() => term.lastLine()).toBe('ready>')
})

test('FIND-01 the menu pastes into the line', async ({ term }) => {
  await term.run('clear; echo a dog')
  await openFind(term)
  await term.paste('a dog')
  await expect(field(term)).toHaveValue('a dog')
  await expect(count(term)).toHaveText('1 of 1')
  await term.press('Escape')
  await expect.poll(() => term.lastLine()).toBe('ready>')
})

test('FIND-03 another channel, the settings and the radar close the line and leave the terminal as it was', async ({ term }) => {
  await term.run(LISTING)
  const before = await firstRow(term)
  await openFind(term, 'cat 50')
  await expectInView(term, 'cat 50')
  await openChannel(term, 2)
  await expect(field(term)).toBeHidden()
  await expect(term.input).toBeFocused()
  await term.run('echo second')
  await openFind(term)
  await expect(field(term), 'the last search is offered again').toHaveValue('cat 50')
  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  await expect(field(term)).toBeHidden()
  await expect.poll(() => firstRow(term)).toBe(before)

  await openFind(term, 'cat 50')
  await expectInView(term, 'cat 50')
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await expect(field(term)).toBeHidden()
  await term.shortcut('Cmd+F')
  await expect(field(term), 'not over the settings').toBeHidden()
  await term.shortcut('Cmd+,')
  await term.expectScreen('terminal')
  await expect(term.input).toBeFocused()
  await expect.poll(() => firstRow(term)).toBe(before)

  await openFind(term, 'cat 50')
  await expectInView(term, 'cat 50')
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await expect(field(term)).toBeHidden()
  await term.press('x')
  await term.expectScreen('terminal')
  await expect(term.input).toBeFocused()
  await expect.poll(() => firstRow(term)).toBe(before)
  await term.run('echo fine')
})

test('FIND-04 ten thousand lines are searched while the shell goes on answering', async ({ term }) => {
  await term.run('clear; seq 1 12000', 30_000)
  await openFind(term, '99')
  await expect(count(term)).toHaveText(/^\d+ of \d+$/)
  const longest = await term.page.evaluate(async () => {
    const field = document.querySelector<HTMLInputElement>('[data-testid="find"]')
    if (field === null) throw new Error('No field')
    let longest = 0
    for (const text of ['9', '1', '12', '2', '0']) {
      field.value = text
      const startedAt = performance.now()
      field.dispatchEvent(new InputEvent('input', { bubbles: true }))
      longest = Math.max(longest, performance.now() - startedAt)
      await new Promise((resolve) => { setTimeout(resolve, 100) })
    }
    return longest
  })
  expect(longest, 'a key does not wait for the search').toBeLessThan(8)
})
