import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './support/fixtures'
import type { Terminal } from './support/terminal'

const SAMPLE = 'alpha beta(gamma) delta'
const OUTPUT_ROW = /^alpha /

async function showSample(term: Terminal): Promise<void> {
  await term.run(`clear; print -r -- '${SAMPLE}'`)
}

async function expectCopy(term: Terminal, expected: string): Promise<void> {
  await term.copy()
  await expect.poll(() => term.clipboard()).toBe(expected)
}

test('INPUT-05 a drag across the curved screen selects exactly those characters', async ({ term }) => {
  await showSample(term)
  const start = await term.findCell('beta', OUTPUT_ROW)
  await term.drag(start, { row: start.row, col: start.col + 'beta(gamma)'.length - 1 })
  await expectCopy(term, 'beta(gamma)')
})

test('INPUT-05 double click selects a word and triple click the line', async ({ term }) => {
  await showSample(term)
  const word = await term.findCell('gamma', OUTPUT_ROW)
  await term.clickCell({ row: word.row, col: word.col + 2 }, { clickCount: 2 })
  await expectCopy(term, 'gamma')
  await term.clickCell({ row: word.row, col: word.col + 2 }, { clickCount: 3 })
  await expectCopy(term, SAMPLE)
})

test('INPUT-05 a selection over wrapped rows joins them', async ({ term }) => {
  await term.run('clear; s=; repeat 50 s+=abcde; print -r -- $s')
  const start = await term.findCell('abcde', /^abcde/)
  const { cols } = (await term.stats()).metrics
  const length = 250
  expect(length).toBeGreaterThan(cols)
  await term.drag(start, { row: start.row + Math.floor((length - 1) / cols), col: (length - 1) % cols })
  await expectCopy(term, 'abcde'.repeat(50))
})

test('INPUT-05 a typed command that wraps is copied whole, by a drag and by a triple click', async ({ term }) => {
  const { cols } = (await term.stats()).metrics
  const command = `echo ${'some words here '.repeat(10)}end`
  await term.run('clear')
  await term.typeText(command)
  await term.waitForText(/end$/m)
  const start = await term.findCell('echo')
  const last = start.col + command.length - 1
  expect(last).toBeGreaterThan(cols)
  await term.drag(start, { row: start.row + Math.floor(last / cols), col: last % cols })
  await expectCopy(term, command)
  await term.clickCell({ row: 1, col: 3 }, { clickCount: 3 })
  await expectCopy(term, `ready> ${command}`)
})

test('INPUT-05 dragging past the top edge scrolls', async ({ term }) => {
  await term.run('seq 1 300')
  const top = Number((await term.rows())[0])
  const { layout } = await term.stats()
  const from = await term.cellPoint({ row: 3, col: 1 })
  await term.page.mouse.move(from.x, from.y)
  await term.page.mouse.down()
  await term.page.mouse.move(from.x, layout.screen.y - 20, { steps: 8 })
  await expect.poll(async () => Number((await term.rows())[0])).toBeLessThan(top - 5)
  await term.page.mouse.up()
})

test('INPUT-05 a selection stays on its text while output scrolls, and a resize clears it', async ({ term }) => {
  await showSample(term)
  await term.start('sleep 1; print -l more-1 more-2 more-3')
  const word = await term.findCell('gamma', OUTPUT_ROW)
  await term.clickCell(word, { clickCount: 2 })
  await term.waitForText(/^more-3$/m)
  await expectCopy(term, 'gamma')

  await term.setClipboard('sentinel')
  await term.resizeWindow(900, 640)
  await term.copy()
  await term.run('echo after-copy')
  expect(await term.clipboard()).toBe('sentinel')
})

test('INPUT-06 copy with no selection leaves the clipboard alone', async ({ term }) => {
  await term.setClipboard('sentinel')
  await term.copy()
  await term.run('echo after-copy')
  expect(await term.clipboard()).toBe('sentinel')
})

test('INPUT-07 a multi-line paste is bracketed and runs nothing until Enter', async ({ term }) => {
  await term.paste('echo first-$((1 + 1))\necho second-$((2 + 2))')
  await term.waitForText('echo second-')
  expect(await term.screenText()).not.toMatch(/^first-2$/m)
  await term.press('Enter')
  await term.waitForText(/^second-4$/m)
  expect(await term.screenText()).toMatch(/^first-2$/m)
})

test('INPUT-07 pasted text cannot end the bracketed paste', async ({ term }) => {
  await term.paste('echo safe\x1b[201~\necho injected-$((3 * 3))\n')
  await term.waitForText('echo injected-')
  expect(await term.screenText()).not.toMatch(/^injected-9$/m)
  await term.press('Control+c')
})

test('INPUT-07 200 KB pasted into cat arrives whole', async ({ term }) => {
  test.slow()
  const line = 'x'.repeat(79)
  const text = `${line}\n`.repeat(2_560)
  const file = join(term.dirs.home, 'pasted.txt')
  await term.start('stty -echo; print -r -- READY; cat > pasted.txt; stty echo')
  await term.waitForText(/^READY$/m)
  await term.paste(text)
  // cat takes lines as they come, so it is asked about first (INPUT-14).
  await expect(term.osd).toHaveText('2560 LINES RUN AT ONCE. PASTE AGAIN?')
  await term.shortcut('Cmd+V')
  await expect.poll(() => (existsSync(file) ? readFileSync(file).length : 0), { timeout: 20_000 }).toBe(text.length)
  await term.press('Control+d')
  await term.waitForPrompt()
  expect(readFileSync(file, 'utf8') === text).toBe(true)
})
