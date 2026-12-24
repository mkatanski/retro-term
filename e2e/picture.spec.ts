import type { Settings } from '../src/shared/settings'
import { expect, test } from './support/fixtures'
import { changeBetween, flashTimes, lightOf, mostPerSecond, watchLight, type LightFrame, type LightWatch } from './support/light'
import { decodePng, luminance, meanColor, pixelAt, type Region } from './support/pixels'
import type { Terminal } from './support/terminal'

// These tests look at the light that leaves the screen, because the state behind it says nothing about a broken shader.

/** Without the knob's snow, hum and jitter only what a test provokes can move. */
const STILL: Partial<Settings> = { interference: 0 }

/** Region of whole cells; `col` and `row` may be fractional. */
async function cells(term: Terminal, col: number, row: number, cols: number, rows: number): Promise<Region> {
  const from = await term.cellPoint({ col: col - 0.5, row: row - 0.5 })
  const to = await term.cellPoint({ col: col + cols - 0.5, row: row + rows - 0.5 })
  return { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y }
}

/** Runs a script that takes the screen for itself: no prompt, no cursor, one step per key. */
async function play(term: Terminal, script: string): Promise<void> {
  await term.writeHome('play.zsh', `printf '\\e[2J\\e[H\\e[?25l'\n${script}\nprint -n done\nread -sk1\n`)
  await term.start('zsh play.zsh')
}

async function framesFor(watch: LightWatch, seconds: number): Promise<LightFrame[]> {
  const from = await watch.now()
  await expect.poll(() => watch.frames.at(-1)?.time ?? 0).toBeGreaterThan(from + seconds)
  return watch.frames.filter(({ time }) => time >= from && time <= from + seconds)
}

/** The tube has warmed up and its supply no longer swings, which the picture shows. */
async function warm(term: Terminal, watch: LightWatch): Promise<void> {
  await expect.poll(async () => (await term.stats()).signal.power).toBe(1)
  await framesFor(watch, 0.6)
}

const peak = (frames: readonly LightFrame[]): number => Math.max(...frames.map(lightOf))
const floor = (frames: readonly LightFrame[]): number => Math.min(...frames.map(lightOf))

test('FX-04 the bell lights up the whole screen for a moment', async ({ launch }) => {
  const term = await launch({ settings: STILL })
  await play(term, "read -sk1; printf '\\a'")
  const watch = await watchLight(term.page, [await cells(term, 20, 8, 10, 4)])
  await warm(term, watch)
  const calm = await framesFor(watch, 0.5)
  await term.press('x')
  await expect.poll(async () => (await term.stats()).flashes).toBe(1)
  await expect.poll(() => peak(watch.frames.slice(-100))).toBeGreaterThan(1.5 * peak(calm))
  await expect.poll(() => lightOf(watch.frames.at(-1) ?? { time: 0, colors: [] })).toBeLessThan(1.05 * peak(calm))
  const lit = watch.frames.filter((frame) => frame.time > (calm.at(-1)?.time ?? 0) && lightOf(frame) > 1.1 * peak(calm)).map(({ time }) => time)
  expect((lit.at(-1) ?? 0) - (lit[0] ?? 0)).toBeLessThan(0.2)
})

test('FX-03 the glitch of a failed command tears the picture', async ({ launch }) => {
  const term = await launch({ settings: STILL })
  // Upright bars: only a picture that moves sideways changes the light of a single cell by much.
  await term.run('clear; repeat 12 print -r -- ${(pl:60::\\u2588 :)}')
  await expect(term.osd).toHaveText('')
  const boxes = await Promise.all(Array.from({ length: 48 }, (_, index) => cells(term, 10 + 4 * (index % 8), 2 * Math.floor(index / 8), 1, 1)))
  await term.waitForPrompt()
  const watch = await watchLight(term.page, boxes)
  await warm(term, watch)
  const calm = await framesFor(watch, 0.5)
  const [still] = calm
  if (still === undefined) throw new Error('No frames')
  expect(Math.max(...calm.map((frame) => changeBetween(still, frame)))).toBeLessThan(0.05)
  await term.run('false')
  await expect.poll(async () => (await term.stats()).glitches).toBe(1)
  await expect.poll(() => Math.max(...watch.frames.map((frame) => (frame.time > still.time ? changeBetween(still, frame) : 0)))).toBeGreaterThan(0.3)
  await expect.poll(() => changeBetween(still, watch.frames.at(-1) ?? still)).toBeLessThan(0.05)
})

