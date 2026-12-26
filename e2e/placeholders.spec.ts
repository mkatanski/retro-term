import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { numberMark } from '../src/renderer/images/diacritics'
import { expect, test } from './support/fixtures'
import { GREEN, RED, WHITE, kitty, kittyCommand, plain, quarters, toPng } from './support/picture-files'
import { hue, luminance, meanColor, saturation, type Image } from './support/pixels'
import { pictures, placesOf, sizeOf, type Place } from './support/places'
import { STILL, cells, play } from './support/stage'
import type { Terminal } from './support/terminal'

/** Colours as they were sent, on a flat raster that draws a picture at once. */
const FLAT = { ...STILL, phosphor: 'color', effects: 'off' } as const
const PLACEHOLDER = '\u{10EEEE}'

const near = (a: number, b: number): boolean => Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) < 25

/** A block of cells that show a picture, line by line, with the number of the picture in the colour. */
const block = (id: number, cols: number, rows: number): string =>
  Array.from({ length: rows }, (_, row) => `\x1b[38;5;${id}m${PLACEHOLDER}${numberMark(row)}${numberMark(0)}${PLACEHOLDER.repeat(cols - 1)}\x1b[39m`).join('\n')

/** Checks that the four quarters show red, green, blue and white. */
async function expectQuarters(term: Terminal, shot: Image, at: Place): Promise<void> {
  const [red, green, blue, white] = await Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(async ([right = 0, below = 0]) => {
    const [cols, rows] = [at.cols / 2, at.rows / 2]
    return meanColor(shot, await cells(term, at.col + right * cols + cols * 0.2, at.row + below * rows + rows * 0.2, cols * 0.6, rows * 0.6))
  }))
  if (red === undefined || green === undefined || blue === undefined || white === undefined) throw new Error('No colours')
  for (const [colour, expected] of [[red, 0], [green, 120], [blue, 240]] as const) {
    expect(saturation(colour)).toBeGreaterThan(0.5)
    expect(near(hue(colour), expected)).toBe(true)
  }
  expect(luminance(white)).toBeGreaterThan(luminance(green))
  expect(saturation(white)).toBeLessThan(0.3)
}

/** All the pictures on the screen together. */
async function whole(term: Terminal): Promise<Place | null> {
  const places = await placesOf(term)
  if (places.length === 0) return null
  const [col, row] = [Math.min(...places.map((at) => at.col)), Math.min(...places.map((at) => at.row))]
  return { col, row, cols: Math.max(...places.map((at) => at.col + at.cols)) - col, rows: Math.max(...places.map((at) => at.row + at.rows)) - row }
}

test('IMG-10 cells of text show a picture, move and go with the text, and are neither read out nor copied', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  await term.writeHome('picture', kitty(toPng(quarters(...(await sizeOf(term, 12, 4)))), 'a=T,U=1,i=42,c=12,r=4,q=2,f=100'))
  await term.writeHome('text', block(42, 12, 4))
  await play(term, "cat picture; print above; cat text; print '|'; print below; read -sk1; print -n '\\e[H\\e[2L'; read -sk1; print -n '\\e[4;4Hin front'; read -sk1; print -n '\\e[2J'")
  const at = { col: 0, row: 1, cols: 12, rows: 4 }
  await expect.poll(() => whole(term)).toEqual(at)
  await expectQuarters(term, await term.settledShot(), at)
  expect((await term.rows()).slice(0, 6).map((row) => row.trimEnd())).toEqual(['above', '', '', '', `${' '.repeat(12)}|`, 'below'])
  await term.drag({ row: 1, col: 0 }, { row: 5, col: 4 })
  await term.shortcut('Cmd+C')
  await expect.poll(() => term.clipboard()).toMatch(/^[\s|]*below$/)
  await term.press('x')
  await expect.poll(() => whole(term)).toEqual({ ...at, row: 3 })
  await term.press('x')
  await term.waitForText('in front')
  const shot = await term.settledShot()
  // The text has taken the place of those cells only.
  await expect.poll(async () => (await placesOf(term)).length).toBeGreaterThan(2)
  expect(near(hue(meanColor(shot, await cells(term, 0.5, 3.2, 2, 0.6))), 0)).toBe(true)
  await term.press('x')
  await expect.poll(() => pictures(term)).toBe(0)
})

