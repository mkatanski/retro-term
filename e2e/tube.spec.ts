import type { Page } from '@playwright/test'
import { toOklch } from '../src/renderer/gpu/text/color-space'
import { srgbToLinear, type LinearRgb } from '../src/renderer/gpu/phosphor'
import { IPC } from '../src/shared/ipc'
import { expect, test } from './support/fixtures'
import { SMALLEST, type Cell } from './support/geometry'
import { changeBetween, flashTimes, lightOf, mostPerSecond, watchLight, type LightFrame, type LightWatch } from './support/light'
import { brightestColor, difference, luminance, meanColor, pixelAt, saturation, type Image, type Region, type Rgb } from './support/pixels'
import { STILL, cells, floor, framesFor, play, warm } from './support/stage'
import type { Terminal } from './support/terminal'

const MINUTES = 60

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length

/** Main tells the page how busy the machine is, as the load meter does. */
const setLoad = (term: Terminal, load: number): Promise<void> =>
  term.app.evaluate(({ BrowserWindow }, [channel, value]) => {
    BrowserWindow.getAllWindows()[0]?.webContents.send(channel, value)
  }, [IPC.systemLoad, load] as const)

const loadFelt = async (term: Terminal): Promise<number> => (await term.stats()).signal.load

// The ghost

/** The radar would take the place of the still picture. */
const UNDISTURBED = { ...STILL, idleMinutes: 0 }
const BLOCKS = 'repeat 6 print -r -- ${(pl:40::\\u2588:)}'

/** A screen that shows a block of text, then nothing, in turns, and how much of the text stays behind. */
interface GhostStage {
  /** Shows the text, lets the time pass and takes the text away again. */
  stand(minutes: number): Promise<void>
  /** Light where the text stood, as a share of its own: 0 when nothing has burnt in. Waits for the afterglow to end. */
  ghost(): Promise<number>
}

async function ghostStage(term: Terminal): Promise<GhostStage> {
  await play(term, `while read -sk1; do ${BLOCKS}; read -sk1; printf '\\e[2J\\e[H'; done`)
  const watch = await watchLight(term.page, [await cells(term, 10, 1, 20, 4), await cells(term, 60, 1, 20, 4)])
  await warm(term, watch)
  /** Flicker changes both places alike, so the bare one tells how bright the other would be without anything on it. */
  const here = (frames: readonly LightFrame[]): number =>
    mean(frames.map(({ colors: [text, bare] }) => luminance(text ?? { r: 0, g: 0, b: 0 }) / luminance(bare ?? { r: 0, g: 0, b: 0 })))
  const empty = here(await framesFor(watch, 0.3))
  let lit = Number.NaN

  return {
    async stand(minutes) {
      await term.press('x')
      await term.waitForText(/^█{40}$/m)
      if (Number.isNaN(lit)) lit = here((await framesFor(watch, 0.8)).slice(-5))
      const { frames } = await term.stats()
      await term.passTime(minutes * MINUTES)
      await expect.poll(async () => (await term.stats()).frames).toBeGreaterThan(frames)
      await term.press('x')
      await expect.poll(() => term.screenText()).not.toContain('█')
    },
    async ghost() {
      let share = Number.POSITIVE_INFINITY
      await expect
        .poll(async () => {
          const before = share
          share = (here(await framesFor(watch, 0.3)) - empty) / (lit - empty)
          return Math.abs(share - before)
        })
        .toBeLessThan(0.0004)
      return share
    },
  }
}

test('TUBE-01 a picture that stands for minutes leaves a faint ghost, and other content takes it away', async ({ launch }) => {
  const term = await launch({ settings: { ...UNDISTURBED, burnIn: 1 } })
  const stage = await ghostStage(term)
  await stage.stand(5)
  const early = await stage.ghost()
  await stage.stand(15)
  const full = await stage.ghost()
  expect(full).toBeGreaterThan(0.015)
  expect(full).toBeLessThan(0.06)
  expect(early).toBeGreaterThan(0.4 * full)
  expect(early).toBeLessThan(0.75 * full)
  await term.passTime(10 * MINUTES)
  await expect.poll(() => stage.ghost()).toBeLessThan(0.15 * full)
})

