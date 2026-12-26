import { mkdir, realpath, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from './support/fixtures'
import type { Cell } from './support/geometry'
import { pointAt } from './support/links'
import { closeMenu, lookedUp, selection, textAt } from './support/look-up'
import { choose, popUp, rightClick } from './support/pop-up'
import type { Terminal } from './support/terminal'

const OUTPUT = /^(?!ready>)/

/** The entries above Copy, once the menu over this cell is open. */
async function entriesAt(term: Terminal, cell: Cell): Promise<readonly string[]> {
  const { shown } = await popUp(term)
  await rightClick(term, cell)
  await expect.poll(async () => (await popUp(term)).shown).toBe(shown + 1)
  const { labels } = await popUp(term)
  return labels.slice(0, labels.indexOf('Copy')).filter((label) => label !== '-')
}

const print = (term: Terminal, text: string): Promise<string> => term.run(`clear; print -r -- ${JSON.stringify(text)}`)

test('APP-16 the menu looks up the word under the pointer, which is selected where it is drawn', async ({ term }) => {
  await print(term, 'the zażółć 1234')
  const start = await term.findCell('zażółć', OUTPUT)
  expect(await entriesAt(term, { row: start.row, col: start.col + 2 })).toEqual(['Look Up "zażółć"'])
  expect(await lookedUp(term)).toEqual([])

  const { text, place } = await selection(term)
  expect(text).toBe('zażółć')
  const { metrics } = await term.stats()
  const first = await term.cellPoint(start)
  const last = await term.cellPoint({ row: start.row, col: start.col + 5 })
  expect(Math.abs((place?.x ?? 0) - (first.x - metrics.cellWidth / 2))).toBeLessThan(3)
  expect(Math.abs((place?.x ?? 0) + (place?.width ?? 0) - (last.x + metrics.cellWidth / 2))).toBeLessThan(3)
  expect(place?.y).toBeLessThan(first.y)
  expect((place?.y ?? 0) + (place?.height ?? 0)).toBeGreaterThan(first.y)

  await choose(term, 'Look Up "zażółć"')
  expect(await lookedUp(term)).toEqual(['define zażółć'])
  // A number and a blank are no words.
  expect(await entriesAt(term, { row: start.row, col: start.col + 8 })).toEqual([])
  expect(await entriesAt(term, { row: start.row, col: start.col + 6 })).toEqual([])
  expect(await lookedUp(term)).toHaveLength(1)
})

test('APP-16 whoever has looked up a word types on as before', async ({ term }) => {
  await print(term, 'dictionary')
  const word = await term.findCell('dictionary', OUTPUT)
  await term.typeText('echo ')
  await entriesAt(term, word)
  // The first key counts, with the menu closed and without.
  await term.typeText('a')
  await entriesAt(term, word)
  await closeMenu(term)
  await term.typeText('b')
  await entriesAt(term, word)
  await choose(term, 'Look Up "dictionary"')
  await term.typeText('c')
  await expect(term.input).toBeFocused()
  await term.waitForText(/^ready> echo abc$/m)
  // The word is no lid over the text: a click on it selects as ever.
  await entriesAt(term, word)
  await term.clickCell({ row: word.row, col: word.col + 3 }, { clickCount: 2 })
  await term.copy()
  await expect.poll(() => term.clipboard()).toBe('dictionary')
  expect((await selection(term)).text).toBe('')
})

test('APP-16 the menu shows a file that exists in Quick Look, from the folder of the shell', async ({ term }) => {
  const home = await realpath(term.dirs.home)
  const work = join(home, 'work')
  await mkdir(join(work, 'src'), { recursive: true })
  await term.writeHome('work/src/app.ts', 'x')
  await term.writeHome('work/my notes.txt', 'x')
  await term.writeHome('own.txt', 'x')
  await term.run('cd work')
  const check = async (text: string, part: string, label: string, path: string): Promise<void> => {
    await print(term, text)
    const entries = await entriesAt(term, await term.findCell(part, OUTPUT))
    expect(entries.at(-1), text).toBe(label)
    await choose(term, label)
    await expect.poll(async () => (await lookedUp(term)).at(-1)).toBe(`preview ${path}`)
  }
  const app = `${join(work, 'src/app.ts')} as app.ts`
  await check('src/app.ts:12:7: error', 'app', 'Quick Look "app.ts"', app)
  await check(`(${join(work, 'src/app.ts')})`, 'app', 'Quick Look "app.ts"', app)
  await check('see my notes.txt there', 'notes', 'Quick Look "my notes.txt"', `${join(work, 'my notes.txt')} as my notes.txt`)
  await check('~/own.txt', 'own', 'Quick Look "own.txt"', `${join(home, 'own.txt')} as own.txt`)
  await check('src', 'src', 'Quick Look "src"', `${join(work, 'src')} as src`)
})

test('APP-16 the menu names no file that is not there, or that is on another host', async ({ term }) => {
  await term.writeHome('notes.txt', 'x')
  await print(term, 'notes.txt other.txt')
  const other = await term.findCell('other.txt', OUTPUT)
  expect(await entriesAt(term, other)).toEqual(['Look Up "other"'])
  const file = await term.findCell('notes.txt', OUTPUT)
  expect(await entriesAt(term, file)).toEqual(['Look Up "notes"', 'Quick Look "notes.txt"'])
  // Gone while the menu is open. It stays away: nothing tells when the app has looked for it.
  await rm(join(term.dirs.home, 'notes.txt'))
  await choose(term, 'Quick Look "notes.txt"')
  await term.writeHome('letter.txt', 'x')

  // As a shell on the other end of ssh would.
  await term.start(String.raw`clear; printf '\e]7;file://elsewhere.example%s\a' "$HOME"; print letter.txt; cat`)
  await term.waitForText(/^letter\.txt$/m)
  expect(await entriesAt(term, await term.findCell('letter.txt', OUTPUT))).toEqual(['Look Up "letter"'])
  expect(await lookedUp(term)).toEqual([])
})

test('APP-16 the word under the pointer lies on the glass for a force click, which macOS and Chromium answer', async ({ term }) => {
  await print(term, 'one dictionary 1234')
  const start = await term.findCell('dictionary', OUTPUT)
  const point = await term.cellPoint({ row: start.row, col: start.col + 9 })
  expect(await textAt(term, point)).toBe('')
  await pointAt(term, { row: start.row, col: start.col + 9 })
  await expect.poll(() => textAt(term, point)).toBe('dictionary')
  await pointAt(term, { row: start.row, col: start.col + 12 })
  await expect.poll(() => textAt(term, point)).toBe('')
  // Not on another screen, whatever lay there before.
  await pointAt(term, { row: start.row, col: start.col + 9 })
  await expect.poll(() => textAt(term, point)).toBe('dictionary')
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await expect.poll(() => term.surface.evaluate((surface) => surface.shadowRoot?.textContent)).toBe('')
  expect(await lookedUp(term)).toEqual([])
})

test('APP-16 SEL-01 in copy mode the word is the one that is drawn under the pointer', async ({ term }) => {
  const { rows } = (await term.stats()).metrics
  await term.run('clear; for i in alpha beta gamma delta; do repeat 30 echo $i; done')
  await term.shortcut('Cmd+Shift+C')
  await expect(term.page.getByRole('application', { name: 'Copy mode' })).toBeFocused()
  await term.press('g')
  await term.waitForFirstRow((row) => row === 'alpha' || row.startsWith('ready>'))
  const shown = await term.rows()
  const row = Math.min(rows - 4, shown.lastIndexOf('alpha'))
  expect(await entriesAt(term, { row, col: 2 })).toEqual(['Look Up "alpha"'])
  await choose(term, 'Look Up "alpha"')
  await term.press('q')
  await expect(term.input).toBeFocused()
  await term.run('echo untouched')
  expect(await lookedUp(term)).toEqual(['define alpha'])
})

test('APP-16 FIND-01 with the find line open, the menu pastes into its field although it knows a word', async ({ term }) => {
  await print(term, 'alpha beta')
  const word = await term.findCell('beta', OUTPUT)
  await term.setClipboard('beta')
  await term.shortcut('Cmd+F')
  const field = term.page.getByRole('searchbox')
  await expect(field).toBeFocused()
  await term.typeText('alpha ')
  expect(await entriesAt(term, word)).toEqual(['Look Up "beta"'])
  await choose(term, 'Paste')
  await expect(field).toHaveValue('alpha beta')
})
