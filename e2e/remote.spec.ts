import { allow, ALL_HELD, answerButton, expect, FAR, GAME, GAME_THAT_TELLS, held, logIn, question, startGame, test, waitForFar } from './support/remote'
import { resolve } from 'node:path'
import { nearFiles } from '../scripts/remote/stage.mjs'
import { slowDown } from './support/busy'
import { openChannel, showChannel } from './support/channels'
import { openPalette, paletteField } from './support/palette'

// Programs on another machine, through a real ssh to an sshd on this Mac (docs/PRD-remote.md).

test('REMOTE-10 REMOTE-12 a game on a server asks, changes nothing before the answer, and has the monitor after ONCE', async ({ term, far }) => {
  await logIn(term, far)
  await startGame(term)
  await expect(question(term)).toContainText(`${far.name} asks for the monitor`)
  // Several of its rounds pass, and what it does stays without an effect.
  await term.page.waitForTimeout(2_500)
  expect(await held(term)).toEqual([])
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
  await expect(term.key(1)).toHaveAccessibleName('Key 1: Once')
  await expect(term.key(2)).toHaveAccessibleName('Key 2: Always')
  await expect(term.key(3)).toHaveAccessibleName('Key 3: No')
  expect(await term.screenText()).not.toMatch(/light|bank|1979/)

  await allow(term)
  await expect(question(term)).toBeHidden()
  await expect(term.root).toHaveAttribute('data-phosphor', 'green')
  expect(await held(term)).toEqual(ALL_HELD)
  await expect(term.key(1)).toHaveAccessibleName('Key 1: SCAN')
  await term.key(1).click()
  await term.waitForText(/key 1 press\s+key 1 release/)

  // bye: all of it is gone before the prompt is there.
  await term.typeText('q')
  await waitForFar(term)
  expect(await held(term)).toEqual([])
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
  expect(await term.screenText()).not.toContain('1979')
})

test('REMOTE-03 on a Mac so busy that ps misses its second the game is asked about all the same', async ({ term, far }) => {
  await logIn(term, far)
  await slowDown(term.app, '/bin/ps', 1.5, 1)
  await startGame(term)
  await allow(term)
  expect(await held(term)).toEqual(ALL_HELD)
})

test('REMOTE-14 after NO it is text, and nobody is asked again as long as this ssh runs', async ({ term, far }) => {
  await logIn(term, far)
  await startGame(term, GAME_THAT_TELLS)
  await expect(answerButton(term, 'No')).toBeEnabled()
  await term.shortcut('Ctrl+Alt+3')
  await expect(question(term)).toBeHidden()
  await term.waitForText('beacon: told refused')
  await term.typeText('a')
  await term.waitForText('typed "a"')
  expect(await held(term)).toEqual([])
  await term.typeText('q')
  await waitForFar(term)
  await startGame(term, GAME_THAT_TELLS)
  await term.waitForText('beacon: told refused')
  await expect(question(term)).toBeHidden()
  await term.typeText('b')
  await term.waitForText('typed "b"')
  expect([await held(term), await term.screenText()]).toEqual([[], expect.not.stringContaining('1979')])
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
})

test('REMOTE-14 ONCE holds for the next game on the same server, and not for the next ssh', async ({ term, far }) => {
  await logIn(term, far)
  await startGame(term)
  await allow(term)
  await term.typeText('q')
  await waitForFar(term)
  await startGame(term)
  await term.waitForText('beacon: light on')
  await term.typeText('q')
  await waitForFar(term)
  await term.typeText('exit')
  await term.press('Enter')
  await term.waitForPrompt()
  await logIn(term, far)
  await startGame(term)
  await expect(question(term)).toBeVisible()
  expect(await held(term)).toEqual([])
})

test('REMOTE-11 REMOTE-18 the question takes neither a key nor the focus, and hides one row', async ({ term, far }) => {
  await logIn(term, far)
  await startGame(term)
  await expect(answerButton(term, 'Once')).toBeEnabled()
  await expect(term.input).toBeFocused()
  for (const key of ['1', '2', '3', 'Enter', 'y', 'Escape']) await term.press(key)
  const typed = async (): Promise<string> => [...(await term.screenText()).matchAll(/typed (".*")/g)].map(([, text = '""']) => JSON.parse(text) as string).join('')
  await expect.poll(typed).toBe('123\ry\x1b')
  await expect(question(term)).toBeVisible()
  expect(await held(term)).toEqual([])
  await expect(question(term).getByRole('button')).toHaveCount(3)
  const [box, { metrics }] = [await answerButton(term, 'Once').boundingBox(), await term.stats()]
  expect(box?.height).toBeLessThan(metrics.cellHeight * 1.2)
  // A click beside the answers is one for the terminal.
  await term.clickCell({ row: 0, col: 2 })
  await expect(question(term)).toBeVisible()
  await expect(term.input).toBeFocused()
  await term.shortcut('Ctrl+Alt+1')
  await term.waitForText('beacon: light on')
})

test('REMOTE-12 a program on this Mac that asks through the terminal is no server', async ({ term }) => {
  await startGame(term, `env -u RETRO_TERM_SOCKET -u RETRO_TERM_TOKEN ${GAME}`)
  await expect(question(term)).toContainText('A program in this channel asks for the monitor')
  // Nobody can be trusted who is nobody (REMOTE-21).
  await expect(term.key(2)).toHaveAccessibleName('Key 2: Nothing')
  await expect(question(term).getByRole('button')).toHaveCount(2)
  await allow(term)
  expect(await held(term)).toEqual(ALL_HELD)
})

