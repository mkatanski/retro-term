import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './support/fixtures'
import {
  BLUE, GREEN, RED, WHITE, iterm, itermParts, kitty, kittyCommand, plain, quarters, sixel, toGif, toHugePng, toJpeg, toPng, toRaw,
} from './support/picture-files'
import { watchLight, type LightFrame } from './support/light'
import { difference, hue, luminance, meanColor, saturation, type Image } from './support/pixels'
import { STILL, cells, framesFor, play, warm } from './support/stage'
import type { Terminal } from './support/terminal'

/** Colours as they were sent, on a flat raster that draws a picture at once. */
const FLAT = { ...STILL, phosphor: 'color', effects: 'off' } as const

const pictures = async (term: Terminal): Promise<number> => (await term.stats()).images.length

/** Where a picture is, in cells. */
async function placesOf(term: Terminal): Promise<{ col: number; row: number; cols: number; rows: number }[]> {
  const { images, metrics } = await term.stats()
  const round = (value: number): number => Math.round(value * 100) / 100
  return images.map(({ x, y, width, height }) => ({
    col: round((x - metrics.originX) / metrics.cellWidth),
    row: round((y - metrics.originY) / metrics.cellHeight),
    cols: round(width / metrics.cellWidth),
    rows: round(height / metrics.cellHeight),
  }))
}

/** Pixels of the pictures' own that make up this many cells. */
async function sizeOf(term: Terminal, cols: number, rows: number): Promise<[width: number, height: number]> {
  const { cellWidth, cellHeight } = (await term.stats()).metrics
  const dpr = await term.page.evaluate(() => window.devicePixelRatio)
  return [Math.round(cols * cellWidth * dpr), Math.round(rows * cellHeight * dpr)]
}

const near = (a: number, b: number): number => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

/** Checks that the four quarters of the picture show red, green, blue and white. */
async function expectQuarters(term: Terminal, shot: Image, at: { col: number; row: number; cols: number; rows: number }): Promise<void> {
  const colours = await Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(async ([right = 0, below = 0]) => {
    const [cols, rows] = [at.cols / 2, at.rows / 2]
    return meanColor(shot, await cells(term, at.col + right * cols + cols * 0.2, at.row + below * rows + rows * 0.2, cols * 0.6, rows * 0.6))
  }))
  const [red, green, blue, white] = colours
  if (red === undefined || green === undefined || blue === undefined || white === undefined) throw new Error('No colours')
  for (const [colour, expected] of [[red, 0], [green, 120], [blue, 240]] as const) {
    expect(saturation(colour)).toBeGreaterThan(0.5)
    expect(near(hue(colour), expected)).toBeLessThan(25)
  }
  expect(luminance(white)).toBeGreaterThan(luminance(green))
  expect(saturation(white)).toBeLessThan(0.3)
}

const PROTOCOLS = {
  'iTerm2': (width: number, height: number) => iterm(toPng(quarters(width, height))),
  'iTerm2 in parts': (width: number, height: number) => itermParts(toPng(quarters(width, height))),
  'sixel': (width: number, height: number) => sixel(quarters(width, height)),
  'kitty with a PNG': (width: number, height: number) => kitty(toPng(quarters(width, height)), 'a=T,f=100'),
  'kitty with RGB': (width: number, height: number) => kitty(toRaw(quarters(width, height), 3), `a=T,f=24,s=${width},v=${height}`),
  'kitty with RGBA': (width: number, height: number) => kitty(toRaw(quarters(width, height), 4), `a=T,f=32,s=${width},v=${height}`),
}

test('IMG-01 IMG-03 each protocol shows a picture at its size, in its colours, between the lines around it', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  const [width, height] = await sizeOf(term, 12, 4)
  for (const [name, encode] of Object.entries(PROTOCOLS)) {
    await test.step(name, async () => {
      await term.writeHome('picture', encode(width, height))
      await play(term, "print above; print -n '   '; cat picture; print; print below")
      await term.waitForText('done')
      await expect.poll(() => pictures(term)).toBe(1)
      const [at] = await placesOf(term)
      expect(at).toEqual({ col: 3, row: 1, cols: 12, rows: 4 })
      expect((await term.rows()).slice(0, 6).map((row) => row.trim())).toEqual(['above', '', '', '', '', 'below'])
      if (at !== undefined) await expectQuarters(term, await term.settledShot(), at)
      await term.press('q')
      await term.waitForPrompt()
    })
  }
})

