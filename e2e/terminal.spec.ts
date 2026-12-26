import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './support/fixtures'
import { SMALLEST } from './support/geometry'
import { kitty, kittyCommand, plain, toPng, WHITE } from './support/picture-files'
import type { Terminal } from './support/terminal'

const numberedLines = (count: number): string => Array.from({ length: count }, (_, i) => `line ${i + 1}`).join('\n') + '\n'

/** Runs a program full screen and checks that leaving it restores what was there. */
async function visit(term: Terminal, command: string, inside: () => Promise<void>): Promise<void> {
  await term.run('print -l before-one before-two')
  const before = (await term.lines()).slice(0, -1)
  await term.start(command)
  await inside()
  await term.waitForPrompt()
  const after = await term.lines()
  expect(after.slice(0, before.length)).toEqual(before)
  expect(after.slice(before.length)).toEqual([`ready> ${command}`, 'ready>'])
}

test('TERM-05 vim edits and saves a file, and leaving it restores the screen', async ({ term }) => {
  await visit(term, 'vim -u NONE -N notes.txt', async () => {
    await term.waitForText(/^~$/m)
    await term.typeText('iwritten in vim: zażółć')
    await term.press('Escape')
    await term.waitForText('written in vim: zażółć')
    await term.typeText(':wq')
    await term.press('Enter')
  })
  expect(readFileSync(join(term.dirs.home, 'notes.txt'), 'utf8')).toBe('written in vim: zażółć\n')
})

test('TERM-05 less pages a file and leaving it restores the screen', async ({ term }) => {
  await term.writeHome('long.txt', numberedLines(500))
  await visit(term, 'less long.txt', async () => {
    await term.waitForText(/^line 1$/m)
    await term.press('Space')
    await expect.poll(() => term.screenText()).not.toMatch(/^line 1$/m)
    await term.press('Shift+G')
    await term.waitForText(/^line 500$/m)
    await term.press('q')
  })
})

test('TERM-01 tmux splits the screen', async ({ term }) => {
  const tmux = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux'].find((path) => existsSync(path))
  test.skip(tmux === undefined, 'tmux is not installed')
  // A socket of its own, so the developer's tmux server is never touched.
  const socket = join(term.dirs.root, 'tmux.sock')
  try {
    await term.start(`${tmux ?? ''} -S ${socket} -f /dev/null new-session`)
    await term.waitForText(/\[0\]/)
    await term.press('Control+b')
    await term.typeText('"')
    await expect.poll(async () => (await term.screenText()).match(/ready>/g)?.length).toBeGreaterThanOrEqual(2)
    await term.waitForText(/─{10,}/)
  } finally {
    execFileSync(tmux ?? 'true', ['-S', socket, 'kill-server'], { stdio: 'ignore' })
  }
})

test('TERM-03 wide and combining characters take the right number of columns', async ({ term }) => {
  await term.writeHome('column.zsh', `printf '\\r%s\\e[6n' "$1"\nIFS=';' read -rs -d R row col\nprint -r -- " column=$col"\n`)
  for (const [text, column] of [['ł', 2], ["$'e\\u0301'", 2], ['漢', 3], ['🙂', 3]] as const) {
    await term.run('clear')
    expect(await term.run(`zsh column.zsh ${text}`)).toMatch(new RegExp(`column=${column}$`, 'm'))
  }
})

