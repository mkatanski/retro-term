import { expect, test } from './support/fixtures'
import { brightestColor, difference, hue, luminance, meanColor, saturation, type Region } from './support/pixels'
import { cells, play, STILL } from './support/stage'
import type { Terminal } from './support/terminal'

/** Fills the top rows with solid text and leaves the lower half as bare raster. */
async function showText(term: Terminal): Promise<{ text: Region; raster: Region }> {
  await term.start("clear; printf '\\e[?25l'; repeat 6 print -r -- ${(l:60::M:)}; cat")
  await term.waitForText(/^M{60}$/m)
  const { layout, metrics } = await term.stats()
  const { screen } = layout
  return {
    text: {
      x: screen.x + metrics.originX,
      y: screen.y + metrics.originY,
      width: 50 * metrics.cellWidth,
      height: 6 * metrics.cellHeight,
    },
    raster: { x: screen.x + screen.width * 0.3, y: screen.y + screen.height * 0.6, width: screen.width * 0.4, height: screen.height * 0.2 },
  }
}

test('CHASSIS-02 the chassis is warm at the top left and cold at the top right', async ({ term }) => {
  const shot = await term.settledShot()
  const { body, scale } = (await term.stats()).layout
  const warm = meanColor(shot, { x: body.x + 225 * scale, y: body.y + 28 * scale, width: 80 * scale, height: 30 * scale })
  expect(warm.r).toBeGreaterThan(warm.g)
  expect(warm.g).toBeGreaterThan(warm.b)
  const cold = meanColor(shot, { x: body.x + body.width - 34 * scale, y: body.y + 130 * scale, width: 14 * scale, height: 120 * scale })
  expect(cold.g).toBeGreaterThan(cold.r)
  expect(cold.b).toBeGreaterThan(cold.r)
})

test('CRT-03 COLOR-04 the screen glows amber and its text is far brighter than the raster', async ({ term }) => {
  const { text, raster } = await showText(term)
  const shot = await term.settledShot()
  const background = meanColor(shot, raster)
  expect(background.r).toBeGreaterThan(background.g)
  expect(background.g).toBeGreaterThan(background.b)
  expect(luminance(background)).toBeGreaterThan(0.01)
  expect(luminance(brightestColor(shot, text))).toBeGreaterThan(luminance(background) * 4)
})

test('COLOR-01 each preset changes the hue of the whole screen', async ({ term }) => {
  const { text, raster } = await showText(term)
  const colors = async (): Promise<ReturnType<typeof meanColor>[]> => {
    const shot = await term.settledShot(text)
    return [meanColor(shot, raster), brightestColor(shot, text)]
  }
  const expected = { amber: [15, 48], green: [90, 165], ice: [180, 235] } as const
  for (const id of ['amber', 'green', 'ice'] as const) {
    await term.pickPhosphor(id)
    const [from, to] = expected[id]
    for (const color of await colors()) {
      expect(hue(color), `${id} hue`).toBeGreaterThan(from)
      expect(hue(color), `${id} hue`).toBeLessThan(to)
    }
  }
  await term.pickPhosphor('color')
  for (const color of await colors()) expect(saturation(color), 'the colour tube is neutral').toBeLessThan(0.3)
})

test('CRT-09 the brightness knob raises and lowers the light of the screen', async ({ term }) => {
  const { text } = await showText(term)
  const at = async (value: number): Promise<number> => {
    await term.setKnob('Brightness', value)
    await expect(term.osd).toHaveText('', { timeout: 5_000 })
    return luminance(meanColor(await term.settledShot(text), text))
  }
  const dark = await at(0)
  const middle = await at(50)
  const bright = await at(100)
  expect(middle).toBeGreaterThan(dark * 1.1)
  expect(bright).toBeGreaterThan(middle * 1.1)
})

test('CRT-04 the glow knob adds light around the text', async ({ term }) => {
  const { text } = await showText(term)
  const below = { ...text, y: text.y + text.height + 2, height: 12 }
  await term.setKnob('Interference', 0)
  const at = async (value: number) => {
    await term.setKnob('Glow', value)
    await expect(term.osd).toHaveText('', { timeout: 5_000 })
    return term.settledShot(text)
  }
  const sharp = await at(0)
  const soft = await at(100)
  expect(difference(sharp, soft, below).changed).toBeGreaterThan(0.2)
  expect(luminance(meanColor(soft, below))).toBeGreaterThan(luminance(meanColor(sharp, below)) * 1.05)
})

test('TEXT-04 an icon that no font has leaves its cell empty instead of drawing a box', async ({ launch }) => {
  const term = await launch({ settings: { interference: 0 } })
  await term.start("clear; printf '\\e[?25l\\n\\U10FFFD\\U10FFFD\\U10FFFD\\n\\nMMM\\n'; cat")
  await term.waitForText(/^MMM$/m)
  const shot = await term.settledShot()
  const { metrics } = await term.stats()
  const brightest = async (row: number): Promise<number> => {
    const { x, y } = await term.cellPoint({ col: 1, row })
    const [width, height] = [2.5 * metrics.cellWidth, 0.9 * metrics.cellHeight]
    return luminance(brightestColor(shot, { x: x - width / 2, y: y - height / 2, width, height }))
  }
  const empty = await brightest(6)
  expect(await brightest(3)).toBeGreaterThan(5 * empty)
  expect(await brightest(1)).toBeLessThan(1.5 * empty)
})

test('TEXT-07 signs are joined on the glass only: the text and a copy stay as typed, and a selection shows the letters', async ({ launch }) => {
  const term = await launch({ settings: { ...STILL, effects: 'off', fontSize: 50, ligatures: true } })
  await play(term, "print -r -- 'M => M  ====  M'")
  await term.waitForText(/^M => M {2}==== {2}M$/m)
  /** Light where a cell meets the next one, against the light in its middle. */
  const joint = async (col: number): Promise<number> => {
    const [border, middle] = [await cells(term, col + 0.95, 0, 0.1, 1), await cells(term, col + 0.45, 0, 0.1, 1)]
    const shot = await term.settledShot(await cells(term, col, 0, 2, 1))
    return luminance(brightestColor(shot, border)) / luminance(brightestColor(shot, middle))
  }
  // The lines of the arrow go through the border of its two cells; those of a rule of ==== stop before it.
  expect(await joint(2)).toBeGreaterThan(0.9)
  expect(await joint(8)).toBeLessThan(0.6)

  await term.command('select-all')
  await expect.poll(async () => Math.abs((await joint(2)) - (await joint(8)))).toBeLessThan(0.1)
  await term.copy()
  await expect.poll(() => term.clipboard()).toContain('M => M  ====  M')
})