test('IMG-01 programs that ask get true answers', async ({ term }) => {
  const { cols, rows } = (await term.stats()).metrics
  const [width, height] = await sizeOf(term, cols, rows)
  const [cellWidth, cellHeight] = await sizeOf(term, 1, 1)
  // Each answer is read up to its last character.
  await play(term, [
    "ask() { local answer; print -n $1; IFS= read -rs -d $2 answer; print -r -- \"$3 ${(V)answer}\" }",
    "ask '\\e[c' c attributes", "ask '\\e[14t' t area", "ask '\\e[16t' t cell", "ask '\\e[18t' t grid",
    "ask '\\e_Gi=31,s=1,v=1,a=q,t=d,f=24;AAAA\\e\\\\' '\\' kitty",
  ].join('\n'))
  await term.waitForText('done')
  const answers = (await term.lines()).map((line) => line.trim())
  expect(answers[0]).toMatch(/^attributes \^\[\[\?[\d;]*\b4\b/)
  expect(answers.slice(1, 5)).toEqual([
    `area ^[[4;${height};${width}`, `cell ^[[6;${cellHeight};${cellWidth}`, `grid ^[[8;${rows};${cols}`, 'kitty ^[_Gi=31;OK^[',
  ])
})

test('IMG-01 kitty sends a picture once, places it twice and deletes it', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  const [width, height] = await sizeOf(term, 6, 2)
  await term.writeHome('sent', kitty(toPng(quarters(width, height)), 'a=t,q=2,i=7,f=100'))
  const place = (placement: number, row: number, col: number): string => `print -n '\\e[${row};${col}H'; cat place${placement}`
  await term.writeHome('place1', kittyCommand('a=p,q=2,i=7,p=1'))
  await term.writeHome('place2', kittyCommand('a=p,q=2,i=7,p=2'))
  await term.writeHome('delete1', kittyCommand('a=d,q=2,d=i,i=7,p=1'))
  await term.writeHome('delete', kittyCommand('a=d,q=2,d=a'))
  await play(term, `cat sent; read -sk1; ${place(1, 2, 3)}; ${place(2, 6, 11)}; read -sk1; cat delete1; read -sk1; cat delete`)
  expect(await pictures(term)).toBe(0)
  await term.press('x')
  const [first, second] = [{ col: 2, row: 1, cols: 6, rows: 2 }, { col: 10, row: 5, cols: 6, rows: 2 }]
  await expect.poll(() => placesOf(term)).toEqual([first, second])
  await expectQuarters(term, await term.settledShot(), second)
  await term.press('x')
  await expect.poll(() => placesOf(term)).toEqual([second])
  await term.press('x')
  await expect.poll(() => pictures(term)).toBe(0)
})

/** Row of the screen that begins with a text. */
const rowOf = async (term: Terminal, text: string): Promise<number> => (await term.rows()).findIndex((row) => row.startsWith(text))

/** A picture of 12 x 4 cells between the lines `above` and `below`, then the steps of the script. */
async function playPicture(term: Terminal, script: string): Promise<void> {
  await term.writeHome('picture', iterm(toPng(quarters(...(await sizeOf(term, 12, 4))))))
  await play(term, `print above; cat picture; print; print below\nread -sk1\n${script}`)
  await expect.poll(() => placesOf(term)).toEqual([{ col: 0, row: 1, cols: 12, rows: 4 }])
}

test('IMG-02 a picture scrolls with its lines and comes back from the scrollback', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  await playPicture(term, "print -n \"\\e[$LINES;1H\"; repeat 3 print; read -sk1; repeat 40 print filler")
  await term.press('x')
  // Two of its lines are still there.
  await expect.poll(() => placesOf(term)).toEqual([{ col: 0, row: -2, cols: 12, rows: 4 }])
  expect(await rowOf(term, 'below')).toBe(2)
  await term.press('x')
  await expect.poll(() => pictures(term)).toBe(0)
  await expect.poll(async () => {
    await term.wheel(-10)
    return rowOf(term, 'above')
  }).toBeGreaterThanOrEqual(0)
  const row = 1 + await rowOf(term, 'above')
  const back = { col: 0, row, cols: 12, rows: 4 }
  await expect.poll(() => placesOf(term)).toEqual([back])
  await expectQuarters(term, await term.settledShot(), back)
})

