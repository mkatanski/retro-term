import { expect, test } from './support/fixtures'
import { commit, compose, pressInsideComposition, typeWithOption } from './support/keys'
import type { Terminal } from './support/terminal'

const POLISH = 'ąćęłńóśźżĄĆĘŁŃÓŚŹŻ'

const hex = (text: string): string => Buffer.from(text, 'utf8').toString('hex')

/** Has the shell report, in hex, exactly the bytes of the line that `type` enters. */
async function receivedLine(term: Terminal, type: () => Promise<void>): Promise<string> {
  await term.start('clear; read -r line; print -rn -- "<$line>" | xxd -p | tr -d "\\n"; echo')
  await type()
  await term.press('Enter')
  await term.waitForPrompt()
  const compact = (await term.screenText()).replace(/\s/g, '')
  const match = /3c((?:[0-9a-f]{2})*?)3eready>/.exec(compact)
  return match?.[1] ?? `no answer in: ${compact}`
}

test('INPUT-02 Option+letter sends Polish letters as UTF-8 with no escape', async ({ term }) => {
  expect(await receivedLine(term, () => typeWithOption(term.page, POLISH))).toBe(hex(POLISH))
})

test('INPUT-21 the left Option is Alt, the right one types Polish letters', async ({ launch }) => {
  const term = await launch({ settings: { optionAsAlt: 'left' } })
  const { keyboard } = term.page
  await term.start('stty raw -echo; print -r -- RAW; dd bs=1 count=4 2>/dev/null | xxd -p; stty sane')
  await term.waitForText(/^RAW$/m)
  await keyboard.down('AltLeft')
  await keyboard.press('b')
  await keyboard.up('AltLeft')
  await keyboard.down('AltRight')
  await typeWithOption(term.page, 'ą')
  await keyboard.up('AltRight')
  await term.waitForText(new RegExp(`${hex('\x1bbą')}`))
})

test('INPUT-03 a dead key composes a single letter', async ({ term }) => {
  const typed = await receivedLine(term, async () => {
    await compose(term.page, '´')
    await commit(term.page, 'é')
  })
  expect(typed).toBe(hex('é'))
})

test('INPUT-03 an input method commits once and keeps its keys to itself', async ({ term }) => {
  const typed = await receivedLine(term, async () => {
    await compose(term.page, 'に')
    await compose(term.page, 'にほん')
    await pressInsideComposition(term.page, 'ArrowLeft')
    await pressInsideComposition(term.page, 'Backspace')
    await pressInsideComposition(term.page, 'Enter')
    await commit(term.page, '日本')
  })
  expect(typed).toBe(hex('日本'))
})

test('INPUT-06 Ctrl+C sends 0x03', async ({ term }) => {
  await term.start('stty raw -echo; print -r -- RAW; dd bs=1 count=1 2>/dev/null | xxd -p; stty sane')
  await term.waitForText(/^RAW/m)
  await term.press('Control+c')
  await term.waitForText(/^\s*03$/m)
})

test('SHELL-07 Ctrl+C stops yes and the prompt comes back', async ({ term }) => {
  await term.start('yes')
  await expect.poll(async () => (await term.lines()).filter((line) => line === 'y').length).toBeGreaterThan(5)
  // Listening has to be in place before the key: a page this busy handles keys ahead of scripts.
  const watch = await term.page.evaluateHandle(() => ({
    stopped: new Promise<number>((resolve) => {
      const onKey = (event: KeyboardEvent): void => {
        if (event.key !== 'c') return
        window.removeEventListener('keydown', onKey, { capture: true })
        const check = (): void => {
          const rows = [...document.querySelectorAll('[data-testid="terminal-mirror"] > div')]
          const last = rows.map((row) => row.textContent.trimEnd()).findLast((text) => text !== '')
          if (last === 'ready>') resolve(performance.now() - event.timeStamp)
          else requestAnimationFrame(check)
        }
        check()
      }
      window.addEventListener('keydown', onKey, { capture: true })
    }),
  }))
  await term.press('Control+c')
  await term.waitForPrompt()
  expect(await watch.evaluate(({ stopped }) => stopped)).toBeLessThan(300)
})
