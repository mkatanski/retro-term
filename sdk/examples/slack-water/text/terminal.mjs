// The terminal: its keys, and its screen, of which only what has changed is written. It is given back in any case.
import { emitKeypressEvents } from 'node:readline'

const LOOKS = { ' ': '', b: '\x1b[1m', i: '\x1b[7m' }
const TAKE = '\x1b[?1049h\x1b[?25l\x1b[2J'
const GIVE_BACK = '\x1b[0m\x1b[?25h\x1b[?1049l'

/** What has to be written so that one page becomes the other. Pages are those of draw.mjs; a row that was not there is blank. */
export function changes(before, after) {
  let written = ''
  after.forEach(({ text, look }, row) => {
    const old = before[row] ?? { text: ' '.repeat(text.length), look: ' '.repeat(text.length) }
    const isNew = (index) => text[index] !== old.text[index] || look[index] !== old.look[index]
    for (let from = 0; from < text.length; from += 1) {
      if (!isNew(from)) continue
      const start = from
      while (from + 1 < text.length && isNew(from + 1) && look[from + 1] === look[start]) from += 1
      const style = LOOKS[look[start]]
      written += `\x1b[${row + 1};${start + 1}H${style}${text.slice(start, from + 1)}${style && '\x1b[0m'}`
    }
  })
  return written
}

/** Takes the terminal. `onKey` gets `{ name, text, ctrl }`, `onResize` the columns and rows. */
export function openTerminal({ stdin, stdout, onKey, onResize }) {
  let shown = []
  let isOpen = true
  emitKeypressEvents(stdin)
  stdin.setRawMode(true)
  stdin.on('keypress', (text, key) => onKey({ ...key, text }))
  stdin.resume()
  stdout.write(TAKE)
  stdout.on('resize', () => {
    // The terminal may have moved or cut what was there.
    shown = []
    stdout.write('\x1b[2J')
    onResize(stdout.columns, stdout.rows)
  })
  return {
    show(lines) {
      if (!isOpen) return
      const written = changes(shown, lines)
      if (written !== '') stdout.write(written)
      shown = lines
    },
    close() {
      if (!isOpen) return
      isOpen = false
      stdout.write(GIVE_BACK)
      stdin.setRawMode(false)
      stdin.pause()
    },
  }
}
