import type { Settings } from '../src/shared/settings'
import { openChannel, showChannel, startWire } from './support/channels'
import { expect, test } from './support/fixtures'
import type { Cell } from './support/geometry'
import { flashTimes, lightOf, mostPerSecond, watchLight } from './support/light'
import { pointAt, pointerShape } from './support/links'
import { brightestColor, hue, luminance, meanColor, saturation, type Rgb } from './support/pixels'
import { cells, framesFor, STILL, warm } from './support/stage'
import type { Terminal } from './support/terminal'

const COLOR: Partial<Settings> = { phosphor: 'color', effects: 'off' }
/** Fills three rows with colour 4 and writes a word in colour 100. */
const BLUE = `for i in 1 2 3; do printf '\\e[44m%20s\\e[m\\n'; done; printf '\\e[38;5;100mMMMMMMMMMM\\e[m\\n'`

const osc = (text: string): string => `\x1b]${text}\x07`

/** What a program is told that asks for this, up to `end`. */
const ASK = `ask() { printf "$1"; reply=; IFS= read -rs -t 3 -d "$2" reply; print -r -- "$3=\${(V)reply}" }\n`

/** Mean colour of the field that BLUE begins with, `row` rows from the top of the screen. */
async function fieldColor(term: Terminal, row = 0): Promise<Rgb> {
  const region = await cells(term, 5, row + 0.5, 10, 2)
  return meanColor(await term.settledShot(region), region)
}

const isBlue = (color: Rgb): boolean => saturation(color) > 0.3 && hue(color) > 180 && hue(color) < 260
const isRed = (color: Rgb): boolean => saturation(color) > 0.6 && (hue(color) < 20 || hue(color) > 340)

async function expectField(term: Terminal, is: (color: Rgb) => boolean, row = 0): Promise<void> {
  await expect.poll(async () => is(await fieldColor(term, row))).toBe(true)
}

test('COLOR-07 a program asks for colours, sets them and is told the new ones, with the end it has asked with', async ({ launch }) => {
  const term = await launch({ settings: COLOR })
  await term.writeHome('ask.zsh', `${ASK}ask '\\e]4;1;?\\a' $'\\a' before
printf '\\e]4;1;#ff8000;300;#ffffff;2;nonsense;20;rgb:1/22/333\\a'
ask '\\e]4;1;?\\a' $'\\a' bell
ask '\\e]4;20;?\\e\\\\' $'\\\\' string
printf '\\e]104;1\\a'
ask '\\e]4;1;?\\a' $'\\a' after
`)
  const screen = await term.run('zsh ask.zsh')
  const before = /^before=\^\[\]4;1;(rgb:[\da-f/]+)$/m.exec(screen)?.[1]
  expect(before).toBeDefined()
  expect(screen).toContain('bell=^[]4;1;rgb:ffff/8080/0000')
  expect(screen).toContain('string=^[]4;20;rgb:1111/2222/3333^[')
  expect(screen).toContain(`after=^[]4;1;${before ?? ''}`)
})

test('COLOR-07 text that is there already changes with its colour, also in the scrollback, under the search and in copy mode', async ({ launch }) => {
  const term = await launch({ settings: COLOR })
  await term.run(`clear; ${BLUE}`)
  await expectField(term, isBlue)
  await term.run("printf '\\e]4;4;#ff0000;100;#00ff00\\a'")
  await expectField(term, isRed)
  const word = await cells(term, 1, 3, 8, 1)
  expect(hue(brightestColor(await term.settledShot(word), word, 0.1))).toBeCloseTo(120, -1.5)

  await term.run('seq 1 200')
  await term.shortcut('Cmd+F')
  await term.typeText('MMMM')
  await expect(term.page.getByTestId('find-count')).toHaveText(/of/)
  const { row } = await term.findCell('MMMMMMMMMM')
  await expectField(term, isRed, row - 3)
  await term.press('Escape')
  await term.shortcut('Cmd+Shift+C')
  await expect(term.page.getByRole('application', { name: 'Copy mode' })).toBeFocused()
  await term.press('g')
  await term.findCell('MMMMMMMMMM')
  await expectField(term, isRed, (await term.findCell('MMMMMMMMMM')).row - 3)
  await term.press('q')

  await term.run(`printf '\\e]104\\a'; clear; ${BLUE}`)
  await expectField(term, isBlue)
})