test('IMG-10 a picture shows in both halves of tmux, at the place where tmux has put the text', async ({ launch }) => {
  test.slow()
  const tmux = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux'].find((path) => existsSync(path))
  test.skip(tmux === undefined, 'tmux is not installed')
  const term = await launch({ settings: FLAT })
  // A socket of its own, so the developer's tmux server is never touched.
  const socket = join(term.dirs.root, 'tmux.sock')
  const picture = kitty(toPng(quarters(...(await sizeOf(term, 12, 4)))), 'a=T,U=1,i=42,c=12,r=4,q=2,f=100')
  await term.writeHome('tmux.conf', 'set -g allow-passthrough on\nset -g default-terminal tmux-256color\nset -g status off\n')
  // tmux passes on what is wrapped, with every escape twice.
  const commands = picture.split(/(?<=\\)/)
  await term.writeHome('picture', commands.map((command) => `\x1bPtmux;${command.replaceAll('\x1b', '\x1b\x1b')}\x1b\\`).join(''))
  await term.writeHome('text', block(42, 12, 4))
  await term.writeHome('show.zsh', "printf '\\e[2J\\e[H\\e[?25l'\ncat picture; print; cat text; print; print shown $1\nread -sk1\n")
  try {
    await term.start(`${tmux ?? ''} -S ${socket} -f tmux.conf new-session 'zsh show.zsh one'`)
    await term.waitForText('shown one')
    const first = { col: 0, row: 1, cols: 12, rows: 4 }
    await expect.poll(() => whole(term)).toEqual(first)
    await expectQuarters(term, await term.settledShot(), first)
    const { rows } = (await term.stats()).metrics
    execFileSync(tmux ?? 'true', ['-S', socket, 'split-window', '-v', '-c', term.dirs.home, 'zsh show.zsh two'])
    await term.waitForText('shown two')
    await expect.poll(async () => new Set((await placesOf(term)).map(({ row }) => row > rows / 2)).size).toBe(2)
    const second = { ...first, row: (await term.rows()).findIndex((row) => row.startsWith('shown two')) - 4 }
    const shot = await term.settledShot()
    await expectQuarters(term, shot, { ...first, row: (await term.rows()).findIndex((row) => row.startsWith('shown one')) - 4 })
    await expectQuarters(term, shot, second)
  } finally {
    execFileSync(tmux ?? 'true', ['-S', socket, 'kill-server'], { stdio: 'ignore' })
  }
})

test('IMG-09 a picture that follows another one moves and goes with it', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  await term.writeHome('parent', kitty(toPng(plain(...(await sizeOf(term, 12, 4)), RED)), 'a=T,i=1,p=1,q=2,f=100'))
  await term.writeHome('child', kitty(toPng(plain(...(await sizeOf(term, 4, 2)), GREEN)), 'a=T,i=2,p=1,P=1,Q=1,H=10,V=1,z=1,q=2,f=100'))
  await term.writeHome('move', kittyCommand('a=p,i=1,p=1,q=2'))
  await term.writeHome('delete', kittyCommand('a=d,d=i,i=1,q=2'))
  await play(term, "print; cat parent child; print; print behind; read -sk1; print -n '\\e[H\\e[2L'; read -sk1; print -n '\\e[8;21H'; cat move; read -sk1; cat delete")
  const [parent, child] = [{ col: 0, row: 1, cols: 12, rows: 4 }, { col: 10, row: 2, cols: 4, rows: 2 }]
  const moved = (cols: number, rows: number): Place[] => [parent, child].map((at) => ({ ...at, col: at.col + cols, row: at.row + rows }))
  await expect.poll(() => placesOf(term)).toEqual([parent, child])
  // It does not move the cursor, whatever lies under it.
  await expect.poll(async () => (await term.rows())[5]?.trim()).toBe('behind')
  const shot = await term.settledShot()
  expect(near(hue(meanColor(shot, await cells(term, 10.3, 2.2, 3, 1.5))), 120)).toBe(true)
  expect(near(hue(meanColor(shot, await cells(term, 2, 1.5, 6, 3))), 0)).toBe(true)
  await term.press('x')
  await expect.poll(() => placesOf(term)).toEqual(moved(0, 2))
  await term.press('x')
  await expect.poll(() => placesOf(term)).toEqual(moved(20, 6))
  await term.press('x')
  await expect.poll(() => pictures(term)).toBe(0)
  expect(luminance(meanColor(await term.settledShot(), await cells(term, 21, 7.5, 6, 2)))).toBeLessThan(luminance(WHITE) / 10)
})