for (const [name, script] of [
  ['the screen is cleared', "print -n '\\e[2J'"],
  ['its lines are erased', "print -n '\\e[2;1H\\e[4M'"],
  ['its lines are written over', "for row in 2 3 4 5; print -n \"\\e[$row;1H${(pl:12::x:)}\""],
] as const) {
  test(`IMG-02 a picture goes when ${name}`, async ({ launch }) => {
    const term = await launch({ settings: FLAT })
    await playPicture(term, script)
    const before = await term.settledShot()
    await term.press('x')
    await expect.poll(() => pictures(term)).toBe(0)
    const bare = await cells(term, 7, 1, 4, 4)
    expect(saturation(meanColor(before, bare))).toBeGreaterThan(0.2)
    expect(saturation(meanColor(await term.settledShot(), bare))).toBeLessThan(0.2)
  })
}

test('IMG-02 Cmd+K takes the pictures away, on the screen and in the scrollback', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  await playPicture(term, 'repeat $LINES print; cat picture; print; read -sk1; print -r -- "$LINES lines"')
  await term.press('x')
  // The first is out of sight now.
  await expect.poll(async () => (await placesOf(term)).map(({ row }) => row > 1)).toEqual([true])
  await term.command('clear')
  await expect.poll(() => pictures(term)).toBe(0)
  await term.press('x')
  await term.waitForText(' lines')
  await term.wheel(-100)
  await term.press('Shift+PageUp')
  expect(await pictures(term)).toBe(0)
})

test('IMG-02 a line written into a picture takes the place of that line only', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  await playPicture(term, "print -n '\\e[3;1H\\e[Kwritten over'")
  await term.press('x')
  await term.waitForText('written over')
  await expect.poll(() => placesOf(term)).toEqual([{ col: 0, row: 1, cols: 12, rows: 1 }, { col: 0, row: 3, cols: 12, rows: 2 }])
})

test('IMG-02 a picture stays with its lines when the window or the text changes its size and long lines wrap anew', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  await term.writeHome('picture', iterm(toPng(quarters(...(await sizeOf(term, 12, 4))))))
  await play(term, 'repeat 2 print -r -- ${(pl:$((COLUMNS - 5))::x:)}; print above; cat picture; print; print below')
  await expect.poll(() => placesOf(term)).toEqual([{ col: 0, row: 3, cols: 12, rows: 4 }])
  const { width, height } = (await term.stats()).layout.window
  const between = async (): Promise<unknown> => {
    const [at, ...others] = await placesOf(term)
    const [above, below] = [await rowOf(term, 'above'), await rowOf(term, 'below')]
    return { below: (at?.row ?? Number.NaN) - above, above: below - (at?.row ?? Number.NaN), others: others.length }
  }
  const [narrow, wide] = [5, 3]
  for (const { change, row } of [
    { change: () => term.resizeWindow(width - 300, height - 200), row: narrow },
    { change: () => term.shortcut('Cmd+Plus'), row: narrow },
    { change: () => term.shortcut('Cmd+0'), row: narrow },
    { change: () => term.resizeWindow(width, height), row: wide },
  ]) {
    const before = (await term.stats()).metrics
    await change()
    await expect.poll(async () => (await term.stats()).metrics).not.toEqual(before)
    await expect.poll(() => placesOf(term)).toEqual([{ col: 0, row, cols: 12, rows: 4 }])
    await expect.poll(between).toEqual({ below: 1, above: 4, others: 0 })
  }
  await expectQuarters(term, await term.settledShot(), { col: 0, row: wide, cols: 12, rows: 4 })
})