test('CRT-02 every other scanline is dark in full, and none with effects off', async ({ launch }) => {
  const term = await launch({ settings: STILL })
  await play(term, 'repeat 6 print -r -- ${(pl:60::\\u2588:)}; read -sk1')
  const lit = await cells(term, 20, 1, 6, 4)
  const bare = await cells(term, 20, 9, 6, 4)
  /** Light of the darkest rows of pixels next to that of the brightest. */
  const darkToBright = async (region: Region): Promise<number> => {
    await term.settledShot(region)
    const shot = decodePng(await term.page.screenshot({ scale: 'device', omitBackground: true }))
    const dpr = shot.width / (await term.stats()).layout.window.width
    const rows = Array.from({ length: Math.floor(region.height * dpr) }, (_, row) =>
      luminance(meanColor(shot, { x: region.x * dpr, y: Math.floor(region.y * dpr) + row, width: region.width * dpr, height: 1 })))
    const sorted = rows.sort((a, b) => a - b)
    const quarter = Math.floor(sorted.length / 4)
    const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length
    return mean(sorted.slice(0, quarter)) / mean(sorted.slice(-quarter))
  }
  for (const region of [lit, bare]) {
    const ratio = await darkToBright(region)
    expect(ratio).toBeGreaterThan(0.5)
    expect(ratio).toBeLessThan(0.7)
  }
  await term.setEffects('off')
  await expect(term.osd).toHaveText('')
  for (const region of [lit, bare]) expect(await darkToBright(region)).toBeGreaterThan(0.95)
})

test('CRT-05 erased text glows on for a moment and is gone after 600 ms', async ({ launch }) => {
  const term = await launch({ settings: { ...STILL, phosphor: 'green' } })
  await play(term, "repeat 6 print -r -- ${(pl:60::\\u2588:)}; read -sk1; printf '\\e[2J'")
  const watch = await watchLight(term.page, [await cells(term, 20, 1, 6, 4)])
  await warm(term, watch)
  const lit = floor(await framesFor(watch, 0.5))
  const pressed = await watch.now()
  await term.press('x')
  const goneAt = (): number | undefined => watch.frames.find((frame) => frame.time > pressed && lightOf(frame) < 0.9 * lit)?.time
  await expect.poll(goneAt).toBeDefined()
  const gone = goneAt() ?? 0
  await expect.poll(() => watch.frames.at(-1)?.time ?? 0).toBeGreaterThan(gone + 1.5)
  const dark = floor(watch.frames.filter(({ time }) => time > gone + 1.2))
  const trail = (from: number, to: number): number[] =>
    watch.frames.filter(({ time }) => time >= gone + from && time < gone + to).map((frame) => (lightOf(frame) - dark) / (lit - dark))
  expect(Math.max(...trail(0.01, 0.06))).toBeGreaterThan(0.1)
  expect(Math.max(...trail(0.6, 1.2))).toBeLessThan(0.05)
})

for (const effects of ['full', 'subtle', 'off'] as const) {
  test(`CRT-01 the mouse and the picture agree on where a corner cell is, effects ${effects}`, async ({ launch }) => {
    const term = await launch({ settings: { ...STILL, effects } })
    const { cols, rows } = (await term.stats()).metrics
    await play(term, `for at in '1;1' '1;${cols}' '${rows};1' '${rows};${cols}'; do printf '\\e[2J\\e[%sH\\e[7m \\e[0m' $at; read -sk1; done`)
    for (const cell of [{ col: 0, row: 0 }, { col: cols - 1, row: 0 }, { col: 0, row: rows - 1 }, { col: cols - 1, row: rows - 1 }]) {
      const expected = await term.cellPoint(cell)
      const { cellWidth, cellHeight } = (await term.stats()).metrics
      const around = { x: Math.floor(expected.x - 2 * cellWidth), y: Math.floor(expected.y - 1.5 * cellHeight), width: Math.ceil(4 * cellWidth), height: Math.ceil(3 * cellHeight) }
      /** Middle of the lit block; nowhere when there is none of about the size of a cell. */
      const centre = async (): Promise<{ x: number; y: number }> => {
        const shot = await term.settledShot(around)
        const pixels = Array.from({ length: around.width * around.height }, (_, index) => {
          const [x, y] = [around.x + (index % around.width), around.y + Math.floor(index / around.width)]
          return { x, y, light: luminance(pixelAt(shot, x, y)) }
        })
        const half = Math.max(...pixels.map(({ light }) => light)) / 2
        const block = pixels.filter(({ light }) => light > half)
        const size = block.length / (cellWidth * cellHeight)
        if (size < 0.3 || size > 1.3) return { x: Number.NaN, y: Number.NaN }
        const mean = (pick: (pixel: (typeof pixels)[number]) => number): number => block.reduce((sum, pixel) => sum + pick(pixel), 0) / block.length
        return { x: mean(({ x }) => x + 0.5), y: mean(({ y }) => y + 0.5) }
      }
      await expect.poll(async () => Math.abs((await centre()).x - expected.x), `column of ${JSON.stringify(cell)}`).toBeLessThan(1.5)
      // Scanlines cut the block at its upper or lower end.
      expect(Math.abs((await centre()).y - expected.y), `row of ${JSON.stringify(cell)}`).toBeLessThan(2.5)
      await term.press('x')
    }
  })
}

