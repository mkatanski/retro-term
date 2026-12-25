import { chmod, mkdir, realpath, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { startWire } from './support/channels'
import { expect, test } from './support/fixtures'
import { commandClick, opened, pointAt, pointerShape, printLink } from './support/links'
import { contrastingPixels } from './support/pixels'

const OUTPUT = /^(?!ready>)/

test('LINK-01 LINK-02 Cmd+click opens an address that wraps, from each of its rows; a click without Cmd does not', async ({ term }) => {
  const address = `https://example.com/${'path/'.repeat(30)}end`
  const { cols } = (await term.stats()).metrics
  expect(address.length).toBeGreaterThan(cols)
  await term.run(`clear; print -r -- '(${address}).'`)
  const start = await term.findCell('https', OUTPUT)
  await term.clickCell({ row: start.row, col: start.col + 3 })
  expect(await opened(term)).toEqual([])
  await commandClick(term, { row: start.row, col: start.col + 3 })
  await expect.poll(() => opened(term)).toEqual([`address ${address}`])
  await commandClick(term, { row: start.row + 1, col: 2 })
  await expect.poll(() => opened(term)).toHaveLength(2)
  // The bracket in front of it is none of it.
  await commandClick(term, { row: start.row, col: start.col - 1 })
  expect(await opened(term)).toEqual([`address ${address}`, `address ${address}`])
})

test('LINK-02 with Cmd held the link is underlined over its whole length, and the pointer is a hand', async ({ launch }) => {
  const term = await launch({ settings: { effects: 'off' } })
  // With an empty row below it, away from the blinking cursor.
  await term.run("clear; print -- 'see https://example.com/abc now\\n'")
  const start = await term.findCell('https', OUTPUT)
  const { metrics } = await term.stats()
  await pointAt(term, { row: start.row, col: start.col + 2 })
  expect(await pointerShape(term)).toBe('text')
  const before = await term.settledShot()
  await term.page.keyboard.down('Meta')
  await expect.poll(() => pointerShape(term)).toBe('pointer')
  const during = await term.settledShot()
  await term.page.keyboard.up('Meta')
  await expect.poll(() => pointerShape(term)).toBe('text')
  const after = await term.settledShot()

  const changes = async (from: number, to: number, shot: typeof before): Promise<number> => {
    const left = await term.cellPoint({ row: start.row, col: from - 0.4 })
    const right = await term.cellPoint({ row: start.row, col: to - 0.6 })
    return contrastingPixels(before, shot, { x: left.x, y: left.y - metrics.cellHeight / 2, width: right.x - left.x, height: metrics.cellHeight }, 1.5)
  }
  const end = start.col + 'https://example.com/abc'.length
  // Each end of it has its line, and the words beside it have none.
  expect(await changes(start.col, start.col + 3, during)).toBeGreaterThan(10)
  expect(await changes(end - 3, end, during)).toBeGreaterThan(10)
  expect(await changes(0, start.col - 1, during)).toBe(0)
  expect(await changes(end + 1, end + 4, during)).toBe(0)
  expect(await changes(start.col, end, after)).toBe(0)
})

test('LINK-02 Cmd+click reaches no program that has asked for the mouse', async ({ term }) => {
  await term.writeHome('reporter.zsh', `printf '\\e[?1003h\\e[?1006h'
stty -echo
clear
print -r -- 'https://example.com/x'
while IFS= read -rs -d M event; do print -r -- "hit \${event##*<}"; done
`)
  await term.start('zsh reporter.zsh')
  await term.waitForText(/^https:\/\/example\.com\/x$/m)
  await term.page.keyboard.down('Meta')
  const { x, y } = await term.cellPoint({ row: 0, col: 4 })
  await term.page.mouse.click(x, y)
  await term.page.keyboard.up('Meta')
  await expect.poll(() => opened(term)).toEqual(['address https://example.com/x'])
  await term.clickCell({ row: 0, col: 6 })
  await term.waitForText('hit 0;7;1')
  expect(await term.screenText()).not.toContain('hit 0;5;1')
})

test('LINK-02 a drag that starts on a link selects, with Cmd as well', async ({ term }) => {
  await term.run("clear; print -r -- 'https://example.com/abc now'")
  const start = await term.findCell('https', OUTPUT)
  await term.page.keyboard.down('Meta')
  await term.drag(start, { row: start.row, col: start.col + 'https://example'.length - 1 })
  await term.page.keyboard.up('Meta')
  await term.copy()
  await expect.poll(() => term.clipboard()).toBe('https://example')
  expect(await opened(term)).toEqual([])
})

test('LINK-03 the OSD tells where a link leads that says something else, as long as Cmd is held', async ({ term }) => {
  await term.run(`clear; ${printLink('https://evil.example/?a=b', 'https://bank.example')}`)
  const start = await term.findCell('https://bank', OUTPUT)
  await pointAt(term, { row: start.row, col: 3 })
  await expect(term.osd).toHaveText('')
  await term.page.keyboard.down('Meta')
  await expect(term.osd).toHaveText('https://evil.example/?a=b')
  // Longer than any other word of the OSD stays.
  await term.page.waitForTimeout(2_200)
  await expect(term.osd).toHaveText('https://evil.example/?a=b')
  await term.page.keyboard.up('Meta')
  await expect(term.osd).toHaveText('')
})

test('LINK-02 LINK-03 output, scrolling and another app in front take the link from under the pointer', async ({ term }) => {
  const wire = await startWire(term)
  await wire.send('\x1b[2J\x1b[H\x1b]8;;https://one.example\x07link one\x1b]8;;\x07\r\n')
  await term.waitForText('link one')
  await pointAt(term, { row: 0, col: 2 })
  await term.page.keyboard.down('Meta')
  await expect(term.osd).toHaveText('https://one.example')
  await wire.send('\x1b[H\x1b]8;;https://two.example\x07link two\x1b]8;;\x07\r\n')
  await expect(term.osd).toHaveText('https://two.example')
  await wire.send('\r\n'.repeat((await term.stats()).metrics.rows))
  await expect(term.osd).toHaveText('')
  await expect.poll(() => pointerShape(term)).toBe('text')
  // Back to it with the wheel, whose event says as well that Cmd is still held.
  for (let row = 0; row < 3 && (await term.osd.textContent()) === ''; row += 1) {
    await term.page.mouse.wheel(0, -(await term.stats()).metrics.cellHeight)
    await term.page.waitForTimeout(100)
  }
  await expect(term.osd).toHaveText('https://two.example')
  await term.page.evaluate(() => { window.dispatchEvent(new Event('blur')) })
  await expect(term.osd).toHaveText('')
  await term.page.keyboard.up('Meta')
})

test('LINK-01 an OSC 8 link keeps its target when the window changes its width', async ({ term }) => {
  await term.run(`clear; ${printLink('https://example.com/target', 'word '.repeat(24).trim())}`)
  const { width, height } = (await term.stats()).layout.window
  await term.resizeWindow(width - 260, height)
  await term.waitForPrompt()
  const start = await term.findCell('word', /^word/)
  await commandClick(term, { row: start.row + 1, col: 1 })
  await expect.poll(() => opened(term)).toEqual(['address https://example.com/target'])
})

test('LINK-04 opens a text, shows a program in the Finder and refuses everything else', async ({ term }) => {
  const folder = join(term.dirs.home, 'files')
  await mkdir(folder)
  await writeFile(join(folder, 'notes.txt'), 'x')
  await writeFile(join(folder, 'tool'), 'x')
  await chmod(join(folder, 'tool'), 0o755)
  const real = await realpath(folder)
  await term.run(['clear', printLink(`file://${folder}/notes.txt`, 'notes'), printLink(`file://${folder}/tool`, 'tool'), printLink('file://elsewhere/etc/hosts', 'other'), printLink('javascript:alert(1)', 'script')].join('; '))
  const follow = async (name: string): Promise<void> => commandClick(term, await term.findCell(name, new RegExp(`^${name}$`)))
  await follow('notes')
  await expect.poll(() => opened(term)).toEqual([`file ${real}/notes.txt`])
  await follow('tool')
  await expect.poll(() => opened(term)).toEqual([`file ${real}/notes.txt`, `show ${real}/tool`])
  await follow('script')
  await follow('other')
  await expect(term.osd).toHaveText('LINK REFUSED')
  expect(await opened(term)).toHaveLength(2)
})