test('COLOR-07 the colours belong to one channel, outlive the program and end with a reset', async ({ launch }) => {
  const term = await launch({ settings: COLOR })
  await term.run(`zsh -c "printf '\\e]4;4;#ff0000\\a'"; clear; ${BLUE}`)
  await expectField(term, isRed)
  await openChannel(term, 2)
  await term.run(`clear; ${BLUE}`)
  await expectField(term, isBlue)
  await showChannel(term, 1)
  await expectField(term, isRed)
  await term.run(`printf '\\ec'; ${BLUE}`)
  await expectField(term, isBlue)
})

test('COLOR-07 COLOR-02 a tube of one phosphor shows a set colour as light of its own', async ({ launch }) => {
  const term = await launch({ settings: { phosphor: 'green', effects: 'off' } })
  await term.run(`printf '\\e]4;4;#ffffff\\a'; clear; ${BLUE}`)
  const light = await fieldColor(term)
  expect(hue(light)).toBeGreaterThan(80)
  expect(hue(light)).toBeLessThan(170)
  await term.run("printf '\\e]4;4;#101010\\a'")
  await expect.poll(async () => luminance(await fieldColor(term))).toBeLessThan(luminance(light) / 4)
})

test('COLOR-08 NFR-08 colours that turn over 50 times a second flash at most three times, and end as they were left', async ({ launch }) => {
  const term = await launch({ settings: { ...STILL, phosphor: 'color' } })
  await term.writeHome('flash.zsh', `zmodload zsh/zselect
printf '\\e]4;4;#000000\\a\\e[?25l\\e[44m\\e[2J\\e[H'
read -sk1
for ((i = 0; i < 200; i += 1)); do
  if ((i % 2)); then printf '\\e]4;4;#ffffff\\a'; else printf '\\e]4;4;#000000\\a'; fi
  zselect -t 2
done
printf '\\e[mover'
read -sk1
printf '\\e[?25h\\e[m\\e]104\\a\\e[2J\\e[H'
`)
  await term.start('zsh flash.zsh')
  const watch = await watchLight(term.page, [await cells(term, 10, 8, 12, 4)])
  await warm(term, watch)
  const from = await watch.now()
  await term.press('x')
  await term.waitForText('over', 20_000)
  const last = await framesFor(watch, 1.5)
  const flashes = flashTimes(watch.frames.filter(({ time }) => time >= from))
  expect(flashes.length).toBeGreaterThan(1)
  expect(mostPerSecond(flashes)).toBeLessThanOrEqual(3)
  // The last thing it has set is white.
  expect(lightOf(last.at(-1) ?? { time: 0, colors: [] })).toBeGreaterThan(0.4)
  await term.press('x')
  await term.waitForPrompt()
})

/** A place on the text without any link. */
const PLACE: Cell = { col: 12, row: 6 }

test('INPUT-22 a program chooses the shape of the pointer, puts one on top of another, and asks', async ({ term }) => {
  await pointAt(term, PLACE)
  expect(await pointerShape(term)).toBe('text')
  const wire = await startWire(term)
  for (const [sequence, shape] of [
    ['22;crosshair', 'crosshair'], ['22;>wait', 'wait'], ['22;>grab,help', 'help'], ['22;<', 'grab'], ['22;none', 'grab'], ['22;url(x)', 'grab'],
    ['22;<', 'wait'], ['22;<', 'crosshair'], ['22;', 'text'],
  ] as const) {
    await wire.send(osc(sequence))
    await expect.poll(() => pointerShape(term), sequence).toBe(shape)
  }
  await wire.send(`${osc('22;crosshair')}\x1b[?1049h`)
  await expect.poll(() => pointerShape(term), 'the other screen').toBe('text')
  await wire.send('\x1b[?1049l')
  await expect.poll(() => pointerShape(term)).toBe('crosshair')
  // The end of the command.
  await term.press('Control+C')
  await term.waitForPrompt()
  await expect.poll(() => pointerShape(term)).toBe('text')

  await term.writeHome('ask.zsh', `${ASK}ask '\\e]22;?pointer,none,__default__,__current__\\a' $'\\\\' shapes\n`)
  expect(await term.run('zsh ask.zsh')).toContain('shapes=^[]22;1,0,text,0^[')
})