test('IMG-01 a picture at the lower edge scrolls the screen, and one wider than the screen is made to fit', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  const { cols, rows } = (await term.stats()).metrics
  await term.writeHome('picture', iterm(toPng(quarters(...(await sizeOf(term, 12, 4))))))
  await term.writeHome('wide', iterm(toPng(quarters(...(await sizeOf(term, cols * 1.5, 6))))))
  await play(term, "print -n \"\\e[$LINES;1H\"; print -n below; print -n '\\r\\n'; cat picture; print; print -n end; read -sk1; print -n '\\e[2J\\e[H'; cat wide")
  await expect.poll(() => placesOf(term)).toEqual([{ col: 0, row: rows - 5, cols: 12, rows: 4 }])
  // The mirror follows a scroll with a delay.
  await expect.poll(() => rowOf(term, 'below')).toBe(rows - 6)
  await expectQuarters(term, await term.settledShot(), { col: 0, row: rows - 5, cols: 12, rows: 4 })
  await term.press('x')
  await expect.poll(() => placesOf(term)).toEqual([{ col: 0, row: 0, cols, rows: 4 }])
})

test('IMG-02 the settings cover a picture, which is there again behind them', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  await playPicture(term, '')
  const before = await term.settledShot()
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await expect.poll(() => pictures(term)).toBe(0)
  await term.press('Escape')
  await term.expectScreen('terminal')
  await expect.poll(() => pictures(term)).toBe(1)
  expect(difference(before, await term.settledShot(), await term.glass()).changed).toBeLessThan(0.002)
})

test('IMG-02 a picture never shows on the other screen', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  await playPicture(term, "print -n '\\e[?1049h\\e[H'; print other; read -sk1; cat picture; read -sk1; print -n '\\e[?1049l'")
  await term.press('x')
  await term.waitForText('other')
  await expect.poll(() => pictures(term)).toBe(0)
  await term.press('x')
  await expect.poll(() => pictures(term)).toBe(1)
  await term.press('x')
  await term.waitForText('below')
  await expect.poll(() => placesOf(term)).toEqual([{ col: 0, row: 1, cols: 12, rows: 4 }])
})

test('IMG-02 each channel keeps its pictures, also one that arrives while it is not shown', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  await term.writeHome('red', iterm(toPng(plain(...(await sizeOf(term, 6, 2)), RED))))
  await term.writeHome('blue', iterm(toPng(plain(...(await sizeOf(term, 8, 3)), BLUE))))
  await play(term, "cat red; until [[ -e go ]]; do sleep 0.05; done; print; cat blue; print -n '\\a'")
  await expect.poll(() => pictures(term)).toBe(1)
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.waitForPrompt()
  expect(await pictures(term)).toBe(0)
  await term.run('touch go')
  // The bell rang behind the picture, so that is there by now.
  await expect.poll(async () => (await term.stats()).calls).toBe(1)
  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  await term.waitForText('done')
  await expect.poll(() => placesOf(term)).toEqual([{ col: 0, row: 0, cols: 6, rows: 2 }, { col: 0, row: 2, cols: 8, rows: 3 }])
  const shot = await term.settledShot()
  expect(near(hue(meanColor(shot, await cells(term, 1, 0.5, 4, 1))), 0)).toBeLessThan(25)
  expect(near(hue(meanColor(shot, await cells(term, 1, 2.5, 6, 2))), 240)).toBeLessThan(25)
  await term.shortcut('Cmd+Alt+2')
  await expect.poll(() => pictures(term)).toBe(0)
})

