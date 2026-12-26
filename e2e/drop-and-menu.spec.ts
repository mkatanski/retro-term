import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dropFiles } from './support/drop'
import { expect, test } from './support/fixtures'
import { opened, printLink } from './support/links'
import { choose, popUp, rightClick } from './support/pop-up'

const NAMES = ['plain.txt', 'with blank', "it's", '$HOME', '"two"', '`id`', '$(touch ran)', 'a;touch ran', 'wow!!', '-rf', 'zażółć', "'; touch ran; '", "\\'; touch ran; '"]
/** No shell is told these. */
const REFUSED = ['new\nline', "\x01'; touch ran; '", 'touch ran\n']

test('INPUT-12 dropped files arrive as one word each, nothing runs, and the page stays where it is', async ({ term }) => {
  const folder = join(term.dirs.home, 'files')
  await mkdir(folder)
  for (const name of [...NAMES, ...REFUSED]) await writeFile(join(folder, name), '')
  const before = term.page.url()
  await term.writeHome('words.zsh', 'for word in "$@"; do print -r -- "${(q+)word:t}"; done > words.txt; print -r -- "$# words"')
  await term.typeText('zsh words.zsh ')
  await dropFiles(term, [...REFUSED, ...NAMES].map((name) => join(folder, name)), await term.cellPoint({ row: 5, col: 10 }))
  await expect(term.osd).toHaveText('FILE NAME REFUSED')
  await expect.poll(async () => (await term.screenText()).replace(/\s+/g, '')).toContain('plain.txt')
  // A line end in a name must not have sent the command.
  expect(await term.screenText()).not.toMatch(/^\d+ words$/m)
  expect(term.page.url()).toBe(before)
  await expect(term.input).toBeFocused()
  await term.press('Enter')
  await term.waitForText(new RegExp(`^${NAMES.length} words$`, 'm'))
  await term.waitForPrompt()
  await term.run('clear; ls -d ran files/ran; cat words.txt | wc -l')
  await term.waitForText(new RegExp(`^\\s*${NAMES.length}$`, 'm'))
  await term.waitForText(/ran: No such file/)
})

test('INPUT-12 each path is exactly the one that was dropped', async ({ term }) => {
  const folder = join(term.dirs.home, 'files')
  await mkdir(folder)
  const paths = NAMES.map((name) => join(folder, name))
  for (const path of paths) await writeFile(path, '')
  await term.typeText('printf "%s\\0" ')
  await dropFiles(term, paths, await term.cellPoint({ row: 5, col: 10 }))
  await expect.poll(async () => (await term.screenText()).replace(/\s+/g, '')).toContain('plain.txt')
  await term.typeText('> got.bin')
  await term.press('Enter')
  await term.waitForPrompt()
  const got = await term.app.evaluate((_, path) => process.getBuiltinModule('node:fs').readFileSync(path, 'utf8'), join(term.dirs.home, 'got.bin'))
  expect(got.split('\0').slice(0, -1)).toEqual(paths)
})

test('INPUT-12 a file dropped on the chassis or on the settings goes nowhere', async ({ term }) => {
  const file = join(term.dirs.home, '.zshrc')
  const before = term.page.url()
  const { screen, window: { height } } = (await term.stats()).layout
  const inside = await term.cellPoint({ row: 5, col: 10 })
  await dropFiles(term, [file], { x: screen.x + 40, y: height - 30 })
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await dropFiles(term, [file], inside)
  await term.shortcut('Cmd+,')
  await term.expectScreen('terminal')
  await term.run('echo still here')
  expect(await term.screenText()).not.toContain('.zshrc')
  expect(term.page.url()).toBe(before)
})

test('INPUT-12 the right button opens a menu that works the terminal', async ({ term }) => {
  await term.run("clear; print -r -- 'alpha beta'")
  const word = await term.findCell('beta', /^alpha/)
  await rightClick(term, word)
  await expect.poll(() => popUp(term)).toEqual({ shown: 1, labels: ['Look Up "beta"', '-', 'Copy', 'Paste', 'Select All', '-', 'Find', '-', 'Clear'], disabled: ['Copy'] })
  await term.clickCell({ row: word.row, col: word.col + 1 }, { clickCount: 2 })
  await rightClick(term, { row: word.row, col: 1 })
  await expect.poll(async () => (await popUp(term)).disabled).toEqual([])
  await choose(term, 'Copy')
  await expect.poll(() => term.clipboard()).toBe('beta')
  await term.typeText('echo ')
  await choose(term, 'Paste')
  await term.waitForText(/^ready> echo beta$/m)
  await term.press('Control+u')
  await choose(term, 'Clear')
  await expect.poll(() => term.lines()).toEqual(['ready>'])
})

test('INPUT-12 the menu of a link opens and copies it', async ({ term }) => {
  await term.run(`clear; ${printLink('https://example.com/target', 'a link')}`)
  await rightClick(term, await term.findCell('a link', /^a link$/))
  await expect.poll(async () => (await popUp(term)).labels.slice(0, 2)).toEqual(['Open Link', 'Copy Link'])
  await choose(term, 'Copy Link')
  await expect.poll(() => term.clipboard()).toBe('https://example.com/target')
  await choose(term, 'Open Link')
  await expect.poll(() => opened(term)).toEqual(['address https://example.com/target'])
})

test('INPUT-12 a program that asked for the mouse gets the right button, unless Shift is held', async ({ term }) => {
  await term.writeHome('reporter.zsh', `printf '\\e[?1000h\\e[?1006h'
stty -echo
clear
print -r -- reporting
while IFS= read -rs -d M event; do print -r -- "hit \${event##*<}"; done
`)
  await term.start('zsh reporter.zsh')
  await term.waitForText(/^reporting$/m)
  await rightClick(term, { row: 6, col: 4 })
  await term.waitForText('hit 2;5;7')
  expect((await popUp(term)).shown).toBe(0)
  await term.page.keyboard.down('Shift')
  await rightClick(term, { row: 6, col: 8 })
  await term.page.keyboard.up('Shift')
  await expect.poll(async () => (await popUp(term)).shown).toBe(1)
  expect(await term.screenText()).not.toContain('hit 2;9;7')
})