for (const phosphor of ['amber', 'color'] as const) {
  test(`NFR-08 a program that keeps redrawing part of the screen does not make it flash, ${phosphor}`, async ({ launch }) => {
    const term = await launch({ settings: { ...STILL, phosphor } })
    const { cols } = (await term.stats()).metrics
    for (const pause of ['0.16', '0.09']) {
      await play(term, `repeat 60; do for c in M W; do printf '\\e[4;1H'; repeat 5 print -r -- \${(pl:${cols - 1}::$c:)}; sleep ${pause}; done; done`)
      await term.waitForText(/^[MW]{20}/m)
      const watch = await watchLight(term.page, [await cells(term, 20, 3, 20, 5)])
      await warm(term, watch)
      const times = flashTimes(await framesFor(watch, 3))
      expect(mostPerSecond(times), `redrawn every ${pause} s`).toBeLessThanOrEqual(3)
      await term.press('Control+c')
      await term.waitForPrompt()
    }
  })
}

test('FX-08 the cursor blinks, and stays lit with reduced motion', async ({ launch }) => {
  const term = await launch({ settings: STILL })
  await term.run('clear')
  const watch = await watchLight(term.page, [await cells(term, 'ready> '.length, 0, 1, 1)])
  await warm(term, watch)
  const blinking = await framesFor(watch, 2.5)
  expect(floor(blinking)).toBeLessThan(0.4 * peak(blinking))
  await term.page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(async () => {
    const steady = await framesFor(watch, 1.2)
    return floor(steady) / peak(steady)
  }).toBeGreaterThan(0.95)
})

test('CRT-05 in subtle the cursor goes dark between two blinks', async ({ launch }) => {
  const term = await launch({ settings: { ...STILL, effects: 'subtle', phosphor: 'green' } })
  await term.run('clear')
  const watch = await watchLight(term.page, [await cells(term, 'ready> '.length, 0, 1, 1), await cells(term, 30, 0, 1, 1)])
  // Long enough for the afterglow of the last change to have ended, which hides the problem.
  await framesFor(watch, 3.5)
  const frames = await framesFor(watch, 2)
  const [cursor, empty] = [0, 1].map((index) => frames.map(({ colors }) => luminance(colors[index] ?? { r: 0, g: 0, b: 0 })))
  const base = Math.max(...(empty ?? []))
  expect((Math.min(...(cursor ?? [])) - base) / (Math.max(...(cursor ?? [])) - base)).toBeLessThan(0.05)
})

test('COLOR-01 the new preset is on the glass within 100 ms, afterglow included', async ({ launch }) => {
  const term = await launch({ settings: STILL })
  await play(term, 'repeat 6 print -r -- ${(pl:60::\\u2588:)}; read -sk1')
  const watch = await watchLight(term.page, [await cells(term, 20, 1, 6, 4), await cells(term, 20, 9, 6, 4)])
  await warm(term, watch)
  const clicked = term.page.evaluate(() => new Promise<number>((resolve) => {
    window.addEventListener('click', ({ timeStamp }) => { resolve(timeStamp / 1000) }, { capture: true, once: true })
  }))
  await term.phosphor('green').click()
  const from = await clicked
  await expect.poll(() => watch.frames.at(-1)?.time ?? 0).toBeGreaterThan(from + 1)
  const isGreen = ({ colors }: LightFrame): boolean => colors.every(({ r, g, b }) => g > 1.2 * r && g > 1.2 * b)
  const late = watch.frames.filter((frame) => frame.time > from + 0.1)
  expect(late.filter((frame) => !isGreen(frame))).toEqual([])
})

test('FX-05 on power off the picture collapses into a bright line', async ({ launch }) => {
  const term = await launch({ settings: STILL })
  await term.run('clear; repeat 40 print -r -- ${(pl:60::M:)}')
  const { screen } = (await term.stats()).layout
  const strip = (height: number, at: number): Region => ({ x: screen.x + screen.width * 0.4, y: screen.y + screen.height * at - height / 2, width: screen.width * 0.2, height })
  const watch = await watchLight(term.page, [strip(4, 0.5), strip(40, 0.25)])
  await warm(term, watch)
  const lights = ({ colors }: LightFrame): number[] => colors.map(luminance)
  const before = watch.frames.at(-1) ?? { time: 0, colors: [] }
  const [middleBefore = 0, aboveBefore = 0] = lights(before)
  const quit = term.app.waitForEvent('close')
  await term.start('exit')
  await quit
  const collapsed = watch.frames.filter((frame) => {
    const [middle = 0, above = 0] = lights(frame)
    return frame.time > before.time && middle > 3 * middleBefore && above < 0.1 * aboveBefore
  })
  expect(collapsed.length).toBeGreaterThan(1)
})