for (const [name, settings, isVisible] of [
  ['as it comes from the factory it can be seen', {}, true],
  ['at 0 there is none', { burnIn: 0 }, false],
  ['with effects off there is none', { burnIn: 1, effects: 'off' }, false],
] as const) {
  test(`TUBE-01 burn-in: ${name}`, async ({ launch }) => {
    const term = await launch({ settings: { ...UNDISTURBED, ...settings } })
    const stage = await ghostStage(term)
    await stage.stand(20)
    const ghost = await stage.ghost()
    if (isVisible) expect(ghost).toBeGreaterThan(0.008)
    else expect(Math.abs(ghost)).toBeLessThan(0.0005)
  })
}

test('TUBE-03 degaussing takes the ghost away', async ({ launch }) => {
  const term = await launch({ settings: { ...UNDISTURBED, burnIn: 1 } })
  const stage = await ghostStage(term)
  await stage.stand(20)
  expect(await stage.ghost()).toBeGreaterThan(0.015)
  await term.shortcut('Cmd+Shift+D')
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  await expect.poll(async () => (await term.stats()).signal.degauss).toBe(0)
  expect(Math.abs(await stage.ghost())).toBeLessThan(0.0005)
})

/** Times of the frames drawn during so many seconds, on the page's clock. */
const drawnDuring = (page: Page, seconds: number): Promise<number[]> =>
  page.evaluate((length) => new Promise<number[]>((resolve) => {
    const frames = (): number => window.retroTermTest?.stats().frames ?? Number.NaN
    const times: number[] = []
    const started = performance.now()
    let last = frames()
    const look = (now: number): void => {
      const current = frames()
      if (current !== last) times.push(now / 1000)
      last = current
      if (now - started > length * 1000) resolve(times)
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }), seconds)

test('TUBE-02 for the burn-in alone a still picture is drawn every few seconds, without it never', async ({ launch }) => {
  const drawn = await Promise.all([{ burnIn: 1 }, { burnIn: 0 }].map(async (settings) => {
    const term = await launch({ settings: { ...STILL, ...settings, effects: 'subtle' } })
    await play(term, BLOCKS)
    // The afterglow and what a start brings with it are over.
    await expect.poll(async () => (await drawnDuring(term.page, 0.5)).length).toBeLessThanOrEqual(1)
    return drawnDuring(term.page, 6)
  }))
  const [burning = [], clean = []] = drawn
  expect(clean).toEqual([])
  expect(burning.length).toBeGreaterThanOrEqual(1)
  burning.slice(1).forEach((time, index) => { expect(time - (burning[index] ?? 0)).toBeGreaterThan(2) })
})

// The coil

/** Upright bars in the upper left, where the coil pulls hard, one box of light for each bar and each gap. */
async function watchBars(term: Terminal): Promise<LightWatch> {
  await play(term, 'repeat 14 print -r -- ${(pl:60::\\u2588 :)}')
  await term.waitForText('done')
  const boxes = await Promise.all(Array.from({ length: 48 }, (_, index) => cells(term, 1 + 5 * (index % 8), 2 * Math.floor(index / 8), 1, 1)))
  const watch = await watchLight(term.page, boxes)
  await warm(term, watch)
  return watch
}

const lastOf = (frames: readonly LightFrame[]): LightFrame => {
  const last = frames.at(-1)
  if (last === undefined) throw new Error('No frames')
  return last
}

/** From the first to the last frame that is meant, in seconds. */
const spanOf = (frames: readonly LightFrame[], isMeant: (frame: LightFrame) => boolean): number => {
  const times = frames.filter(isMeant).map(({ time }) => time)
  return (times.at(-1) ?? 0) - (times[0] ?? 0)
}

/** The frames from now on until the coil has been on and is off again. */
async function coilFrames(term: Terminal, watch: LightWatch, switchOn: () => Promise<void>): Promise<LightFrame[]> {
  const field = async (): Promise<number> => (await term.stats()).signal.degauss
  const from = await watch.now()
  await switchOn()
  await expect.poll(field, { intervals: [20] }).toBeGreaterThan(0)
  await expect.poll(field).toBe(0)
  await framesFor(watch, 0.2)
  return watch.frames.filter(({ time }) => time >= from)
}

for (const phosphor of ['amber', 'color'] as const) {
  test(`TUBE-03 degaussing swirls the picture for about 1.4 s and lets go of it, ${phosphor}`, async ({ launch }) => {
    const term = await launch({ settings: { ...STILL, phosphor } })
    const watch = await watchBars(term)
    const still = lastOf(await framesFor(watch, 0.3))
    const frames = await coilFrames(term, watch, () => term.menuItem(/^Degauss/))
    const change = (frame: LightFrame): number => changeBetween(still, frame)
    expect(Math.max(...frames.map(change))).toBeGreaterThan(0.4)
    const seconds = spanOf(frames, (frame) => change(frame) > 0.1)
    expect(seconds).toBeGreaterThan(0.8)
    expect(seconds).toBeLessThan(1.5)
    expect(change(lastOf(frames))).toBeLessThan(0.03)
    // A tube with beams for three colours has them torn apart.
    const colourful = (frame: LightFrame): number => Math.max(...frame.colors.map(saturation))
    if (phosphor === 'color') expect(Math.max(...frames.map(colourful))).toBeGreaterThan(colourful(still) + 0.3)
  })
}

test('TUBE-03 keys reach the shell while the coil is on', async ({ term }) => {
  await play(term, 'read -sk1 key; print -r -- "got $key"')
  await term.shortcut('Cmd+Shift+D')
  await expect.poll(async () => (await term.stats()).signal.degauss).toBeGreaterThan(0)
  await term.press('x')
  await term.waitForText('got x')
  expect((await term.stats()).signal.degauss, 'the answer came before the coil was off').toBeGreaterThan(0)
})

test('TUBE-03 the lamps dip with the coil, which stays hot for 3 s', async ({ launch }) => {
  const term = await launch({ settings: STILL })
  const [power] = (await term.stats()).layout.leds
  if (power === undefined) throw new Error('No lamp')
  const { cx, cy, radius } = power
  const watch = await watchLight(term.page, [{ x: cx - radius / 2, y: cy - radius / 2, width: radius, height: radius }])
  await warm(term, watch)
  const lit = lightOf(lastOf(watch.frames))
  const from = await watch.now()
  const frames = await coilFrames(term, watch, () => term.shortcut('Cmd+Shift+D'))
  expect(floor(frames)).toBeLessThan(0.8 * lit)
  expect(lightOf(lastOf(frames))).toBeGreaterThan(0.98 * lit)

  await term.shortcut('Cmd+Shift+D')
  await expect(term.osd).toHaveText('COIL IS HOT')
  expect((await term.stats()).degausses).toBe(1)
  await expect.poll(async () => {
    await term.shortcut('Cmd+Shift+D')
    return (await term.stats()).degausses
  }, { intervals: [100] }).toBe(2)
  const cooled = (await watch.now()) - from
  expect(cooled).toBeGreaterThan(2.9)
  expect(cooled).toBeLessThan(5)
})

test('TUBE-03 the settings switch the coil on, too, and say that it is hot in their help line', async ({ term }) => {
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  const button = term.settingsPanel.getByRole('button', { name: 'Degauss now' })
  while (!(await button.evaluate((element) => element === document.activeElement))) await term.press('ArrowDown')
  await term.press('Enter')
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  await term.press('Enter')
  await expect(term.settingsPanel.getByRole('status')).toHaveText(/coil is hot/i)
  await expect(term.osd).toHaveText('')
  expect((await term.stats()).degausses).toBe(1)
})

for (const [name, effects] of [['with effects off', 'off'], ['with reduced motion', 'full']] as const) {
  test(`TUBE-04 ${name} degaussing only dims the picture for 150 ms`, async ({ launch }) => {
    const term = await launch({ settings: { ...STILL, effects } })
    if (effects === 'full') await term.page.emulateMedia({ reducedMotion: 'reduce' })
    const watch = await watchBars(term)
    const still = lastOf(await framesFor(watch, 0.3))
    const frames = await coilFrames(term, watch, () => term.shortcut('Cmd+Shift+D'))
    const share = (frame: LightFrame): number => lightOf(frame) / lightOf(still)
    /** What is left of a change when all places got darker by the same share: something has moved. */
    const movement = (frame: LightFrame): number =>
      mean(frame.colors.map((color, index) => Math.abs(luminance(color) / share(frame) - luminance(still.colors[index] ?? color)))) / lightOf(still)
    expect(Math.min(...frames.map(share))).toBeLessThan(0.85)
    expect(Math.min(...frames.map(share))).toBeGreaterThan(0.4)
    expect(Math.max(...frames.map(movement))).toBeLessThan(0.03)
    expect(spanOf(frames, (frame) => share(frame) < 0.97)).toBeLessThan(0.25)
    expect(share(lastOf(frames))).toBeCloseTo(1, 2)
  })
}

test('TUBE-04 NFR-08 the coil, the bell and other channels together never flash more than three times a second', async ({ launch }) => {
  const term = await launch({ settings: { ...STILL, glow: 1, brightness: 1 } })
  await term.resizeWindow(SMALLEST.width, SMALLEST.height)
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.writeHome('noise.zsh', "printf '\\e[?25l'; repeat 20 print -r -- ${(pl:$COLUMNS::M:)}; repeat 60; do printf '\\a'; sleep 0.1; done\n")
  await term.start('zsh noise.zsh')
  const { x, y, width, height } = await term.glass()
  const quarters = [[0, 0], [1, 0], [0, 1], [1, 1]] as const
  const watch = await watchLight(term.page, quarters.map(([right, below]) => ({ x: x + (right * width) / 2, y: y + (below * height) / 2, width: width / 2, height: height / 2 })))
  await warm(term, watch)
  const from = await watch.now()
  await term.shortcut('Cmd+Shift+D')
  for (const channel of ['1', '2', '1', '2']) await term.shortcut(`Cmd+Alt+${channel}`)
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  await framesFor(watch, 2)
  const frames = watch.frames.filter(({ time }) => time >= from)
  quarters.forEach((_, index) => {
    const quarter = frames.map(({ time, colors }) => ({ time, colors: colors.slice(index, index + 1) }))
    expect(mostPerSecond(flashTimes(quarter))).toBeLessThanOrEqual(3)
  })
})

// The glass

/** Mean light of a region, relative luminance. */
function lightIn(image: Image, { x, y, width, height }: Region): number {
  let sum = 0
  for (let row = 0; row < Math.floor(height); row += 1) {
    for (let col = 0; col < Math.floor(width); col += 1) sum += luminance(pixelAt(image, x + col, y + row))
  }
  return sum / Math.floor(width) / Math.floor(height)
}

test('GLASS-01 dirt shows in the reflected light and takes less than 5 % of the contrast of the text', async ({ launch }) => {
  const looks = await Promise.all([0, 1].map(async (glass) => {
    const term = await launch({ settings: { ...STILL, glass } })
    await term.page.emulateMedia({ reducedMotion: 'reduce' })
    const { cols, rows } = (await term.stats()).metrics
    // Every other line stays empty, so each piece of text has bare glass right below it.
    await play(term, 'read -sk1; repeat $((LINES / 2 - 1)) print -r -- ${(pl:$((COLUMNS - 1))::M:)}$\'\\n\'')
    const corner = lightIn(await term.settledShot(), await cells(term, cols - 30, 1, 25, 5))
    await term.press('x')
    await term.waitForText('done')
    const shot = await term.settledShot()
    const contrasts: number[] = []
    for (let row = 0; row + 3 < rows; row += 2) {
      for (let col = 0; col + 10 < cols; col += 10) {
        const [text, bare] = [await cells(term, col, row, 10, 1), await cells(term, col, row + 1.2, 10, 0.6)]
        contrasts.push((luminance(brightestColor(shot, text, 0.1)) + 0.05) / (luminance(meanColor(shot, bare)) + 0.05))
      }
    }
    return { corner, contrasts }
  }))
  const [clean, dirty] = looks
  if (clean === undefined || dirty === undefined) throw new Error('No looks')
  const left = dirty.contrasts.map((contrast, index) => contrast / (clean.contrasts[index] ?? 0))
  expect(dirty.corner).toBeGreaterThan(1.02 * clean.corner)
  expect(Math.min(...left)).toBeGreaterThan(0.95)
})

/** Moves the hidden window: -1 to the left edge of its display, 1 to the right one. */
async function moveWindow(term: Terminal, place: number): Promise<void> {
  await term.app.evaluate(({ BrowserWindow, screen }, along) => {
    const window = BrowserWindow.getAllWindows()[0]
    if (window === undefined) throw new Error('No window')
    const { bounds } = screen.getDisplayMatching(window.getBounds())
    const { width, y } = window.getBounds()
    window.setPosition(Math.round(bounds.x + ((bounds.width - width) / 2) * (1 + along)), y)
  }, place)
}

/** Light of each column of the part of the glass where the window of the room is reflected. */
async function reflection(term: Terminal): Promise<number[]> {
  const { screen } = (await term.stats()).layout
  const shot = await term.settledShot()
  const [left, right] = [Math.round(screen.x + 0.5 * screen.width), Math.round(screen.x + 0.94 * screen.width)]
  return Array.from({ length: right - left }, (_, col) => lightIn(shot, { x: left + col, y: Math.round(screen.y + 0.08 * screen.height), width: 1, height: Math.round(0.15 * screen.height) }))
}

test('GLASS-02 the reflection moves against the window, by at most 6 % of the glass', async ({ launch }) => {
  // In subtle nothing flickers.
  const term = await launch({ settings: { ...STILL, glass: 1, effects: 'subtle' } })
  await term.resizeWindow(900, 700)
  await play(term, '')
  await expect.poll(async () => {
    const { power, flicker } = (await term.stats()).signal
    return power * flicker
  }, 'the tube is warm').toBe(1)
  await moveWindow(term, 0)
  const middle = await reflection(term)
  let last = middle
  /** What the move has changed since the window was in the middle. */
  const changeAt = async (place: number): Promise<number[]> => {
    await moveWindow(term, place)
    await expect.poll(async () => {
      const before = last
      last = await reflection(term)
      return Math.max(...last.map((light, col) => Math.abs(light - (before[col] ?? 0))))
    }).toBeGreaterThan(0.0001)
    return last.map((light, col) => light - (middle[col] ?? 0))
  }
  const atLeft = await changeAt(-1)
  const atRight = await changeAt(1)
  // R(x) is what the glass reflects. The two changes are R(x - way) - R(x) and R(x + way) - R(x): moved by the way that
  // the reflection has gone, they cancel each other out.
  const { width } = (await term.stats()).layout.screen
  const restAfter = (way: number): number => mean(atRight.slice(0, atRight.length - way).map((change, col) => (change + (atLeft[col + way] ?? 0)) ** 2))
  const ways = Array.from({ length: Math.floor(0.12 * width) }, (_, way) => ({ way, rest: restAfter(way) }))
  const best = ways.reduce((least, next) => (next.rest < least.rest ? next : least))
  expect(best.rest).toBeLessThan(0.7 * restAfter(0))
  expect((2 * best.way) / width).toBeGreaterThan(0.02)
  expect((2 * best.way) / width).toBeLessThanOrEqual(0.06)

  await term.page.emulateMedia({ reducedMotion: 'reduce' })
  const still = await term.settledShot()
  await moveWindow(term, -1)
  await expect.poll(() => term.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getPosition()[0])).toBeLessThan(100)
  expect(difference(still, await term.settledShot(), await term.glass(), 1).changed).toBe(0)
})

