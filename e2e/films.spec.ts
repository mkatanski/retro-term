import { expect, test } from './support/fixtures'
import { flashTimes, mostPerSecond, watchLight } from './support/light'
import { BLACK, BLUE, GREEN, RED, WHITE, iterm, kitty, kittyCommand, plain, toHugePng, toRaw } from './support/picture-files'
import { hue, luminance, meanColor, saturation, type Rgb } from './support/pixels'
import { pictures, placesOf, sizeOf } from './support/places'
import { STILL, cells, framesFor, play, warm } from './support/stage'
import type { Terminal } from './support/terminal'

/** Colours as they were sent, on a flat raster that draws a picture at once. */
const FLAT = { ...STILL, phosphor: 'color', effects: 'off' } as const

const near = (a: number, b: number): boolean => Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) < 25
const isColor = (seen: Rgb, name: Rgb): boolean => (name === BLACK ? luminance(seen) < 0.05 : saturation(seen) > 0.5 && near(hue(seen), hue(name)))

/** Pixels of one colour for a command that has a picture. */
const pixels = (size: readonly [number, number], color: Rgb, control: string): string =>
  kitty(toRaw(plain(...size, color), 3), `${control},q=2,f=24,s=${size[0]},v=${size[1]}`)

/** Two pictures that take turns, of so many cells. */
function blinker(cols: number, rows: number, colors: readonly [Rgb, Rgb], gap: number): string {
  const size = [40, 40] as const
  return `${pixels(size, colors[0], `a=T,i=1,c=${cols},r=${rows}`)}${pixels(size, colors[1], `a=f,i=1,z=${gap}`)}${kittyCommand(`q=2,a=a,i=1,r=1,z=${gap},s=3`)}`
}

/** Drawn frames in a second. By the clock of the page: on a busy Mac a second of the test may be three there. */
async function framesInASecond(term: Terminal): Promise<number> {
  const look = (): Promise<{ frames: number; at: number }> =>
    term.page.evaluate(() => ({ frames: window.retroTermTest?.stats().frames ?? Number.NaN, at: performance.now() / 1_000 }))
  const before = await look()
  await term.page.waitForTimeout(1_000)
  const after = await look()
  return (after.frames - before.frames) / (after.at - before.at)
}

test('IMG-07 a program sends what changes, shows any frame, puts parts of one into another, and lets it run to its end', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  const [width, height] = await sizeOf(term, 12, 4)
  const half = [width / 2, height] as const
  const commands = [
    // Red, then red and green, then red and green with blue on top, on a picture that never was there before.
    pixels([width, height], RED, 'a=T,i=1') + pixels(half, GREEN, `a=f,i=1,c=1,x=${width / 2},z=50`) + pixels([width, height], BLACK, 'a=f,i=1,z=50'),
    kittyCommand('q=2,a=a,i=1,c=2'),
    kittyCommand(`q=2,a=c,i=1,r=2,c=1,X=${width / 2},x=0,w=${width / 2},h=${height}`),
    kittyCommand('q=2,a=a,i=1,c=1'),
    pixels(half, BLUE, 'a=f,i=1,r=1,x=0'),
    kittyCommand('q=2,a=a,i=1,s=3,v=2'),
    kittyCommand('q=2,a=d,d=f,i=1,r=1') + kittyCommand('q=2,a=a,i=1,s=1,c=1'),
    kittyCommand('q=2,a=d,d=I,i=1'),
  ]
  for (const [index, command] of commands.entries()) await term.writeHome(`step${index}`, command)
  await play(term, `for step in {0..${commands.length - 1}}; do cat step$step; read -sk1; done`)
  const expectHalves = async (step: number, left: Rgb, right: Rgb): Promise<void> => {
    await expect.poll(async () => {
      const shot = await term.settledShot()
      return [isColor(meanColor(shot, await cells(term, 1, 0.5, 4, 3)), left), isColor(meanColor(shot, await cells(term, 7, 0.5, 4, 3)), right)]
    }, `step ${step}`).toEqual([true, true])
  }
  await expect.poll(() => placesOf(term)).toEqual([{ col: 0, row: 0, cols: 12, rows: 4 }])
  for (const [step, [left, right]] of ([[RED, RED], [RED, GREEN], [RED, GREEN], [GREEN, RED], [BLUE, RED], [BLACK, BLACK], [RED, GREEN]] as const).entries()) {
    await expectHalves(step, left, right)
    await term.press('x')
  }
  await expect.poll(() => pictures(term)).toBe(0)
})

test('IMG-07 a small film plays at its own pace, whatever it shows', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  await term.writeHome('film', blinker(10, 3, [BLACK, WHITE], 80))
  await play(term, 'read -sk1; cat film')
  const watch = await watchLight(term.page, [await cells(term, 2, 0.5, 6, 2)])
  await warm(term, watch)
  await term.press('x')
  await expect.poll(() => pictures(term)).toBe(1)
  await framesFor(watch, 0.5)
  const seconds = 3
  const times = flashTimes(await framesFor(watch, seconds))
  expect(times.length / seconds).toBeGreaterThan(5.2)
  expect(times.length / seconds).toBeLessThan(6.8)
})

