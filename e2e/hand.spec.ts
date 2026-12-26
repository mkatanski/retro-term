import { expect, test } from './support/fixtures'
import type { Terminal } from './support/terminal'

const expectClipboard = (term: Terminal, text: string): Promise<void> => expect.poll(() => term.clipboard()).toBe(text)

test.describe('INPUT-19 the output of a command', () => {
  test('is selected with Cmd and three clicks, and copied with y', async ({ term }) => {
    await term.run('clear; print -l alpha "" beta')
    await term.run('echo gamma')
    const beta = await term.findCell('beta', /^beta$/)
    await term.clickCell(beta, { clickCount: 3, withCmd: true })
    await term.press('y')
    await expectClipboard(term, 'alpha\n\nbeta')
    await expect.poll(() => term.lastLine()).toBe('ready>')
  })

  test('is that of the last command with Cmd+Shift+O, also while it runs, and in copy mode of the one there', async ({ term }) => {
    await term.run('clear')
    await term.run('print -l one two')
    await term.run('printf three')
    await term.shortcut('Cmd+Shift+O')
    await term.copy()
    await expectClipboard(term, 'three')

    await term.shortcut('Cmd+Shift+C')
    await expect(term.page.getByRole('application', { name: 'Copy mode' })).toBeFocused()
    for (const key of ['[', '[', 'j']) await term.press(key)
    await term.shortcut('Cmd+Shift+O')
    // The command comes by way of the menu, and a key could overtake it.
    await expect(term.page.getByTestId('copy-line')).toHaveText(/^one\s+two$/)
    await term.press('y')
    await expectClipboard(term, 'one\ntwo')

    await term.start('print -l four five; sleep 60')
    await expect.poll(() => term.rows()).toContain('five')
    await term.shortcut('Cmd+Shift+O')
    await term.copy()
    await expectClipboard(term, 'four\nfive')
    await term.press('Control+c')
  })
})

test('INPUT-20 letting go of the mouse copies, if the user wants that, and a click does not', async ({ launch }) => {
  const term = await launch({ settings: { copyOnSelect: true, effects: 'off' } })
  await term.run('clear; echo first second')
  const { row, col } = await term.findCell('first', /^first/)
  await term.clickCell({ row, col })
  await term.drag({ row, col }, { row, col: col + 4 })
  await expectClipboard(term, 'first')
  await expect(term.osd).toHaveText('COPIED')
  await term.clickCell({ row, col: col + 7 }, { clickCount: 2 })
  await expectClipboard(term, 'second')
  await term.setClipboard('kept')
  await term.command('select-all')
  await term.shortcut('Cmd+F')
  await term.typeText('first')
  await term.press('Enter')
  await term.press('Escape')
  await term.run('echo done')
  expect(await term.clipboard(), 'only the mouse copies').toBe('kept')
})

test.describe('INPUT-16 a click into the command', () => {
  /** The rows without their breaks: a wrapped command in one piece. */
  const shown = async (term: Terminal): Promise<string> => (await term.rows()).join('')
  /** Types a command, clicks on the first cell of a word in it, and types there. */
  const editAt = async (term: Terminal, command: string, word: string, typed: string): Promise<void> => {
    await term.typeText(command)
    await expect.poll(() => shown(term)).toContain(command)
    await term.clickCell(await term.findCell(word))
    await term.typeText(typed)
    await expect.poll(() => shown(term)).toContain(command.replace(word, typed + word))
  }

  test('moves the cursor of zsh there: a word, ł, an emoji, a wrapped row', async ({ term }) => {
    await term.run('clear')
    await editAt(term, 'echo one two three', 'three', 'and ')
    await term.press('Enter')
    await expect.poll(() => term.rows()).toContain('one two and three')

    await editAt(term, 'echo mała żaba 👍 tak', 'ła ', '-')
    await term.clickCell(await term.findCell('👍'))
    await term.typeText('+')
    await term.press('Enter')
    await expect.poll(() => term.rows()).toContain('ma-ła żaba +👍 tak')

    const { cols } = (await term.stats()).metrics
    const long = `echo ${'x'.repeat(cols)} end`
    await editAt(term, long, 'end', 'the ')
    await term.clickCell(await term.findCell('echo x'))
    await term.typeText(': ')
    await term.press('Control+e')
    await term.typeText('!')
    await expect.poll(() => shown(term)).toContain(`: echo ${'x'.repeat(cols)} the end!`)
  })

  test('INPUT-17 behind the command goes to its end, and on output it does what it did', async ({ term }) => {
    await term.run('clear')
    await term.run('echo output')
    await term.typeText('echo one')
    await term.press('Control+a')
    const { row, col } = await term.findCell('echo one')
    await term.clickCell({ row, col: col + 20 })
    await term.typeText(' two')
    await term.clickCell(await term.findCell('output', /^output/))
    await term.typeText(' three')
    await term.press('Enter')
    await expect.poll(() => term.rows()).toContain('one two three')
  })

  test('moves the cursor of bash with the arrows', async ({ launch }) => {
    const term = await launch({
      env: { RETRO_TERM_SHELL: '/bin/bash', BASH_SILENCE_DEPRECATION_WARNING: '1' }, files: { '.bash_profile': "PS1='ready> '\n" },
    })
    await editAt(term, 'echo one two three', 'two', 'and ')
    await term.press('Enter')
    await expect.poll(() => term.rows()).toContain('one and two three')
  })
})
