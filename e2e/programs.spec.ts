import type { ApiCall, Scene, SceneArea, SceneElement } from '../src/shared/api'
import { REST_SECONDS } from '../src/renderer/api/idle-place'
import { drawTimes, pageClockPasses } from './support/away'
import { openChannel, showChannel, skipTime } from './support/channels'
import { expect, test } from './support/fixtures'
import { SMALLEST, cellCentre } from './support/geometry'
import { iterm, plain, toPng, WHITE } from './support/picture-files'
import { flashTimes, mostPerSecond, watchLight } from './support/light'
import { luminance, meanColor, type Region } from './support/pixels'
import { Program } from './support/programs'
import { STILL, cells, floor, framesFor, peak, play, warm } from './support/stage'

test('API-04 what a program holds is seen at once, stored nowhere and given back when it goes', async ({ term }) => {
  const before = await term.settings()
  const program = new Program(term)
  await program.hold({ phosphor: 'green', brightness: 0.2, load: 0.9 })
  await term.expectPhosphor('green')
  await expect(term.knob('Brightness')).toHaveAttribute('aria-valuenow', '20')
  await expect.poll(async () => (await term.stats()).signal.load).toBeGreaterThan(0.5)
  expect((await term.stats()).held).toEqual(['phosphor', 'brightness', 'load'])
  // Nobody has turned a knob.
  await expect(term.osd).toHaveText('')
  expect(await term.settings()).toEqual(before)

  await program.leave()
  await term.expectPhosphor(before.phosphor)
  await expect(term.knob('Brightness')).toHaveAttribute('aria-valuenow', String(Math.round(before.brightness * 100)))
  expect((await term.stats()).held).toEqual([])
  expect(await term.settings()).toEqual(before)
})

test('API-04 the program that came last counts, and when it goes the one before', async ({ term }) => {
  const [first, second] = [new Program(term, 1), new Program(term, 2)]
  await first.hold({ phosphor: 'green' })
  await second.hold({ phosphor: 'ice' })
  await term.expectPhosphor('ice')
  await second.leave()
  await term.expectPhosphor('green')
  await first.do({ method: 'release' })
  await term.expectPhosphor('amber')
})

test('API-05 the hand of the user takes back the knob that it turns, and only that', async ({ term }) => {
  const program = new Program(term)
  await program.hold({ brightness: 0.2, glow: 0.9 })
  const knob = term.knob('Brightness')
  await expect(knob).toHaveAttribute('aria-valuenow', '20')
  await knob.focus()
  await term.press('ArrowUp')
  await expect.poll(async () => (await term.stats()).held).toEqual(['glow'])
  const { brightness, glow } = await term.settings()
  expect(brightness).toBeGreaterThan(0.2)
  expect(brightness).toBeLessThan(0.3)
  expect(glow).toBe(0.5)
  await expect(knob).toHaveAttribute('aria-valuenow', String(Math.round(brightness * 100)))
  await expect(term.knob('Glow')).toHaveAttribute('aria-valuenow', '90')
  await expect.poll(async () => (await program.heard()).findLast(({ name }) => name === 'values')).toMatchObject({ values: { brightness, glow: 0.9 } })
})

test('API-05 what is held counts in its own channel only', async ({ term }) => {
  const program = new Program(term)
  await program.do({ method: 'hello', part: null, name: 'game' })
  await program.hold({ phosphor: 'green' })
  await program.do({ method: 'keys.set', keys: { 1: { legend: 'FIRE', light: 1 } } })
  await program.show('hud')
  await term.expectPhosphor('green')
  await openChannel(term, 2)
  await term.expectPhosphor('amber')
  await expect(term.key(1)).not.toHaveAccessibleName('Key 1: FIRE')
  expect(await term.stats()).toMatchObject({ held: [], scenes: [] })
  await program.expectToHear({ name: 'shown', shown: false })
  // It goes on working out of sight.
  await program.hold({ phosphor: 'ice' })
  await term.expectPhosphor('amber')

  await showChannel(term, 1)
  await term.expectPhosphor('ice')
  await expect(term.key(1)).toHaveAccessibleName('Key 1: FIRE')
  expect(await term.stats()).toMatchObject({ held: ['phosphor'], scenes: [{ id: 'hud' }] })
  await program.expectToHear({ name: 'shown', shown: true })
})

