import { expect, test } from './support/fixtures'
import { commit, compose, typeWithOption } from './support/keys'
import type { Terminal } from './support/terminal'

/** Runs a program that asks for these flags and shows what it gets; `cat -uvt` writes ESC as ^[. */
async function report(term: Terminal, flags: number, show = 'cat -uvt'): Promise<void> {
  await term.start(`clear; stty raw -echo; printf '\\e[>${flags}uready:'; ${show}`)
  await term.waitForText(/^ready:$/m)
}

const received = async (term: Terminal): Promise<string> => /ready:(.*)$/s.exec((await term.screenText()).replaceAll('\n', '').trimEnd())?.[1] ?? ''

async function expectKeys(term: Terminal, expected: string): Promise<void> {
  await expect.poll(() => received(term)).toBe(expected)
}

test('KBD-01 a program hears of keys, repeats and releases as it asks', async ({ term }) => {
  await report(term, 3)
  await term.press('Control+i')
  await term.press('Tab')
  await term.page.keyboard.down('ArrowUp')
  await term.page.keyboard.down('ArrowUp')
  await term.page.keyboard.up('ArrowUp')
  await term.press('Shift+Escape')
  await expectKeys(term, ['^[[105;5u^[[105;5:3u', '^I', '^[[A^[[1;1:2A^[[1;1:3A', '^[[27;2u^[[27;2:3u'].join(''))
})

test('KBD-01 every key is a sequence when a program wants that, with its text', async ({ term }) => {
  await report(term, 24)
  await term.press('a')
  await term.press('Shift+KeyB')
  await term.press('Enter')
  await expectKeys(term, '^[[97;;97u^[[57441;2u^[[98;2;66u^[[13u')
})

test('KBD-01 the shell has its keys back when the program takes its flags along, and after a reset', async ({ term }) => {
  await term.run("printf '\\e[>31u\\e[<u'")
  expect(await term.run('clear; echo back')).toMatch(/^back$/m)
  // The rest of the line is read while the flags are on, so that the shell never types with them.
  await term.run("printf '\\e[>31u\\ec'")
  expect(await term.run('clear; echo again')).toMatch(/^again$/m)
})

test('KBD-01 answers which flags are on', async ({ term }) => {
  await term.start("clear; stty raw -echo; printf '\\e[>5u\\e[?u'; dd bs=1 count=5 2>/dev/null | cat -v; printf '\\e[<u'; stty sane")
  await term.waitForText('^[[?5u')
})

test('KBD-02 Polish letters stay letters, and a dead key makes one', async ({ term }) => {
  await report(term, 5, 'cat -u')
  await typeWithOption(term.page, 'ąćŻ')
  await compose(term.page, '´')
  await commit(term.page, 'é')
  await expectKeys(term, 'ąćŻé')
})

test('KBD-02 ą is a key of its own when a program wants every key', async ({ term }) => {
  await report(term, 24)
  await typeWithOption(term.page, 'ą')
  await expectKeys(term, '^[[261;;261u')
})

test('KBD-02 a shortcut of the app stays with the app', async ({ term }) => {
  await report(term, 11)
  await term.press('Meta+KeyK')
  await term.press('x')
  await expect.poll(() => received(term)).toContain('^[[120u')
  expect(await received(term)).not.toContain('107;')
})

test('KBD-01 the layout of the keyboard is known', async ({ term }) => {
  expect(await term.page.evaluate(async () => (await navigator.keyboard?.getLayoutMap())?.size ?? 0)).toBeGreaterThan(20)
})