// The load

/** Where a lit cell is drawn: its middle and its edges, found in the picture itself. */
interface Block {
  readonly x: number
  readonly y: number
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/** The lit cell next to where the test expects one; the picture may be up to a cell away from there. */
async function findBlock(term: Terminal, shot: Image, { col, row }: Cell): Promise<Block> {
  const { cellWidth, cellHeight } = (await term.stats()).metrics
  const { x, y } = await term.cellPoint({ col, row })
  const around = { x: Math.floor(x - 2 * cellWidth), y: Math.floor(y - 1.5 * cellHeight), width: Math.ceil(4 * cellWidth), height: Math.ceil(3 * cellHeight) }
  const pixels = Array.from({ length: around.width * around.height }, (_, index) => {
    const at = { x: around.x + (index % around.width), y: around.y + Math.floor(index / around.width) }
    return { ...at, light: luminance(pixelAt(shot, at.x, at.y)) }
  })
  const brightest = Math.max(...pixels.map(({ light }) => light))
  const lit = pixels.filter(({ light }) => light > brightest / 2)
  const size = lit.length / (cellWidth * cellHeight)
  expect(size, 'share of a cell that is lit').toBeGreaterThan(0.3)
  expect(size, 'share of a cell that is lit').toBeLessThan(1.4)
  // The scanlines cut the cell anywhere, so its middle is that of its light, halo included.
  const halo = pixels.filter(({ light }) => light > brightest / 8)
  const total = halo.reduce((sum, { light }) => sum + light, 0)
  const [xs, ys] = [lit.map((pixel) => pixel.x), lit.map((pixel) => pixel.y)]
  return {
    x: halo.reduce((sum, pixel) => sum + (pixel.x + 0.5) * pixel.light, 0) / total,
    y: halo.reduce((sum, pixel) => sum + (pixel.y + 0.5) * pixel.light, 0) / total,
    left: Math.min(...xs), right: Math.max(...xs) + 1, top: Math.min(...ys), bottom: Math.max(...ys) + 1,
  }
}

const block = (col: number, row: number): string => `printf '\\e[${row + 1};${col + 1}H\\e[7m \\e[0m'`

test('LOAD-01 LOAD-02 a busy machine makes the picture 0.8 % narrower, 0.4 % lower and 3 % dimmer', async ({ launch }) => {
  const looks = await Promise.all(['0', '1'].map(async (load) => {
    const term = await launch({ settings: STILL, env: { RETRO_TERM_LOAD: load } })
    const { cols, rows } = (await term.stats()).metrics
    const [middle, centre] = [Math.floor(cols / 2), Math.floor(rows / 2)]
    const at = [[0, centre], [cols - 1, centre], [middle, 0], [middle, rows - 1]] as const
    await play(term, at.map(([col, row]) => block(col, row)).join('; '))
    await expect.poll(() => loadFelt(term)).toBe(Number(load))
    const shot = await term.settledShot()
    const [left, right, top, bottom] = await Promise.all(at.map(([col, row]) => findBlock(term, shot, { col, row })))
    if (left === undefined || right === undefined || top === undefined || bottom === undefined) throw new Error('No blocks')
    const watch = await watchLight(term.page, [await cells(term, middle - 10, centre + 2, 20, 4)])
    return { width: right.x - left.x, height: bottom.y - top.y, light: mean((await framesFor(watch, 1.5)).map(lightOf)) }
  }))
  const [calm, busy] = looks
  if (calm === undefined || busy === undefined) throw new Error('No looks')
  expect(calm.width / busy.width).toBeGreaterThan(1.0072)
  expect(calm.width / busy.width).toBeLessThan(1.0088)
  expect(calm.height / busy.height).toBeGreaterThan(1.0025)
  expect(calm.height / busy.height).toBeLessThan(1.0055)
  // Measured 0.965 to 0.968: the raster is so dark that the steps of a colour channel count.
  expect(busy.light / calm.light).toBeGreaterThan(0.96)
  expect(busy.light / calm.light).toBeLessThan(0.98)
})

for (const effects of ['full', 'subtle'] as const) {
  test(`LOAD-02 INPUT-10 the mouse hits the cell that is drawn under it while the picture sags, ${effects}`, async ({ launch }) => {
    const term = await launch({ settings: { ...STILL, effects }, env: { RETRO_TERM_LOAD: '1' } })
    const { cols, rows } = (await term.stats()).metrics
    const corners = [[0, 0], [cols - 1, 0], [0, rows - 1], [cols - 1, rows - 1]] as const
    const tell = 'IFS= read -rs -d M event; print -rn -- "$((step += 1)):${event##*<}. "'
    await play(term, [
      "printf '\\e[?1000h\\e[?1006h'; stty -echo; step=0",
      ...corners.map(([col, row], index) => `${block(col, row)}; printf '\\e[${8 + index};9H'; repeat 4; do ${tell}; done; printf '\\e[${row + 1};${col + 1}H '`),
    ].join('\n'))
    await expect.poll(() => loadFelt(term)).toBe(1)
    let step = 0
    for (const [col, row] of corners) {
      const { left, right, top, bottom, x, y } = await findBlock(term, await term.settledShot(), { col, row })
      // Close to all four edges of the cell as it is drawn: without the sag the outer cells are half a cell away.
      // Its fringe of colour lies up to 1 px beside the cell, and the page only hears of whole px.
      for (const point of [{ x: left + 2, y }, { x: right - 1.5, y }, { x, y: top + 3 }, { x, y: bottom - 3 }]) {
        await term.page.mouse.click(point.x, point.y)
        step += 1
        await term.waitForText(`${step}:0;${col + 1};${row + 1}.`)
      }
    }
  })
}

test('LOAD-02 the picture follows the load with a lag of about 2 s', async ({ launch }) => {
  const term = await launch({ settings: STILL })
  expect(await loadFelt(term)).toBe(0)
  const watched = term.page.evaluate(() => new Promise<{ time: number; load: number }[]>((resolve) => {
    const seen: { time: number; load: number }[] = []
    const look = (now: number): void => {
      const load = window.retroTermTest?.stats().signal.load ?? Number.NaN
      if (load > 0) seen.push({ time: now / 1000, load })
      if (load >= 0.95) resolve(seen)
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }))
  await setLoad(term, 1)
  const steps = await watched
  const start = steps[0]?.time ?? 0
  const almostThere = steps.find(({ load }) => load >= 0.9)?.time ?? 0
  expect(almostThere - start).toBeGreaterThan(1.6)
  expect(almostThere - start).toBeLessThan(2.4)
  steps.slice(1).forEach(({ load }, index) => { expect(load).toBeGreaterThanOrEqual(steps[index]?.load ?? 1) })
})

test('LOAD-02 LOAD-04 the load has half the effect in subtle, and none in off, with reduced motion or when it is turned off', async ({ launch }) => {
  const term = await launch({ settings: STILL, env: { RETRO_TERM_LOAD: '1' } })
  const sag = async (): Promise<number> => (await term.stats()).sag
  await expect.poll(sag).toBe(0.008)
  await term.setEffects('off')
  await expect.poll(sag).toBe(0)
  await expect.poll(() => loadFelt(term)).toBe(0)
  await term.setEffects('subtle')
  await expect.poll(sag).toBe(0.004)
  await term.page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(sag).toBe(0)
  await term.page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect.poll(sag).toBeGreaterThan(0.002)

  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  // The second page, its second row.
  for (const key of ['2', 'ArrowDown']) await term.press(key)
  await expect(term.settingsPanel.getByRole('switch', { name: 'React to load' })).toBeFocused()
  await term.press('Space')
  await expect.poll(async () => (await term.settings()).loadReaction).toBe(false)
  await expect.poll(sag).toBe(0)
})

test('LOAD-04 with the reaction turned off a busy machine changes nothing in the picture', async ({ launch }) => {
  const shots = await Promise.all([{}, { RETRO_TERM_LOAD: '1' }].map(async (env) => {
    const term = await launch({ settings: { ...STILL, loadReaction: false, effects: 'subtle' }, env })
    await play(term, 'repeat 20 print -r -- ${(pl:$((COLUMNS - 1))::M:)}')
    await term.waitForText('done')
    // The first steps would show after this time.
    await expect.poll(() => term.page.evaluate(() => performance.now())).toBeGreaterThan(3_500)
    return { shot: await term.settledShot(), glass: await term.glass() }
  }))
  const [calm, busy] = shots
  if (calm === undefined || busy === undefined) throw new Error('No shots')
  expect(difference(calm.shot, busy.shot, calm.glass, 2).changed).toBeLessThan(0.0001)
})

/** The sound that would leave the loudspeaker goes to a meter instead, and nowhere else. */
async function muteAndMeasure(page: Page): Promise<{ hum: () => Promise<{ loudness: number; roughness: number }> }> {
  await page.evaluate(() => {
    const connect = Object.getOwnPropertyDescriptor(AudioNode.prototype, 'connect')?.value as (this: AudioNode, target: AudioNode) => AudioNode
    Object.defineProperty(AudioNode.prototype, 'connect', {
      value: function connectToMeter(this: AudioNode, target: AudioNode, ...rest: []): AudioNode {
        if (!(target instanceof AudioDestinationNode)) return connect.call(this, target, ...rest)
        const meter = new AnalyserNode(this.context, { fftSize: 32_768, smoothingTimeConstant: 0 })
        Object.assign(window, { e2eMeter: meter })
        return connect.call(this, meter)
      },
    })
  })
  return {
    /** Power in dB up to 2 kHz, and the share of it above 250 Hz. */
    hum: () => page.evaluate(() => {
      const meter = (window as unknown as { e2eMeter?: AnalyserNode }).e2eMeter
      if (meter === undefined) return { loudness: Number.NEGATIVE_INFINITY, roughness: 0 }
      const bins = new Float32Array(meter.frequencyBinCount)
      meter.getFloatFrequencyData(bins)
      const width = meter.context.sampleRate / meter.fftSize
      const power = (from: number, to: number): number =>
        bins.slice(Math.round(from / width), Math.round(to / width)).reduce((sum, decibels) => sum + 10 ** (decibels / 10), 0)
      return { loudness: 10 * Math.log10(power(20, 2000)), roughness: power(250, 2000) / power(20, 2000) }
    }),
  }
}

test('LOAD-03 the hum gets up to 6 dB louder and rougher with the load', async ({ term }) => {
  const { hum } = await muteAndMeasure(term.page)
  await term.sound.click()
  await expect.poll(async () => (await term.stats()).audioContexts).toBe(1)
  /** Once two measurements in a row agree. */
  const steady = async (): Promise<Awaited<ReturnType<typeof hum>>> => {
    let last = { loudness: Number.NaN, roughness: 0 }
    await expect.poll(async () => {
      const before = last
      last = await hum()
      return Math.abs(last.loudness - before.loudness)
    }, { intervals: [700] }).toBeLessThan(0.05)
    return last
  }
  const calm = await steady()
  await setLoad(term, 1)
  await expect.poll(async () => (await hum()).loudness).toBeGreaterThan(calm.loudness + 3)
  const busy = await steady()
  expect(busy.loudness - calm.loudness).toBeGreaterThan(4)
  expect(busy.loudness - calm.loudness).toBeLessThan(6.5)
  expect(busy.roughness).toBeGreaterThan(1.5 * calm.roughness)
})

// The radar tube

const toLinear = ({ r, g, b }: Rgb): LinearRgb => [srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255)]

test('COLOR-06 on P7 a new character flashes blue-white and leaves a yellow-green trail', async ({ launch }) => {
  const term = await launch({ settings: { ...STILL, phosphor: 'p7', effects: 'full' } })
  await play(term, "read -sk1; repeat 2 print -r -- ${(pl:12::\\u2588:)}; read -sk1; printf '\\e[2J'")
  const watch = await watchLight(term.page, [await cells(term, 2, 0, 8, 2)])
  await warm(term, watch)
  const bare = toLinear(lastOf(watch.frames).colors[0] ?? { r: 0, g: 0, b: 0 })
  /** Light of the text alone. */
  const glow = (frame: LightFrame): LinearRgb => {
    const [r, g, b] = toLinear(frame.colors[0] ?? { r: 0, g: 0, b: 0 })
    return [Math.max(0, r - bare[0]), Math.max(0, g - bare[1]), Math.max(0, b - bare[2])]
  }
  const lightOfText = (frame: LightFrame): number => { const [r, g, b] = glow(frame); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const blueShare = (frame: LightFrame): number => { const [, g, b] = glow(frame); return b / g }

  const written = await watch.now()
  await term.press('x')
  await expect.poll(() => lightOfText(lastOf(watch.frames))).toBeGreaterThan(0.2)
  const steady = lastOf(await framesFor(watch, 1))
  const flash = watch.frames.filter(({ time }) => time > written).reduce((most, frame) => (lightOfText(frame) > lightOfText(most) ? frame : most))

  const erased = await watch.now()
  await term.press('x')
  const gone = (): LightFrame | undefined => watch.frames.find((frame) => frame.time > erased && lightOfText(frame) < 0.8 * lightOfText(steady))
  await expect.poll(gone).toBeDefined()
  const start = gone()?.time ?? 0
  await expect.poll(() => lastOf(watch.frames).time).toBeGreaterThan(start + 1.6)
  const after = (seconds: number): LightFrame => watch.frames.find(({ time }) => time >= start + seconds) ?? lastOf(watch.frames)
  const trail = toOklch(glow(after(0.15)))
  expect(lightOfText(flash)).toBeGreaterThan(1.05 * lightOfText(steady))
  expect(blueShare(flash)).toBeGreaterThan(1.1 * blueShare(steady))
  expect(trail.hue).toBeGreaterThan(100)
  expect(trail.hue).toBeLessThan(150)
  expect(trail.chroma).toBeGreaterThan(0.05)
  expect(lightOfText(after(0.15))).toBeGreaterThan(0.05 * lightOfText(steady))
  expect(lightOfText(after(1.5))).toBeLessThan(0.05 * lightOfText(steady))
})

test('COLOR-06 COLOR-02 the fifth button is P7, on which every colour is the light of one phosphor', async ({ launch }) => {
  const term = await launch({ settings: { ...STILL, effects: 'off' } })
  const colours = ['31', '34', '95', '38;5;208', '38;2;255;0;0', '38;2;40;90;255', '0']
  await play(term, colours.map((colour) => `print -r -- $'\\e[${colour}m'\${(pl:20::\\u2588:)}$'\\e[m'`).join('\n'))
  await term.waitForText('done')
  await term.pickPhosphor('p7')
  await expect.poll(async () => (await term.settings()).phosphor).toBe('p7')
  await expect(term.osd).toHaveText('', { timeout: 5_000 })
  const shot = await term.settledShot()
  const hues = await Promise.all(colours.map(async (_, row) => toOklch(toLinear(meanColor(shot, await cells(term, 2, row, 15, 1)))).hue))
  const plain = hues.at(-1) ?? 0
  for (const hue of hues) expect(Math.abs(hue - plain)).toBeLessThan(20)
})
