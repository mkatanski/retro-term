import { existsSync } from 'node:fs'
import type { UnderlinedText } from '../src/renderer/contracts/test-api'
import { expect, test } from './support/fixtures'
import type { Terminal } from './support/terminal'

const FAMILY = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}'
const FLAG = '\u{1f1f5}\u{1f1f1}'
const THUMB = '\u{1f44d}\u{1f3fd}'
const HEART = '\u2764\ufe0f'

const NVIM = ['/opt/homebrew/bin/nvim', '/usr/local/bin/nvim'].find((path) => existsSync(path))
/** Neovim's own light red for errors. */
const ERROR_COLOR = 0xffc0b9

const underlined = (term: Terminal): Promise<readonly UnderlinedText[]> => term.page.evaluate(() => window.retroTermTest?.underlined() ?? [])

test('TEXT-08 an emoji of several characters takes two columns, whatever it is made of', async ({ term }) => {
  await term.writeHome('column.zsh', `printf '\\r%s\\e[6n' "$1"\nIFS=';' read -rs -d R row col\nprint -r -- " column=$col"\n`)
  await term.writeHome('columns.zsh', `for sign in $'${FAMILY}' $'${FLAG}' $'${THUMB}' $'${HEART}'; do zsh column.zsh $sign; done\n`)
  await term.run('clear')
  const screen = await term.run('zsh columns.zsh')
  expect(screen.match(/column=\d+/g)).toEqual(['column=3', 'column=3', 'column=3', 'column=3'])
})

test('TEXT-10 a sign is selected and copied whole, whichever half of it the pointer meets', async ({ term }) => {
  await term.writeHome('signs.txt', `a ${FAMILY}${FLAG} ${THUMB} b\n`)
  await term.run('clear; cat signs.txt')
  const { row } = await term.findCell('a ', /^a .* b$/)
  expect((await term.rows())[row]).toBe(`a ${FAMILY}${FLAG} ${THUMB} b`)
  for (const [from, to, expected] of [[2, 3, FAMILY], [3, 4, `${FAMILY}${FLAG}`], [5, 4, FLAG], [7, 8, THUMB], [0, 10, `a ${FAMILY}${FLAG} ${THUMB} b`]] as const) {
    await term.drag({ row, col: from }, { row, col: to })
    await term.copy()
    await expect.poll(() => term.clipboard(), `columns ${from} to ${to}`).toBe(expected)
  }
})

test('TEXT-10 signs at the edge of the screen move on as a whole and are copied without a break', async ({ term }) => {
  const line = `${FAMILY}${FLAG}x${THUMB}${HEART}`.repeat(40)
  await term.writeHome('edge.txt', `${line}\n`)
  await term.run('clear; cat edge.txt')
  const { width, height } = (await term.stats()).layout.window
  for (const wider of [0, 57, 131]) {
    await term.resizeWindow(width + wider, height)
    await term.waitForPrompt()
    await term.command('select-all')
    await term.copy()
    await expect.poll(async () => (await term.clipboard()).split('\n').find((row) => row.includes(FAMILY)), `${wider} px wider`).toBe(line)
  }
})

test('TEXT-10 the search finds an emoji by itself, and no part of one', async ({ term }) => {
  await term.writeHome('signs.txt', `${FAMILY} ${FLAG}${FLAG} ${HEART}\n`)
  await term.run('clear; cat signs.txt')
  const field = term.page.getByRole('searchbox', { name: 'Find' })
  const count = term.page.getByTestId('find-count')
  await term.shortcut('Cmd+F')
  await expect(field).toBeFocused()
  for (const [text, expected] of [[FAMILY, /of 1$/], [FLAG, /of 2$/], ['\u2764', /of 1$/], ['\u{1f469}', /^No matches$/], ['\u{1f1f1}\u{1f1f5}', /^No matches$/]] as const) {
    await field.fill(text)
    await expect(count, text).toHaveText(expected)
  }
})

test('TEXT-10 the cursor of copy mode steps over a sign, and selects and copies it whole', async ({ term }) => {
  await term.writeHome('signs.txt', `a ${FAMILY}${FLAG} b\n`)
  await term.run('clear; cat signs.txt')
  for (const [keys, expected] of [[['l', 'l', 'v', 'y'], FAMILY], [['l', 'l', 'l', 'v', 'y'], FLAG], [['w', 'Shift+ArrowRight', 'Shift+ArrowRight', 'y'], `${FAMILY}${FLAG}`], [['w', 'y'], `${FAMILY}${FLAG}`]] as const) {
    await term.setClipboard('')
    await term.shortcut('Cmd+Shift+C')
    await expect(term.page.getByRole('application', { name: 'Copy mode' })).toBeFocused()
    for (const key of ['k', '0', ...keys]) await term.press(key)
    await expect.poll(() => term.clipboard(), keys.join(' ')).toBe(expected)
    await expect(term.input).toBeFocused()
  }
})

test.describe('TERM-12 Neovim', () => {
  test.skip(NVIM === undefined, 'nvim is not installed')

  const DIAGNOSTIC = `
vim.api.nvim_buf_set_lines(0, 0, -1, false, { 'let wrong = 1' })
local space = vim.api.nvim_create_namespace('e2e')
vim.diagnostic.set(space, 0, { { lnum = 0, col = 4, end_lnum = 0, end_col = 9, message = 'bad', severity = 1 } })
`

  async function open(term: Terminal, script: string): Promise<void> {
    await term.writeHome('open.lua', script)
    await term.start(`${NVIM ?? ''} -u NONE -i NONE -n -S open.lua`)
    await term.waitForText(/^\S*\s*(?:let|some) wr/m)
  }

  async function quit(term: Terminal): Promise<void> {
    await term.typeText(':qa!')
    await term.press('Enter')
    await term.waitForPrompt()
    expect(await underlined(term)).toEqual([])
  }

  test('its colour under a diagnostic arrives with the default settings', async ({ term }) => {
    await open(term, DIAGNOSTIC)
    await expect.poll(() => underlined(term)).toContainEqual(expect.objectContaining({ text: 'wrong', color: ERROR_COLOR }))
    await quit(term)
  })

  test('TEXT-11 a curly line under a diagnostic arrives', async ({ term }) => {
    await open(term, `${DIAGNOSTIC}vim.cmd('highlight DiagnosticUnderlineError cterm=undercurl gui=undercurl')\n`)
    await expect.poll(() => underlined(term)).toContainEqual(expect.objectContaining({ text: 'wrong', style: 'curly', color: ERROR_COLOR }))
    await quit(term)
  })

  test('TEXT-11 its spelling mistakes are curly with the default settings', async ({ term }) => {
    await open(term, `vim.api.nvim_buf_set_lines(0, 0, -1, false, { 'some wrrong words' })\nvim.o.spell = true\n`)
    await expect.poll(() => underlined(term)).toContainEqual(expect.objectContaining({ text: 'wrrong', style: 'curly' }))
    await quit(term)
  })
})