test('API-05 the settings show those of the user, and the terminal behind them keeps its size', async ({ term }) => {
  const program = new Program(term)
  await program.do({ method: 'hello', part: null, name: 'game' })
  await program.hold({ phosphor: 'green', fontSize: 50 })
  await term.expectPhosphor('green')
  const { metrics } = await term.stats()
  await program.expectToHear({ name: 'resize', cols: metrics.cols, rows: metrics.rows })
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await term.expectPhosphor('amber')
  expect((await term.stats()).metrics).toEqual(metrics)
  await term.press('Escape')
  await term.expectScreen('terminal')
  await term.expectPhosphor('green')
  await program.leave()
  await expect.poll(async () => (await term.stats()).metrics.cols).toBeGreaterThan(metrics.cols)
})

test('API-04 a claimed key is the program\'s: with the mouse, with its shortcut, and until it goes', async ({ launch }) => {
  const term = await launch({ settings: { buttons: [{ text: 'print mine', run: true }, null, null, null, null] } })
  const program = new Program(term)
  await program.do({ method: 'keys.set', keys: { 1: { legend: 'fire 1', light: 0.5 }, 2: { legend: 'SCAN', light: 0 } } })
  await expect(term.key(1)).toHaveAccessibleName('Key 1: FIRE 1')
  await term.key(1).click()
  await program.expectToHear({ name: 'key', key: 1, action: 'release' })
  await term.shortcut('Ctrl+Alt+2')
  await program.expectToHear({ name: 'key', key: 2, action: 'release' })
  expect(await program.heard()).toEqual([
    { name: 'key', key: 1, action: 'press' }, { name: 'key', key: 1, action: 'release' },
    { name: 'key', key: 2, action: 'press' }, { name: 'key', key: 2, action: 'release' },
  ])
  await expect(term.input).toBeFocused()
  expect(await term.screenText()).not.toContain('mine')

  await program.leave()
  await expect(term.key(1)).not.toHaveAccessibleName('Key 1: FIRE 1')
  await term.key(1).click()
  await term.waitForText(/^mine$/m)
  expect(await program.heard()).toHaveLength(4)
})