for (const effects of ['off', 'full'] as const) {
  test(`IMG-07 NFR-08 a large film of black and white never flashes more than three times a second, with effects ${effects}`, async ({ launch }) => {
    // The film alone runs for six seconds, and all of it takes 15 to 25 on a Mac with a load of 38.
    test.slow()
    const term = await launch({ settings: { ...FLAT, effects, slowScan: false } })
    const { cols, rows } = (await term.stats()).metrics
    await term.writeHome('film', blinker(cols, rows - 1, [BLACK, WHITE], 40))
    await term.writeHome('last', kittyCommand('q=2,a=a,i=1,s=1,c=2'))
    await play(term, 'read -sk1; cat film; read -sk1; cat last')
    const watch = await watchLight(term.page, [await cells(term, cols / 2, rows / 2, 6, 3)])
    await warm(term, watch)
    await term.press('x')
    await expect.poll(() => pictures(term)).toBe(1)
    await framesFor(watch, 5)
    const times = flashTimes(watch.frames)
    expect(mostPerSecond(times)).toBeLessThanOrEqual(3)
    expect(times.length).toBeGreaterThan(5)
    // What was held back still comes: the last picture is white. Until the film has been told so it goes on, and is white now and then, too.
    await term.press('x')
    await term.waitForText('done')
    const light = async (): Promise<number> => luminance((await framesFor(watch, 0.1)).at(-1)?.colors[0] ?? BLACK)
    await expect.poll(light).toBeGreaterThan(0.3)
    const settled = (await framesFor(watch, 1)).map(({ colors: [color = BLACK] }) => luminance(color))
    expect(Math.min(...settled)).toBeGreaterThan(0.3)
  })
}

test('IMG-07 with reduced motion a film stays on its first picture', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  await term.page.emulateMedia({ reducedMotion: 'reduce' })
  await term.writeHome('film', blinker(10, 3, [RED, BLUE], 50))
  await play(term, 'cat film')
  await expect.poll(() => pictures(term)).toBe(1)
  await expect.poll(() => framesInASecond(term)).toBeLessThanOrEqual(2)
  expect(isColor(meanColor(await term.settledShot(), await cells(term, 2, 0.5, 6, 2)), RED)).toBe(true)
  await term.page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect.poll(() => framesInASecond(term)).toBeGreaterThan(10)
})

test('IMG-07 NFR-03 a film costs frames only while somebody can see it', async ({ launch }) => {
  test.slow()
  const term = await launch({ settings: FLAT })
  await term.writeHome('film', blinker(10, 3, [RED, BLUE], 50))
  await play(term, 'cat film; read -sk1; repeat 100 print')
  await expect.poll(() => framesInASecond(term)).toBeGreaterThan(15)
  // No more than it has pictures, and the lamps now and then.
  expect(await framesInASecond(term)).toBeLessThan(35)
  await test.step('behind the settings', async () => {
    await term.shortcut('Cmd+,')
    await term.expectScreen('settings')
    await expect.poll(() => framesInASecond(term)).toBeLessThanOrEqual(3)
    await term.press('Escape')
    await expect.poll(() => framesInASecond(term)).toBeGreaterThan(15)
  })
  await test.step('on another channel', async () => {
    await term.shortcut('Cmd+T')
    await term.expectChannel(2)
    await term.waitForPrompt()
    await expect.poll(() => framesInASecond(term)).toBeLessThanOrEqual(3)
    await term.shortcut('Cmd+Alt+1')
    await term.expectChannel(1)
    await expect.poll(() => framesInASecond(term)).toBeGreaterThan(15)
  })
  await test.step('in the scrollback', async () => {
    await term.press('x')
    await expect.poll(() => pictures(term)).toBe(0)
    await expect.poll(() => framesInASecond(term)).toBeLessThanOrEqual(3)
  })
})

test('IMG-08 all frames count into the 256 MB, a film goes as a whole, and one that is too long is refused', async ({ launch }) => {
  test.slow()
  const term = await launch({ settings: FLAT })
  // 36 MB each once it is decoded: there is room for seven.
  const huge = toHugePng(3000)
  await term.writeHome('old', iterm(huge, ';width=10;height=3;preserveAspectRatio=0'))
  await term.writeHome('first', kitty(huge, 'a=T,i=1,q=2,f=100,c=10,r=3'))
  await term.writeHome('frame', kitty(huge, 'a=f,i=1,f=100'))
  await term.writeHome('other', iterm(toHugePng(4096), ';width=6;height=3;preserveAspectRatio=0'))
  const ask = "cat frame; IFS= read -rs -d '\\' answer; print -r -- \"$name ${(V)answer}\"; read -sk1"
  await play(term, `cat old; print; cat first; print; for name in 2 3 4 5 6 7 8; do ${ask}; done; cat other`)
  const [old, film] = [{ col: 0, row: 0, cols: 10, rows: 3 }, { col: 0, row: 3, cols: 10, rows: 3 }]
  for (const [name, answer, places] of [
    [2, 'OK', [old, film]], [3, 'OK', [old, film]], [4, 'OK', [old, film]], [5, 'OK', [old, film]], [6, 'OK', [old, film]], [7, 'OK', [film]], [8, 'ENOSPC', [film]],
  ] as const) {
    await term.waitForText(new RegExp(`^${name} \\^\\[_G[^;]*;${answer}`, 'm'), 15_000)
    await expect.poll(() => placesOf(term)).toEqual(places)
    await term.press('x')
  }
  // The oldest goes first, with all that belongs to it.
  await term.waitForText('done')
  await expect.poll(async () => (await placesOf(term)).map(({ cols }) => cols)).toEqual([6])
})