test('INPUT-22 our own shapes win: over a link, beside the glass, while selecting, on the settings screen and the radar', async ({ term }) => {
  await term.run('clear; echo https://example.com/a')
  const link = await term.findCell('https://example.com/a', /^https/)
  const wire = await startWire(term)
  await wire.send(osc('22;wait'))
  await pointAt(term, link)
  await expect.poll(() => pointerShape(term)).toBe('wait')
  await term.page.keyboard.down('Meta')
  await expect.poll(() => pointerShape(term)).toBe('pointer')
  await term.page.keyboard.up('Meta')
  await expect.poll(() => pointerShape(term)).toBe('wait')
  const knob = (): Promise<string> => term.knob('Glow').evaluate((element) => getComputedStyle(element).cursor)
  expect(await knob()).toBe('ns-resize')

  const [from, to] = [await term.cellPoint(link), await term.cellPoint({ ...link, col: link.col + 6 })]
  await term.page.mouse.move(from.x, from.y)
  await term.page.mouse.down()
  await term.page.mouse.move(to.x, to.y, { steps: 4 })
  await expect.poll(() => pointerShape(term), 'selecting').toBe('text')
  // The program may ask for another meanwhile.
  await wire.send(osc('22;crosshair'))
  await term.page.mouse.move(from.x + 30, from.y, { steps: 4 })
  expect(await pointerShape(term)).toBe('text')
  await term.page.mouse.up()
  await expect.poll(() => pointerShape(term)).toBe('crosshair')

  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await expect.poll(() => pointerShape(term)).toBe('text')
  await term.press('Escape')
  await term.expectScreen('terminal')
  await expect.poll(() => pointerShape(term)).toBe('crosshair')
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  // Nothing on the radar can be pointed at.
  await expect.poll(() => pointerShape(term)).toBe('none')
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('terminal')
  await expect.poll(() => pointerShape(term)).toBe('crosshair')
  await term.shortcut('Cmd+Shift+P')
  await expect(term.page.getByRole('combobox', { name: 'Command palette' })).toBeFocused()
  await expect.poll(() => pointerShape(term), 'command palette').toBe('default')
  await term.press('Escape')
  await expect.poll(() => pointerShape(term)).toBe('crosshair')
  await term.shortcut('Cmd+Shift+C')
  await expect(term.page.getByRole('application', { name: 'Copy mode' })).toBeFocused()
  await expect.poll(() => pointerShape(term), 'copy mode').toBe('text')
  await term.press('q')
  await expect.poll(() => pointerShape(term)).toBe('crosshair')
})

test('INPUT-22 a drag that the program gets has the shape of the program', async ({ term }) => {
  const wire = await startWire(term)
  await wire.send(`\x1b[?1002h\x1b[?1006h${osc('22;grab')}`)
  await pointAt(term, PLACE)
  await expect.poll(() => pointerShape(term)).toBe('grab')
  await term.page.mouse.down()
  await wire.send(osc('22;grabbing'))
  await expect.poll(() => pointerShape(term)).toBe('grabbing')
  await term.page.mouse.up()
  await wire.send('\x1b[?1002l\x1b[?1006l')
})

test('INPUT-22 the channel shown decides', async ({ term }) => {
  const wire = await startWire(term)
  await wire.send(osc('22;help'))
  await pointAt(term, PLACE)
  await expect.poll(() => pointerShape(term)).toBe('help')
  await openChannel(term, 2)
  await expect.poll(() => pointerShape(term)).toBe('text')
  await wire.send(osc('22;move'))
  await showChannel(term, 1)
  await expect.poll(() => pointerShape(term)).toBe('move')
})