test('IMG-03 COLOR-02 on a monochrome tube a picture is light of the one phosphor', async ({ launch }) => {
  const term = await launch({ settings: { ...FLAT, phosphor: 'amber' } })
  const [width, height] = await sizeOf(term, 24, 3)
  const colours = [WHITE, GREEN, RED, BLUE]
  await term.writeHome('picture', iterm(toPng({ width, height, colorAt: (x) => colours[Math.floor((x * 4) / width)] ?? WHITE })))
  await play(term, 'print -r -- ${(pl:24::\\u2588:)}; cat picture')
  await expect.poll(() => pictures(term)).toBe(1)
  for (const phosphor of ['amber', 'green', 'ice'] as const) {
    await term.pickPhosphor(phosphor)
    await expect(term.osd).toHaveText('')
    const shot = await term.settledShot()
    const text = meanColor(shot, await cells(term, 2, 0, 20, 1))
    const stripes = await Promise.all(colours.map(async (_, index) => meanColor(shot, await cells(term, index * 6 + 1, 1.3, 4, 2.4))))
    for (const stripe of stripes) expect(near(hue(stripe), hue(text))).toBeLessThan(15)
    const lights = stripes.map(luminance)
    expect(lights).toEqual([...lights].sort((a, b) => b - a))
    expect(lights[0]).toBeGreaterThan(3 * (lights[3] ?? 1))
  }
})