test('TERM-08 answers cursor position, device attributes and colour queries', async ({ term }) => {
  await term.writeHome(
    'query.zsh',
    `ask() { printf "$1"; reply=; IFS= read -rs -t 3 -d "$2" reply; print -r -- "$3=\${(V)reply}" }
ask '\\e[6n' R dsr
ask '\\e[c' c da
ask '\\e]10;?\\a' $'\\a' fg
ask '\\e]11;?\\a' $'\\a' bg
`,
  )
  const screen = await term.run('zsh query.zsh')
  expect(screen).toMatch(/dsr=\^\[\[\d+;\d+/)
  expect(screen).toMatch(/da=\^\[\[\?[\d;]+/)
  // The amber preset's text and raster colours.
  expect(screen).toMatch(/fg=\^\[\]10;rgb:f5(f5)?\/c2(c2)?\/66(66)?/i)
  expect(screen).toMatch(/bg=\^\[\]11;rgb:5f(5f)?\/2f(2f)?\/0a(0a)?/i)
})

test('TERM-09 the shell sets the window title as plain, capped text', async ({ term }) => {
  await expect.poll(() => term.page.title()).toContain('zsh')
  await term.run("printf '\\e]0;night shift\\a'")
  await expect.poll(() => term.page.title()).toBe('night shift')
  await term.run("printf '\\e]2;%s\\a' ${(l:300::x:)}")
  await expect.poll(() => term.page.title()).toBe('x'.repeat(256))
})

test('TERM-04 keeps 10,000 lines of scrollback and holds a scrolled view still', async ({ term }) => {
  await term.run('seq 1 12000')
  await term.wheel(-20_000)
  // The oldest kept line is about 2,000: line 2,500 is reachable, line 100 is gone.
  const oldest = await term.waitForFirstRow((row) => Number(row) > 1_800 && Number(row) <= 2_500)
  await term.wheel(2_500 - Number(oldest))
  await term.waitForText(/^2500$/m)

  await term.wheel(20_000)
  await term.start('(sleep 2; print late-output; touch late.done) &')
  await term.waitForText(/^\[1\]/m)
  await term.wheel(-200)
  const held = await term.screenText()
  await expect.poll(() => existsSync(join(term.dirs.home, 'late.done'))).toBe(true)
  await expect.poll(() => term.screenText()).toBe(held)
  // Typing returns to the bottom.
  await term.typeText('x')
  await term.waitForText('late-output')
})

test('TERM-11 a long typed command rewraps with the window', async ({ term }) => {
  const words = Array.from({ length: 30 }, (_, index) => `word${index}`).join(' ')
  await term.run('clear')
  await term.run(`echo ${words}`)
  await term.resizeWindow(SMALLEST.width, SMALLEST.height)
  await expect.poll(async () => (await term.screenText()).replaceAll(/\s+/g, '')).toContain(`echo${words}${words}`.replaceAll(' ', ''))
  // A command still in two pieces would leave a stub in the middle.
  const { cols } = (await term.stats()).metrics
  const typed = (await term.rows()).slice(0, Math.floor(`ready> echo ${words}`.length / cols))
  expect(typed.map((row) => row.length >= cols - 1)).toEqual(typed.map(() => true))
})

test('NFR-09 a few bytes of output cannot stop the terminal', async ({ term }) => {
  for (const final of ['S', 'T', 'L', 'M', 'I', 'Z', 'b']) await term.run(`printf 'x\\e[2147483647${final}\\n'`)
  await term.run('clear; echo still-""here')
  await term.waitForText(/^still-here$/m)
})

/** Each asks for far more work or memory than it takes to send. */
const FLOODS: Readonly<Record<string, string>> = {
  'scrolling': '\x1b[9999S',
  'links': '\x1b]8;;x\x07',
  'placed pictures': kittyCommand('a=p,i=1,q=2,c=512,r=512'),
  'tall sixel pictures': '\x1bPq"1;1;1;4096#0~\x1b\\',
  'titles': '\x1b]0;one\x07\x1b]0;two\x07',
}

for (const [name, sequence] of Object.entries(FLOODS)) {
  test(`NFR-09 an endless flood of ${name} leaves the terminal usable`, async ({ term }) => {
    test.slow()
    await term.writeHome('picture', kitty(toPng(plain(8, 8, WHITE)), 'a=t,i=1,q=2,f=100'))
    await term.writeHome('flood', sequence.repeat(Math.ceil(65_536 / sequence.length)))
    await term.typeText('cat picture; while :; do cat flood; done')
    await term.press('Enter')
    const { frames } = await term.stats()
    await expect.poll(async () => (await term.stats()).frames, { timeout: 15_000 }).toBeGreaterThan(frames + 20)
    // zsh itself misses about 3 of 100 while it starts the next cat, also without this app.
    await expect(async () => {
      await term.press('Control+c')
      await term.typeText('clear; echo still-""here')
      await term.press('Enter')
      await term.waitForText(/^still-here$/m, 5000)
    }).toPass({ timeout: 25_000 })
  })
}

test('APP-04 clear keeps the whole command that is being typed', async ({ term }) => {
  const { cols } = (await term.stats()).metrics
  await term.run('seq 1 100')
  const command = `echo START ${'abcdefghi '.repeat(Math.ceil(cols / 10))}END`
  await term.typeText(command)
  await term.waitForText('END')
  await term.command('clear')
  await expect.poll(async () => (await term.lines()).join('').replaceAll(/\s+/g, '')).toBe(`ready>${command}`.replaceAll(' ', ''))
  // The shell still knows where its line begins.
  await term.press('Control+a')
  await term.typeText('true; ')
  await expect.poll(async () => (await term.lines()).join('').replaceAll(/\s+/g, '')).toBe(`ready>true; ${command}`.replaceAll(' ', ''))
})

test('TERM-11 resizing while output streams loses no line', async ({ term }) => {
  test.slow()
  await term.start('seq 1 200000')
  const sizes = [[1000, 700], [SMALLEST.width, SMALLEST.height], [1280, 960], [860, 640]] as const
  for (let index = 0; index < 20; index += 1) {
    const [width, height] = sizes[index % sizes.length] ?? sizes[0]
    await term.resizeWindow(width, height)
  }
  await term.resizeWindow(SMALLEST.width, SMALLEST.height)
  await term.waitForPrompt(30_000)
  await term.command('select-all')
  await term.copy()
  const expected = Array.from({ length: 1_000 }, (_, i) => String(199_001 + i))
  await expect.poll(async () => (await term.clipboard()).split('\n').filter((line) => /^\d+$/.test(line)).slice(-1_000)).toEqual(expected)
  await term.expectSttyToMatchGrid()
})

test('APP-02 a resize keeps the content and changes stty size', async ({ term }) => {
  await term.run('echo kept-$((40 + 2))')
  const before = (await term.stats()).metrics
  await term.resizeWindow(900, 640)
  await expect.poll(async () => (await term.stats()).metrics.cols).toBeLessThan(before.cols)
  await term.waitForText('kept-42')
  await term.expectSttyToMatchGrid()
})

test('APP-04 clear keeps only the prompt line', async ({ term }) => {
  await term.run('seq 1 100')
  await term.command('clear')
  await expect.poll(() => term.lines()).toEqual(['ready>'])
  await term.wheel(-200)
  await expect.poll(() => term.lines()).toEqual(['ready>'])
})