test('REMOTE-50 on this Mac the same game takes the socket, and nobody is asked', async ({ term }) => {
  await startGame(term)
  await term.waitForText('beacon: light on')
  await expect(question(term)).toBeHidden()
  expect(await held(term)).toEqual(ALL_HELD)
  await term.typeText('q')
  await term.waitForPrompt()
  expect(await held(term)).toEqual([])
})

test('REMOTE-15 in another channel it waits and calls, and the settings come first', async ({ term, far }) => {
  await logIn(term, far)
  await term.typeText(`sleep 2; ${GAME}`)
  await term.press('Enter')
  await openChannel(term, 2)
  await expect(term.page.getByTestId('led-call')).toHaveAttribute('data-on', 'true', { timeout: 15_000 })
  await expect(question(term)).toBeHidden()
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await expect(question(term)).toBeHidden()
  await term.shortcut('Cmd+,')
  await showChannel(term, 1)
  await expect(question(term)).toBeVisible()
  await term.shortcut('Cmd+,')
  await expect(question(term)).toBeHidden()
  await term.shortcut('Cmd+,')
  await expect(question(term)).toBeVisible()
  await openPalette(term)
  await expect(question(term)).toBeHidden()
  await term.press('Escape')
  await expect(paletteField(term)).toBeHidden()
  await allow(term)
})

test('REMOTE-16 the user takes the monitor back, from the menu and from the palette', async ({ launch, far }) => {
  const term = await launch()
  await logIn(term, far)
  await startGame(term)
  await allow(term)
  await term.menuItem(/^Take Monitor Back$/)
  await term.waitForText('beacon: light off')
  expect(await held(term)).toEqual([])
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
  await term.typeText('q')
  await waitForFar(term)
  await term.typeText('exit')
  await term.press('Enter')
  await term.waitForPrompt()

  await logIn(term, far)
  await startGame(term)
  await allow(term)
  await openPalette(term, 'take monitor')
  await term.press('Enter')
  await term.waitForText('beacon: light off')
  expect(await held(term)).toEqual([])
})

test('REMOTE-13 OFF: nobody is asked, and whoever has the monitor is let go; the same with the interface off', async ({ launch, far }) => {
  // Four games over ssh: 20 to 35 s on a Mac with a load of 38.
  test.setTimeout(60_000)
  const term = await launch()
  const set = (patch: object): Promise<unknown> => term.page.evaluate((next) => window.retroTerm.settings.set(next), patch)
  await logIn(term, far)
  for (const [off, on] of [[{ remotePrograms: 'off' }, { remotePrograms: 'ask' }], [{ api: false }, { api: true }]] as const) {
    await startGame(term)
    await allow(term)
    await set(off)
    await term.waitForText('beacon: light off')
    expect(await held(term)).toEqual([])
    await term.typeText('q')
    await waitForFar(term)
    await startGame(term)
    await term.page.waitForTimeout(1_000)
    await expect(question(term)).toBeHidden()
    expect(await term.lastLine()).toMatch(/beacon \d+: text/)
    await term.typeText('q')
    await waitForFar(term)
    await set(on)
  }
  expect(await term.lastLine()).toBe(FAR)
})

test('REMOTE-20 pnpm try:remote shows it: a shell of this Mac types ssh with a command, and the question names the server', async ({ launch, far }) => {
  const term = await launch({ files: nearFiles(far), until: 'window' })
  await expect(question(term)).toContainText(`${far.name} asks for the monitor`, { timeout: 15_000 })
  await allow(term)
  expect(await held(term)).toEqual(ALL_HELD)
  await term.typeText('q')
  await term.waitForPrompt()
  expect(await held(term)).toEqual([])
})

test('REMOTE-01 calls and errors are answered through ssh as they are over the socket', async ({ term, far }) => {
  const command = `clear; ${process.execPath} ${resolve('e2e/support/remote-calls.mjs')}`
  const answers = async (): Promise<string[]> => {
    await term.waitForText(/^done/m, 15_000)
    return (await term.lines()).filter((line) => /^(?:state|[a-z]+\.\w+|hello|release) /.test(line))
  }
  await term.run(command)
  const here = await answers()
  expect(here).toHaveLength(11)
  expect(here.join('\n')).toMatch(/-32602 .*-32601 .*-32600 .*-32000 /s)

  await logIn(term, far)
  await term.typeText(command)
  await term.press('Enter')
  await answerButton(term, 'Once').click()
  expect(await answers()).toEqual(here)
})

for (const form of ['compact', 'full-screen'] as const) {
  test(`REMOTE-10 the question can be answered on the tube where there are no keys: ${form}`, async ({ launch, far }) => {
    const term = await launch({ settings: { compact: form === 'compact' } })
    if (form === 'full-screen') await term.app.evaluate(() => { globalThis.retroTermMain?.fullScreen.set(true) })
    await expect.poll(async () => (await term.stats()).layout.drawer).not.toBeNull()
    await logIn(term, far)
    await startGame(term)
    await expect(question(term)).toBeVisible()
    await expect(term.key(1)).not.toBeInViewport()
    await allow(term)
    expect(await held(term)).toEqual(ALL_HELD)
  })
}