/** From now on: how much of the first picture is drawn, frame by frame. Null while none is on the screen. */
async function watchReveal(page: Page): Promise<() => Promise<{ time: number; revealed: number }[]>> {
  await page.evaluate(() => {
    const seen: { time: number; revealed: number }[] = []
    Object.assign(window, { e2eReveal: seen })
    const look = (now: number): void => {
      const picture = window.retroTermTest?.stats().images[0]
      if (picture !== undefined) seen.push({ time: now / 1000, revealed: picture.revealed })
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  return () => page.evaluate(() => (window as unknown as { e2eReveal: { time: number; revealed: number }[] }).e2eReveal)
}

for (const [rows, shortest, longest] of [[4, 1.1, 1.4], [22, 1.8, 2.3]] as const) {
  test(`IMG-04 the beam writes a picture of ${rows} lines from the top in about ${rows === 4 ? 1.2 : 2} s`, async ({ launch }) => {
    const term = await launch({ settings: STILL })
    await term.writeHome('picture', iterm(toPng(plain(...(await sizeOf(term, 20, rows)), WHITE))))
    await play(term, 'read -sk1; cat picture')
    const watch = await watchLight(term.page, await Promise.all([0.05, 0.45, 0.85].map((part) => cells(term, 2, part * rows, 16, 0.1 * rows))))
    await warm(term, watch)
    const reveal = await watchReveal(term.page)
    await term.press('x')
    await expect.poll(async () => (await reveal()).at(-1)?.revealed).toBe(1)
    const seen = await reveal()
    const end = seen.find(({ revealed }) => revealed === 1)?.time ?? 0
    const seconds = end - (seen[0]?.time ?? 0)
    const frames = watch.frames
    const last = await framesFor(watch, 0.3)
    const lit = [0, 1, 2].map((index) => {
      const light = (frame: LightFrame | undefined): number => luminance(frame?.colors[index] ?? { r: 0, g: 0, b: 0 })
      return { time: frames.find((frame) => light(frame) > light(last.at(-1)) / 2)?.time ?? 0, glow: Math.max(...frames.map(light)) / light(last.at(-1)) }
    })
    // The line being written glows.
    for (const { glow } of lit) expect(glow).toBeGreaterThan(1.15)
    expect(seconds).toBeGreaterThan(shortest)
    expect(seconds).toBeLessThan(longest)
    const [top, middle, bottom] = lit.map(({ time }) => time)
    expect((middle ?? 0) - (top ?? 0)).toBeGreaterThan(0.25 * seconds)
    expect((bottom ?? 0) - (middle ?? 0)).toBeGreaterThan(0.25 * seconds)
  })
}

test('IMG-04 text and keys do not wait for the beam', async ({ launch }) => {
  const term = await launch({ settings: STILL })
  await term.writeHome('picture', iterm(toPng(plain(...(await sizeOf(term, 20, 18)), WHITE))))
  await play(term, 'cat picture; print; print below; read -sk1 key; print -r -- "got $key"')
  await term.waitForText('below')
  await expect.poll(() => pictures(term)).toBe(1)
  await term.press('x')
  await term.waitForText('got x')
  const { images: [picture] } = await term.stats()
  expect(picture?.revealed).toBeLessThan(1)
})

test('IMG-04 scrolling away and back does not start the beam again', async ({ launch }) => {
  const term = await launch({ settings: STILL })
  await term.writeHome('picture', iterm(toPng(plain(...(await sizeOf(term, 20, 12)), WHITE))))
  await play(term, 'repeat 80 print filler; cat picture')
  const reveal = await watchReveal(term.page)
  const awayAndBack = async (): Promise<void> => {
    await term.wheel(-60)
    await expect.poll(() => pictures(term)).toBe(0)
    await term.wheel(60)
    await expect.poll(() => pictures(term)).toBe(1)
  }
  await expect.poll(async () => (await reveal()).at(-1)?.revealed ?? 0).toBeGreaterThan(0.1)
  await awayAndBack()
  const half = (await reveal()).at(-1)?.revealed ?? 1
  await expect.poll(async () => (await reveal()).at(-1)?.revealed).toBe(1)
  await awayAndBack()
  const seen = (await reveal()).map(({ revealed }) => revealed)
  expect(half).toBeLessThan(1)
  seen.slice(1).forEach((revealed, index) => { expect(revealed).toBeGreaterThanOrEqual(seen[index] ?? 0) })
})

for (const [name, settings] of [['with effects off', { effects: 'off' }], ['with reduced motion', {}], ['when it is turned off', { slowScan: false }]] as const) {
  test(`IMG-04 ${name} a picture is there at once`, async ({ launch }) => {
    const term = await launch({ settings: { ...STILL, ...settings } })
    if (name === 'with reduced motion') await term.page.emulateMedia({ reducedMotion: 'reduce' })
    await term.writeHome('picture', iterm(toPng(plain(...(await sizeOf(term, 20, 12)), WHITE))))
    const reveal = await watchReveal(term.page)
    await play(term, 'cat picture')
    await expect.poll(async () => (await reveal()).length).toBeGreaterThan(5)
    expect((await reveal()).every(({ revealed }) => revealed === 1)).toBe(true)
  })
}

test('IMG-05 a broken or endless picture does not eat the text behind it', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  const file = toPng(quarters(200, 200))
  const half = (text: string): string => text.slice(0, Math.floor(text.length / 2))
  const broken = {
    'iterm-cut': half(iterm(file)),
    'parts-cut': half(itermParts(file)),
    'kitty-cut': half(kitty(file, 'a=T,q=2,f=100')),
    'sixel-cut': half(sixel(quarters(200, 200))),
    'not-base64': iterm(file).replace(/.{8}(?=.{8}$)/s, '%&()%&()'),
    'no-picture': iterm(Buffer.from('This is no picture, whatever it says it is.')),
    'half-a-file': iterm(file.subarray(0, 200)),
    'too-large': iterm(toHugePng(5000)),
  }
  for (const [name, bytes] of Object.entries(broken)) await term.writeHome(name, bytes)
  const all = Object.keys(broken)
  await play(term, [
    ...all.map((name) => `cat ${name}; print; print -r -- "behind ${name}"`),
    // 34.7 million characters that never end.
    "print -n '\\e]1337;File=inline=1:'; head -c 26000000 /dev/zero | base64; print -r -- 'behind endless'",
  ].join('\n'))
  await term.waitForText('behind endless', 20_000)
  await term.waitForText('done')
  const text = await term.screenText()
  for (const name of all) expect(text).toContain(`behind ${name}`)
  expect(text).not.toMatch(/[A-Za-z0-9+/]{40}/)
  expect(await pictures(term)).toBe(0)
  // And the next picture shows.
  await term.press('x')
  await term.waitForPrompt()
  await term.writeHome('picture', iterm(file))
  await term.start('cat picture')
  await expect.poll(() => pictures(term)).toBe(1)
})

for (const [name, medium] of [['a file', 'f'], ['a temporary file', 't'], ['shared memory', 's']] as const) {
  test(`IMG-05 kitty pictures from ${name} are refused, and the file stays`, async ({ launch }) => {
    const term = await launch({ settings: FLAT })
    // The protocol lets a terminal delete temporary files with this in their name.
    const path = join(term.dirs.home, 'tty-graphics-protocol.png')
    const file = toPng(quarters(40, 40))
    await writeFile(path, file)
    await term.writeHome('ask', kitty(Buffer.from(path), `a=T,i=5,f=100,t=${medium}`))
    await play(term, "cat ask; IFS= read -rs -d '\\' answer; print -r -- ${(V)answer}")
    await term.waitForText('done')
    expect(await term.screenText()).toMatch(/\^\[_Gi=5;EINVAL:/)
    expect(await pictures(term)).toBe(0)
    expect(await readFile(path)).toEqual(file)
  })
}

test('IMG-05 all channels share 256 MB for pictures, and the oldest go first', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  // 64 MB each once it is decoded.
  await term.writeHome('huge', iterm(toHugePng(4096), ';width=10;height=3;preserveAspectRatio=0'))
  await play(term, 'cat huge; print; cat huge')
  const [first, second] = [{ col: 0, row: 0, cols: 10, rows: 3 }, { col: 0, row: 3, cols: 10, rows: 3 }]
  await expect.poll(() => placesOf(term)).toEqual([first, second])
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.waitForPrompt()
  await play(term, 'cat huge; read -sk1; print; cat huge')
  await expect.poll(() => placesOf(term)).toEqual([first])
  await term.shortcut('Cmd+Alt+1')
  await expect.poll(() => placesOf(term)).toEqual([first, second])
  await term.shortcut('Cmd+Alt+2')
  await term.expectChannel(2)
  await term.press('x')
  await expect.poll(() => placesOf(term)).toEqual([first, second])
  await term.shortcut('Cmd+Alt+1')
  await expect.poll(() => placesOf(term)).toEqual([second])
})

const RC = "unset HISTFILE\nPS1='ready> '\n"

for (const [shell, rc] of [['zsh', '.zshrc'], ['bash', '.bash_profile']] as const) {
  const start = { env: { RETRO_TERM_SHELL: `/bin/${shell}`, BASH_SILENCE_DEPRECATION_WARNING: '1' }, settings: FLAT }

  test(`IMG-06 imgcat shows a PNG, a JPEG and a GIF in ${shell}`, async ({ launch }) => {
    const term = await launch({ ...start, files: { [rc]: RC } })
    const [width, height] = await sizeOf(term, 8, 2)
    const files = [['a.png', toPng(plain(width, height, RED)), 0], ['b c.jpg', await toJpeg(term.page, plain(width, height, GREEN)), 120], ['d.gif', toGif(plain(width, height, BLUE)), 240]] as const
    for (const [name, file] of files) await writeFile(join(term.dirs.home, name), file)
    await term.run('clear')
    await term.run("imgcat a.png 'b c.jpg' d.gif")
    await expect.poll(async () => (await placesOf(term)).map(({ col, cols, rows }) => ({ col, cols, rows }))).toEqual(files.map(() => ({ col: 0, cols: 8, rows: 2 })))
    const shot = await term.settledShot()
    for (const [index, { row }] of (await placesOf(term)).entries()) {
      const colour = meanColor(shot, await cells(term, 1, row + 0.4, 6, 1.2))
      expect(saturation(colour)).toBeGreaterThan(0.5)
      expect(near(hue(colour), files[index]?.[2] ?? 0)).toBeLessThan(25)
    }
  })

  for (const [own, lines] of [
    ['a function', "imgcat() { echo 'this is a function'; }\n"],
    ['an alias', "alias imgcat='echo this is an alias'\n"],
    ['a command', 'chmod +x ~/bin/imgcat\nPATH=~/bin:$PATH\n'],
  ] as const) {
    test(`IMG-06 the user's own imgcat, one that is ${own}, wins in ${shell}`, async ({ launch }) => {
      const term = await launch({ ...start, files: { [rc]: RC + lines, 'bin/imgcat': '#!/bin/sh\necho this is a command\n' } })
      expect(await term.run('imgcat a.png')).toMatch(new RegExp(`^this is ${own}`, 'm'))
    })
  }
}