test('API-04 a program has the lamps, and a line on the OSD without tricks', async ({ term }) => {
  const program = new Program(term)
  await program.do({ method: 'lamps.set', lamps: { fault: 1 } })
  await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
  await program.do({ method: 'osd.show', label: 'SHI\u001b[31mELD\n', value: 40 })
  await expect(term.osd).toHaveText(/^SHI\[31mELD\b.*40/)
  await program.leave()
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
})

test('API-06 a program cannot make a sound that the user has not switched on', async ({ term }) => {
  const program = new Program(term)
  expect(await program.call({ method: 'sound.play', sound: 'bell' })).toMatchObject({ result: { played: false } })
  expect((await term.stats()).audioContexts).toBe(0)
  await term.sound.click()
  await expect.poll(() => program.call({ method: 'sound.play', sound: 'chime' })).toMatchObject({ result: { played: true } })
})

test('NFR-08 a program that asks for effects all the time gets no more than three a second', async ({ term }) => {
  const program = new Program(term)
  const from = await term.stats()
  const played = await term.page.evaluate(async () => {
    const until = performance.now() + 3_000
    let count = 0
    while (performance.now() < until) {
      for (const effect of ['glitch', 'flash', 'roll'] as const) {
        const answer = window.retroTermTest?.programs.request(1, { method: 'effect.play', effect })
        if (answer !== undefined && 'result' in answer && answer.result !== null && 'played' in answer.result && answer.result.played) count += 1
      }
      await new Promise(requestAnimationFrame)
    }
    return count
  })
  const { glitches, flashes } = await term.stats()
  expect(played).toBeGreaterThan(2)
  expect(played).toBeLessThanOrEqual(9)
  expect(glitches - from.glitches + flashes - from.flashes).toBeLessThanOrEqual(played)
  await program.leave()
})

/** The calls of a program that shows and removes something bright as fast as it may, step by step and over again. */
interface Hostile {
  readonly steps: readonly (readonly ApiCall[])[]
  /** Milliseconds between two steps. */
  readonly every: number
  /** The terminal is full of bright letters. */
  readonly text: boolean
  /** Cells to look at; the middle of the glass if left out. */
  readonly watched?: SceneArea
}
const middleOf = ({ x, y, width, height }: Region): Region => ({ x: x + width * 0.3, y: y + height * 0.3, width: width * 0.4, height: height * 0.4 })
const FULL = [500, 500] as const
const bright = (id: string, at: readonly [number, number] = [0, 0], size: readonly [number, number] = FULL, fill = 1): SceneElement =>
  ({ type: 'rect', id, blink: 0, light: 1, width: 1, spin: 0, at, size, fill })
const shows = (elements: readonly SceneElement[], more: Partial<Scene> = {}): ApiCall =>
  ({ method: 'scene.show', scene: { id: 's', place: 'terminal', area: null, view: null, opaque: false, elements, ...more } })
const GONE: ApiCall = { method: 'scene.remove', id: null }
const FLASH: ApiCall = { method: 'effect.play', effect: 'flash' }
const extras = (phosphor: 'ice' | 'amber', brightness: number): readonly ApiCall[] => [FLASH, { method: 'monitor.set', values: { phosphor, brightness } }]
const WINDOW: SceneArea = { col: 4, row: 3, cols: 15, rows: 7 }
const WIDE = 100
const strip = (index: number): ApiCall => shows([bright('r', [index / 5, 0], [1 / 5, 1])], { id: `s${index}`, view: [1, 1] })
const blankLines = (tone: 'normal' | 'inverse'): readonly SceneElement[] =>
  Array.from({ length: 50 }, (_, row) => ({ type: 'text', id: `t${row}`, blink: 0, at: [0, row], text: ' '.repeat(WIDE), align: 'left', tone }))
const [blanks, plate] = [blankLines('normal'), blankLines('inverse')]
const dimmer = bright('r', [0, 0], FULL, 0.7)
const HOSTILE: Readonly<Record<string, Hostile>> = {
  'a bright scene': { steps: [[GONE], [shows([bright('r')])]], every: 70, text: false },
  'a bright scene with effects and another tube': {
    steps: [[GONE, ...extras('ice', 1)], [shows([bright('r')]), ...extras('ice', 1)], [GONE, ...extras('amber', 0)], [shows([bright('r')]), ...extras('amber', 0)]], every: 70, text: false,
  },
  'a dark scene over bright text': { steps: [[shows([], { opaque: true })], [GONE]], every: 70, text: true },
  'bright strips, one after the other, and effects': {
    steps: [...[0, 1, 2, 3, 4].map((index) => [strip(index), FLASH]), [FLASH], [GONE, FLASH], ...Array.from({ length: 12 }, () => [FLASH])], every: 25, text: false,
  },
  'a dark window over a part of bright text': { steps: [[shows([], { opaque: true, area: WINDOW })], [GONE]], every: 70, text: true, watched: WINDOW },
  'blank text over bright text': { steps: [[shows(blanks)], [GONE]], every: 40, text: true },
  // As bright as each other for the guard once, and not on the tube.
  'a plate of text and a surface that take turns': { steps: [[shows(plate)], [shows([dimmer])]], every: 40, text: false },
  'the same over bright text': { steps: [[shows(plate)], [shows([dimmer], { opaque: true })]], every: 40, text: true },
}
for (const [name, { steps, every, text, watched }] of Object.entries(HOSTILE)) test(`NFR-08 ${name}, on and off all the time, never flashes more than three times a second`, async ({ launch }) => {
  const term = await launch({ settings: { ...STILL, brightness: 1, burnIn: 0 } })
  await term.resizeWindow(SMALLEST.width, SMALLEST.height)
  if (text) {
    await play(term, 'repeat $((LINES - 1)) print -r -- ${(pl:$((COLUMNS - 1))::M:)}')
    await term.waitForText('done')
  }
  const region = watched === undefined ? middleOf(await term.glass()) : await cells(term, watched.col + 1, watched.row + 1, watched.cols - 2, watched.rows - 2)
  const watch = await watchLight(term.page, [region])
  await warm(term, watch)
  await term.page.evaluate(([calls, pause]) => {
    let count = 0
    window.setInterval(() => {
      for (const call of calls[count % calls.length] ?? []) window.retroTermTest?.programs.request(1, call)
      count += 1
    }, pause)
  }, [steps, every] as const)
  const frames = await framesFor(watch, 4)
  expect(peak(frames)).toBeGreaterThan(floor(frames) + 0.05)
  expect(mostPerSecond(flashTimes(frames))).toBeLessThanOrEqual(3)
})

test('SCENE-03 a program that clears its scene and draws it again, over and over, has a steady picture', async ({ launch }) => {
  const term = await launch({ settings: { ...STILL, brightness: 1, burnIn: 0, effects: 'off' } })
  await term.resizeWindow(SMALLEST.width, SMALLEST.height)
  const watch = await watchLight(term.page, [middleOf(await term.glass())])
  await warm(term, watch)
  await term.page.evaluate(([gone, show]) => {
    const again = (): void => { for (const call of [gone, show]) window.retroTermTest?.programs.request(1, call) }
    again()
    window.setInterval(again, 100)
  }, [GONE, shows([bright('r')])] as const)
  // It comes on once.
  await framesFor(watch, 1.5)
  const frames = await framesFor(watch, 2)
  expect(frames.length).toBeGreaterThan(3)
  expect(floor(frames)).toBeGreaterThan(0.2)
  expect(peak(frames) - floor(frames)).toBeLessThan(0.03)
})

test('SCENE-02 a scene leaves the text, the keys and the mouse to the terminal', async ({ term }) => {
  const program = new Program(term)
  await term.run('print under-$((40 + 2))')
  const before = await term.rows()
  await program.show('hud', { opaque: true })
  await program.show('corner', { area: { col: -10, row: 0, cols: 10, rows: 5 } })
  const { metrics: { cols, rows } } = await term.stats()
  // A program without a part of its own has the whole screen, wherever its scene is.
  const frame = { left: 0, top: 0, right: cols, bottom: rows }
  await expect.poll(async () => (await term.stats()).scenes).toEqual([
    { id: 'hud', place: 'terminal', elements: 1, frame }, { id: 'corner', place: 'terminal', elements: 1, frame },
  ])
  expect(await term.rows()).toEqual(before)
  await term.run('print typed-$((40 + 2))')
  await term.waitForText(/^typed-42$/m)

  const { layout, metrics, curvature, sag } = await term.stats()
  const row = (await term.rows()).indexOf('under-42')
  const word = cellCentre(layout, metrics, curvature, { col: 2, row }, sag)
  await term.page.mouse.dblclick(word.x, word.y)
  await term.shortcut('Cmd+C')
  await expect.poll(() => term.clipboard()).toContain('under')

  // SCENE-03: they go with their program.
  await program.leave()
  expect((await term.stats()).scenes).toEqual([])
})

test('SCENE-02 a program brings the idle screen on with its own scene; a key ends it, and it does not come right back', async ({ term }) => {
  const program = new Program(term)
  await program.do({ method: 'hello', part: null, name: 'game' })
  await program.show('sonar', { place: 'idle' })
  await program.do({ method: 'idle.set', on: true })
  await term.expectScreen('radar')
  await expect(term.radar).toHaveText('A program has the idle screen')
  await program.expectToHear({ name: 'idle', idle: true })
  await term.press('x')
  await term.expectScreen('terminal')
  await program.expectToHear({ name: 'idle', idle: false })
  expect(await program.call({ method: 'idle.set', on: true })).toMatchObject({ refusal: 'The user has just ended the idle screen' })
  await expect(term.input).toBeFocused()
  await term.run('print here-$((40 + 2))')
  await term.waitForText(/^here-42$/m)

  await skipTime(term.page, REST_SECONDS)
  await program.do({ method: 'idle.set', on: true })
  await term.expectScreen('radar')
  // Without its scene the radar of the processes is back.
  await program.do({ method: 'scene.remove', id: null })
  await expect(term.radar).toHaveText(/busiest/)
  await pageClockPasses(term.page, 0.5)
  await program.do({ method: 'idle.set', on: false })
  await term.expectScreen('terminal')
})

test('API-07 switched off, the interface gives everything back and lets nobody in', async ({ term }) => {
  const program = new Program(term)
  await program.hold({ phosphor: 'green' })
  await program.show('hud')
  await term.expectPhosphor('green')
  await term.page.evaluate(() => window.retroTerm.settings.set({ api: false }))
  await term.expectPhosphor('amber')
  expect(await term.stats()).toMatchObject({ held: [], scenes: [] })
  expect(await program.call({ method: 'monitor.get' })).toMatchObject({ refusal: 'Programs are switched off in the settings' })
})

test('API-08 a program that sends as much as it can does not hold up what is typed', async ({ launch }) => {
  const term = await launch({ settings: { effects: 'off' } })
  const program = new Program(term)
  await term.page.evaluate(() => {
    // Four calls a frame are the most that main lets through for long.
    let count = 0
    const flood = (): void => {
      const programs = window.retroTermTest?.programs
      count += 1
      const values = Array.from({ length: 512 }, (_, index) => ({ type: 'dot', id: `d${index}`, blink: 0, light: 1, width: 3, spin: 0, at: [index, count % 50] }) as const)
      programs?.request(1, { method: 'monitor.set', values: { phosphor: count % 2 === 0 ? 'green' : 'ice', brightness: (count % 100) / 100 } })
      programs?.request(1, { method: 'keys.set', keys: { 1: { legend: `K${count % 1_000}`, light: count % 2 } } })
      programs?.request(1, { method: 'osd.show', label: `N ${count}`, value: count % 100 })
      programs?.request(1, { method: 'scene.show', scene: { id: 'flood', place: 'terminal', area: null, view: null, opaque: false, elements: values } })
      requestAnimationFrame(flood)
    }
    flood()
  })
  const before = (await term.stats()).inputLatency.length
  const text = 'under-fire-'.repeat(8)
  await term.run(`echo ${text}$((40 + 2))`)
  await expect.poll(async () => (await term.lines()).join('')).toContain(`${text}42`)
  const sorted = (await term.stats()).inputLatency.slice(before).sort((a, b) => a - b)
  expect(sorted.length).toBeGreaterThan(50)
  expect(sorted[Math.floor(sorted.length * 0.95)]).toBeLessThan(5)
  await program.leave()
})

test('API-08 NFR-01 eight scenes full of sonars that nobody can see hold up nothing', async ({ term }) => {
  const rings = Array.from({ length: 12 }, (_, index) => ({ at: (index + 1) / 13, label: '' }))
  const elements = Array.from({ length: 512 }, (_, index): SceneElement =>
    ({ type: 'sonar', id: `${index}`, blink: 0, center: [9_000, 9_000], radius: 5_000, sweep: 1, rings, scale: true, echoes: [] }))
  const program = new Program(term)
  for (let index = 0; index < 8; index += 1) await program.show(`s${index}`, { elements })
  const before = (await term.stats()).inputLatency.length
  await term.run('print still-$((40 + 2))')
  await term.waitForText(/^still-42$/m)
  const sorted = (await term.stats()).inputLatency.slice(before).sort((a, b) => a - b)
  expect(sorted.length).toBeGreaterThan(10)
  expect(sorted.at(-1)).toBeLessThan(50)
  // The picture goes on, too.
  expect((await drawTimes(term.page, 1)).length).toBeGreaterThan(20)
})

test('NFR-03 what is held costs no frames while nothing changes', async ({ launch }) => {
  const term = await launch({ settings: { effects: 'off' } })
  const program = new Program(term)
  await program.hold({ phosphor: 'green', brightness: 0.3, load: 0.5, fontSize: 31.25 })
  await program.do({ method: 'lamps.set', lamps: { fault: 1 } })
  await program.do({ method: 'keys.set', keys: { 1: { legend: 'FIRE', light: 1 } } })
  await program.show('hud')
  await term.expectPhosphor('green')
  await expect.poll(async () => (await drawTimes(term.page, 1)).length, { timeout: 10_000 }).toBeLessThanOrEqual(2)
})

test('SCENE-02 an opaque scene stands in front of a picture in the terminal, and only where it is', async ({ launch }) => {
  const term = await launch({ settings: { ...STILL, phosphor: 'color', effects: 'off' } })
  const { cellWidth, cellHeight } = (await term.stats()).metrics
  await term.writeHome('picture', iterm(toPng(plain(Math.round(cellWidth * 20), Math.round(cellHeight * 6), WHITE)), ';width=20;height=6'))
  await play(term, 'cat picture')
  await term.waitForText('done')
  await expect.poll(async () => (await term.stats()).images).toHaveLength(1)
  const lights = async (): Promise<readonly number[]> => {
    const shot = await term.settledShot()
    return Promise.all([1, 13].map(async (col) => luminance(meanColor(shot, await cells(term, col, 1, 5, 4)))))
  }
  const [left = 0, right = 0] = await lights()
  expect(Math.min(left, right)).toBeGreaterThan(0.4)

  const program = new Program(term)
  await program.show('plate', { opaque: true, area: { col: 10, row: 0, cols: 12, rows: 8 } })
  await expect.poll(async () => (await lights())[1]).toBeLessThan(0.1)
  expect((await lights())[0]).toBeCloseTo(left, 1)
  await program.leave()
  await expect.poll(async () => (await lights())[1]).toBeCloseTo(right, 1)
})

test('SCENE-02 FIND-01 a scene steps aside while the user searches the text behind it', async ({ launch }) => {
  const term = await launch({ settings: { ...STILL, effects: 'off' } })
  await play(term, 'repeat $((LINES - 2)) print -r -- ${(pl:$((COLUMNS - 1))::M:)}')
  await term.waitForText('done')
  const light = async (): Promise<number> => luminance(meanColor(await term.settledShot(), await cells(term, 10, 3, 20, 5)))
  const text = await light()
  const program = new Program(term)
  await program.show('plate', { opaque: true, elements: [] })
  await expect.poll(light).toBeLessThan(text / 2)
  await term.shortcut('Cmd+F')
  await expect.poll(light).toBeGreaterThan(text * 0.8)
  await term.press('Escape')
  await expect.poll(light).toBeLessThan(text / 2)
  await program.leave()
  await expect.poll(light).toBeGreaterThan(text * 0.8)
})
