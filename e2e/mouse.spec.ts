import { expect, test } from './support/fixtures'
import type { Terminal } from './support/terminal'

const numberedLines = Array.from({ length: 300 }, (_, i) => `line ${i + 1} ${'abcdefghij '.repeat(5)}`).join('\n') + '\n'

/** Prints every mouse report as "hit <button>;<column>;<row>". */
const REPORTER = `printf '\\e[?1000h\\e[?1006h'
stty -echo
clear
print -r -- reporting
while IFS= read -rs -d M event; do print -r -- "hit \${event##*<}"; done
`

async function openInVim(term: Terminal): Promise<void> {
  await term.writeHome('lines.txt', numberedLines)
  await term.start("vim -u NONE -N -c 'set mouse=a ttymouse=sgr' lines.txt")
  await term.waitForText(/^line 1 /m)
}

async function vimCursor(term: Terminal): Promise<string> {
  await term.typeText(":echo 'cursor' line('.') col('.')")
  await term.press('Enter')
  await term.waitForText(/cursor \d+ \d+/)
  return /cursor \d+ \d+/.exec(await term.screenText())?.[0] ?? ''
}

test('INPUT-10 clicks on the four corner cells and the middle of the curved screen hit them', async ({ term }) => {
  await term.writeHome('reporter.zsh', REPORTER)
  await term.start('zsh reporter.zsh')
  await term.waitForText(/^reporting$/m)
  const { metrics, curvature } = await term.stats()
  expect(curvature).toBeGreaterThan(0)
  const right = metrics.cols - 1
  const bottom = metrics.rows - 1
  const cells = [[0, 0], [right, 0], [0, bottom], [right, bottom], [Math.floor(right / 2), Math.floor(bottom / 2)]] as const
  for (const [col, row] of cells) {
    await term.clickCell({ col, row })
    await term.waitForText(`hit 0;${col + 1};${row + 1}`)
  }
})

test('INPUT-09 a click in vim with mouse=a moves the cursor to the clicked cell', async ({ term }) => {
  await openInVim(term)
  await term.clickCell({ row: 4, col: 7 })
  expect(await vimCursor(term)).toBe('cursor 5 8')
})

test('INPUT-09 Shift+drag selects instead of reporting the mouse', async ({ term }) => {
  await openInVim(term)
  await term.page.keyboard.down('Shift')
  await term.drag({ row: 2, col: 0 }, { row: 2, col: 5 })
  await term.page.keyboard.up('Shift')
  await term.copy()
  await expect.poll(() => term.clipboard()).toBe('line 3')
})

test('INPUT-08 the wheel scrolls the scrollback at the prompt', async ({ term }) => {
  await term.run('seq 1 300')
  const top = Number((await term.rows())[0])
  await term.wheel(-10)
  await expect.poll(async () => Number((await term.rows())[0])).toBe(top - 10)
  await term.wheel(10)
  await term.waitForPrompt()
})

test('INPUT-08 the wheel reports to vim in mouse mode', async ({ term }) => {
  await openInVim(term)
  await term.wheel(12)
  await expect.poll(async () => (await term.rows())[0]).not.toMatch(/^line 1 /)
})

test('INPUT-08 the wheel sends arrows to less in the alternate screen', async ({ term }) => {
  await term.writeHome('lines.txt', numberedLines)
  await term.start('less lines.txt')
  await term.waitForText(/^line 1 /m)
  await term.wheel(10)
  await expect.poll(async () => (await term.rows())[0]).toMatch(/^line 11 /)
  await term.press('q')
  await term.waitForPrompt()
})
