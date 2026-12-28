import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { MARK, MARK_SIGNS, marksOf } from '@shared/api'
import { Terminal } from '@xterm/headless/lib-headless/xterm-headless.mjs'
import { afterAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import * as sdk from '../../../sdk/retro-term.mjs'
import type { Monitor } from '../../../sdk/retro-term.mjs'
import { FakeTmux } from './fake-tmux'
import { LiveApi } from './live-api'
import { LiveTmux, TMUX } from './live-tmux'
import { mark, PlayerTerminal, settle } from './player-terminal'

/** What `connect` gives, as far as marks are concerned. */
class FakeMonitor {
  readonly protocol: number
  readonly told: unknown[] = []
  readonly #closed: (() => void)[] = []

  constructor(protocol = 2) {
    this.protocol = protocol
  }

  tell(method: string, params: unknown): void {
    this.told.push([method, params])
  }

  on(event: string, listener: () => void): () => void {
    if (event === 'close') this.#closed.push(listener)
    return () => undefined
  }

  /** The monitor hangs up. */
  close(): void {
    for (const listener of this.#closed) listener()
  }

  get monitor(): Monitor {
    return this as unknown as Monitor
  }
}

const [COLUMNS, ROWS] = [40, 10]
const frame = (look: string, first: string, last: string, columns = COLUMNS, rows = ROWS): string => `\x1b7\x1b[?6l\x1b[${look}m\x1b[1;1H${first}\x1b[${rows};${columns}H${last}\x1b8`

interface Setup {
  readonly terminal: PlayerTerminal
  readonly monitor: FakeMonitor
  readonly tmux: FakeTmux
  readonly marks: string
  /** What is written to mark the part, and to take the marks away. */
  readonly laid: string
  readonly taken: string
  readonly takeAway: () => void
  /** What the program writes in one go; then a turn passes. */
  readonly draw: (...pieces: (string | Uint8Array)[]) => Promise<void>
}

/** A program with marks. `before` was written by it before that. */
async function marked({ tmux = new FakeTmux(), before = '' } = {}): Promise<Setup> {
  const terminal = new PlayerTerminal(tmux)
  const monitor = new FakeMonitor()
  terminal.stdout.write(before)
  const { screen: { buffer: { active } } } = await shown(before)
  tmux.cursor = { x: active.cursorX, y: active.cursorY }
  const takeAway = mark(monitor.monitor, { env: tmux.env, stdout: terminal.stdout }, terminal.clock)
  if (takeAway === null) throw new Error('There is no place for the light')
  for (let turn = 0; turn < 4; turn += 1) await settle()
  // Nobody can say where the cursor is, so they come a moment later.
  if (tmux.side === 'there') await terminal.clock.pass(550)
  const [[, part] = []] = monitor.told as [string, { readonly marks: string }][]
  const marks = part?.marks ?? ''
  const draw = async (...pieces: (string | Uint8Array)[]): Promise<void> => {
    for (const piece of pieces) terminal.stdout.write(piece)
    await settle()
    await settle()
  }
  return { terminal, monitor, tmux, marks, laid: frame('0;8', ...marksOf(marks)), taken: frame('0', ' ', ' '), takeAway, draw }
}

/** A mark, whatever its digits. */
const LETTER = new RegExp(`${MARK}[${MARK_SIGNS.join('')}]*`, 'gu')

/** The system makes `\\r\\n` of a line feed, also in raw mode as Node sets it. */
const screenOf = (cols = COLUMNS, rows = ROWS, scrollback = 1_000): Terminal => new Terminal({ cols, rows, scrollback, convertEol: true, allowProposedApi: true })
const feed = (screen: Terminal, text: string | Uint8Array): Promise<void> => new Promise((resolve) => { screen.write(text, resolve) })

/** The screen that comes of it, with what has gone beyond its upper edge. */
async function shown(written: string, columns = COLUMNS, rows = ROWS, scrollback = 1_000): Promise<{ readonly screen: Terminal; readonly rows: string[]; readonly found: string[] }> {
  const screen = screenOf(columns, rows, scrollback)
  await feed(screen, written)
  const { active, normal, alternate } = screen.buffer
  const found: string[] = []
  for (const [name, buffer] of [['main', normal], ['alternate', alternate]] as const) {
    for (let row = 0; row < buffer.length; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        if (buffer.getLine(row)?.getCell(column)?.getChars().includes(MARK) === true) found.push(`${name} ${column},${row - buffer.baseY}`)
      }
    }
  }
  return { screen, rows: Array.from({ length: active.length }, (_, row) => (active.getLine(row)?.translateToString() ?? '').replaceAll(LETTER, ' ')), found }
}
const CORNERS = (name: string, columns = COLUMNS, rows = ROWS): string[] => [`${name} 0,0`, `${name} ${columns - 1},${rows - 1}`]

const SIGN = [...Buffer.from('\u0301')]
/** The last letter stands in the last cell. */
const isFull = ({ buffer: { active } }: Terminal): boolean => active.cursorX === COLUMNS && active.cursorY === ROWS - 1

/** Without the columns at the edges: a row that had a mark may have moved since, and a mark takes both halves of a wide letter. */
function inside({ buffer: { active } }: Terminal): string[] {
  return Array.from({ length: active.length }, (_, row) => Array.from({ length: COLUMNS - 4 }, (_cell, column) => active.getLine(row)?.getCell(column + 2)?.getChars().padEnd(1) ?? ' ').join('').trimEnd())
}

describe('REMOTE-46 markPart for programs that use the socket', () => {
  it('does nothing outside of tmux', async () => {
    const terminal = new PlayerTerminal()
    const monitor = new FakeMonitor(1)
    const takeAway = mark(monitor.monitor, { env: { TERM: 'xterm-256color' }, stdout: terminal.stdout }, terminal.clock)
    terminal.stdout.write('text')
    terminal.resize(20, 5)
    await settle()
    takeAway?.()
    expect([takeAway, terminal.written, monitor.told, terminal.clock.ends.size]).toEqual([expect.any(Function), 'text', [], 0])
    expect(Object.hasOwn(terminal.stdout, 'write')).toBe(false)
  })

  it('says null in tmux when the monitor knows nothing of parts, for scenes would lie anywhere', () => {
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    const monitor = new FakeMonitor(1)
    expect(mark(monitor.monitor, { env: tmux.env, stdout: terminal.stdout }, terminal.clock)).toBeNull()
    expect([monitor.told, terminal.written]).toEqual([[], ''])
  })

  it('tells the part at once, and writes the marks in one piece; at the end two blanks', async () => {
    const { terminal, monitor, marks, laid, taken, takeAway } = await marked()
    expect(marks).toMatch(/^[0-9a-f]{16}$/)
    expect(monitor.told).toEqual([['part.set', { marks, cols: COLUMNS, rows: ROWS }]])
    expect(terminal.written).toBe(laid)
    takeAway()
    takeAway()
    await settle()
    expect(terminal.written).toBe(laid + taken)
    terminal.stdout.write('more')
    await settle()
    expect(terminal.written).toBe(`${laid}${taken}more`)
    expect([terminal.clock.ends.size, terminal.stdout.listenerCount('resize'), Object.hasOwn(terminal.stdout, 'write')]).toEqual([0, 0, false])
  })

  it('has the same letters as the app, for each digit', async () => {
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    vi.spyOn(terminal.clock, 'chance').mockReturnValue('0123456789abcdef')
    mark(new FakeMonitor().monitor, { env: tmux.env, stdout: terminal.stdout }, terminal.clock)
    for (let turn = 0; turn < 4; turn += 1) await settle()
    for (const letters of marksOf('0123456789abcdef')) expect(terminal.written).toContain(letters)
    expect(MARK_SIGNS.every((sign) => terminal.written.includes(sign))).toBe(true)
  })

  it('REMOTE-42 writes none where tmux has no letters for them, but tells the part', async () => {
    const { terminal, monitor, takeAway, draw } = await marked({ tmux: Object.assign(new FakeTmux(), { isUtf8: false }) })
    await draw('text')
    terminal.resize(30, 8)
    await settle()
    takeAway()
    expect(terminal.written).toBe('text')
    expect(monitor.told).toMatchObject([['part.set', { cols: 40, rows: 10 }], ['part.set', { cols: 30, rows: 8 }]])
  })

  it('writes none into a file, but tells the part', async () => {
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    const monitor = new FakeMonitor()
    terminal.stdout.isTTY = false
    mark(monitor.monitor, { env: tmux.env, stdout: terminal.stdout }, terminal.clock)
    terminal.stdout.write('text')
    await terminal.clock.pass(500)
    expect([terminal.written, monitor.told]).toMatchObject(['text', [['part.set', { cols: 40, rows: 10 }]]])
  })

  it('writes nothing at all when it is taken away before tmux has answered', async () => {
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    mark(new FakeMonitor().monitor, { env: tmux.env, stdout: terminal.stdout }, terminal.clock)?.()
    await terminal.clock.pass(500)
    expect([terminal.written, terminal.clock.ends.size]).toEqual(['', 0])
  })

  it.each([
    ['when the monitor hangs up', ({ monitor }: Setup) => { monitor.close() }],
    ['when the program ends', ({ terminal }: Setup) => { terminal.clock.end() }],
  ])('takes them away %s', async (_, end) => {
    const setup = await marked()
    end(setup)
    await settle()
    expect(setup.terminal.written).toBe(setup.laid + setup.taken)
    expect((await shown(setup.terminal.written)).found).toEqual([])
  })
})

describe('REMOTE-42 the marks stay where they are, whatever the program writes', () => {
  it('puts them behind the last thing of a turn, once, and changes nothing of what the program writes', async () => {
    const { terminal, laid, draw } = await marked()
    await draw('\x1b[2J', '\x1b[1;1Hone', Buffer.from('zażółć'), new Uint8Array([0x21]))
    expect(terminal.written).toBe(`${laid}\x1b[2J\x1b[1;1Honezażółć!${laid}`)
    expect((await shown(terminal.written)).found).toEqual(CORNERS('main'))
  })

  it('hands on the answer and the callback of write', async () => {
    const { terminal } = await marked()
    const done = vi.fn()
    expect(terminal.stdout.write('one', done)).toBe(true)
    expect(terminal.stdout.write('74776f', 'hex', done)).toBe(true)
    await settle()
    expect([terminal.written.includes('onetwo'), done.mock.calls.length]).toEqual([true, 2])
  })

  it.each([
    ['a line feed', '\r\n'], ['a vertical tab', '\v'], ['a form feed', '\f'], ['ESC D', '\x1bD'], ['ESC E', '\x1bE'], ['ESC M', '\x1bM'], ['CSI S', '\x1b[2S'], ['CSI T', '\x1b[T'],
    ['CSI L', '\x1b[3L'], ['CSI M', '\x1b[M'], ['CSI @', '\x1b[2@'], ['CSI P', '\x1b[P'],
  ])('takes them away in front of %s, which may carry them off, and none is anywhere else', async (_, moving) => {
    for (const place of ['\x1b[1;1H', `\x1b[${ROWS};1H`]) {
      const { terminal, laid, taken, draw } = await marked({ before: `${place}text${place}` })
      await draw(moving)
      expect(terminal.written).toBe(`${`${place}text${place}`}${laid}${taken}${moving}${laid}`)
      expect((await shown(terminal.written)).found).toEqual(CORNERS('main'))
    }
  })

  it('leaves none in the history when text goes over the edge of the last row without a line feed', async () => {
    const { terminal, draw, takeAway } = await marked({ before: `\x1b[${ROWS};1H` })
    for (let word = 0; word < 60; word += 1) await draw(`word ${word} `)
    expect((await shown(terminal.written)).found).toEqual(CORNERS('main'))
    takeAway()
    expect((await shown(terminal.written)).found).toEqual([])
  })

  it('loses no letter of a text that is written one by one, over the edge of many rows', async () => {
    const text = Array.from({ length: 700 }, (_, index) => String.fromCharCode(97 + (index % 26))).join('')
    const { terminal, draw } = await marked()
    await draw('\r\n')
    for (const letter of text) await draw(letter)
    const { rows, found } = await shown(terminal.written)
    // Only the first letter of a row that went over the upper edge had to make way for a mark.
    const written = rows.slice(1).join('').trimEnd()
    expect(written).toHaveLength(text.length)
    expect([...written].filter((letter, index) => letter !== text[index] && !(letter === ' ' && index % COLUMNS === 0))).toEqual([])
    expect(found).toEqual(CORNERS('main'))
  })

  it.each([['ESC 7', '\x1b7', '\x1b8'], ['CSI s', '\x1b[s', '\x1b[u']])('leaves the cursor to a program that has saved it with %s, until that takes it back', async (_, save, restore) => {
    const { terminal, laid, taken, draw } = await marked()
    await draw(`\x1b[3;5H${save}\x1b[5;1Hstatus`)
    // They have gone in front of it, for later it would be too late.
    expect(terminal.written).toBe(`${laid}${taken}\x1b[3;5H${save}\x1b[5;1Hstatus`)
    await draw('\r\nmore')
    await terminal.clock.pass(400)
    expect(terminal.written.endsWith('more')).toBe(true)
    await draw(`${restore}here`)
    // The blanks came before it was saved, so nothing has to be put back.
    expect(terminal.written.endsWith(`${restore}here${laid}`)).toBe(true)
    expect((await shown(terminal.written)).rows[2]).toBe('    here'.padEnd(COLUMNS))
  })

  it.each([
    ['ESC 7 and ESC 8', '\x1b7', '\x1b8'], ['CSI s and CSI u', '\x1b[s', '\x1b[u'],
  ])('a program that saves it once with %s goes back there as often as it likes, for tmux keeps one place only and the marks need it, too', async (_, save, restore) => {
    const { terminal, draw } = await marked()
    await draw(`\x1b[4;4H${save}`)
    // The last ones have their marks taken away before, and more rows than there are.
    for (const text of ['one', 'two', 'six\x1b[K', 'ten\r\nbelow', 'end']) await draw(restore + text)
    const { rows, found, screen } = await shown(terminal.written)
    expect(rows.map((row) => row.trimEnd()).filter((row) => row !== '')).toEqual(['   end', 'below'])
    expect([screen.buffer.active.cursorX, screen.buffer.active.cursorY, found]).toEqual([6, 3, CORNERS('main')])
  })

  it('it is there also for a program that keeps the cursor for itself so long that the marks do not wait for it', async () => {
    const { terminal, laid, draw } = await marked()
    await draw('\x1b[4;4H\x1b7\x1b[7;1Hfar away')
    await terminal.clock.pass(3_100)
    expect(terminal.written.split(laid)).toHaveLength(3)
    await draw('\x1b8here')
    const { rows } = await shown(terminal.written)
    expect([rows[3]?.trimEnd(), rows[6]?.trimEnd()]).toEqual(['   here', 'far away'])
  })

  it('waits for that no longer than three seconds, and only once for a program that saves it again and again and never takes it back', async () => {
    const { terminal, laid, draw } = await marked()
    await draw('\x1b[2;1H\x1b7')
    await terminal.clock.pass(2_900)
    expect(terminal.written.endsWith('\x1b7')).toBe(true)
    await terminal.clock.pass(100)
    expect(terminal.written.endsWith(laid)).toBe(true)
    for (let count = 0; count < 5; count += 1) {
      await draw(`\x1b[2;1Hframe ${count}\x1b7`)
      expect(terminal.written.endsWith(laid)).toBe(true)
    }
    // Once it has taken it back it may expect as much again.
    await draw('\x1b8')
    await draw('\x1b7')
    expect(terminal.written.endsWith('\x1b7')).toBe(true)
  })

  it.each([
    // The row is full behind each of them, and the next letter belongs into the one below.
    ['Tab', '\x1b[3;1H\t', 'x'.repeat(COLUMNS - 8)], ['ESC M', '\x1b[4;11H\x1bM', 'x'.repeat(COLUMNS - 10)], ['the other screen', '\x1b[3;11H\x1b[?1049h', 'x'.repeat(COLUMNS - 10)],
    ['wide letters', '\x1b[3;1H', '漢'.repeat(COLUMNS / 2)], ['emoji', '\x1b[3;1H', '🙂'.repeat(COLUMNS / 2)], ['signs on top of letters', '\x1b[3;1H', 'e\u0301'.repeat(COLUMNS)],
    ['a letter whose width nobody knows', '\x1b[3;1H', `${'x'.repeat(COLUMNS - 2)}👍\u{1f3fd}`],
  ])('loses no letter of a full row that began with %s', async (_, start, text) => {
    const { terminal, draw } = await marked()
    await draw(start)
    await draw(text)
    const full = terminal.written
    await terminal.clock.pass(400)
    // Nothing of ours stands behind the last cell.
    expect(terminal.written).toBe(full)
    expect(full.endsWith(text)).toBe(true)
    await draw('next')
    const alone = screenOf()
    await feed(alone, `${start}${text}next`)
    expect(inside((await shown(terminal.written)).screen)).toEqual(inside(alone))
  })

  it('has its marks at once where tmux says where the cursor is; where nobody can, once the program has said it, or after 500 ms', async () => {
    const there = (): PlayerTerminal => {
      const terminal = new PlayerTerminal(new FakeTmux('there'))
      mark(new FakeMonitor().monitor, { env: { TERM: 'tmux-256color' }, stdout: terminal.stdout }, terminal.clock)
      return terminal
    }
    const quiet = there()
    await quiet.clock.pass(450)
    expect(quiet.written).toBe('')
    await quiet.clock.pass(150)
    expect(quiet.written).toContain(MARK)
    const busy = there()
    busy.stdout.write('\x1b[2;2H')
    await busy.clock.pass(50)
    expect(busy.written).toContain(MARK)
    expect((await marked()).terminal.written).toContain(MARK)
  })

  it('does not take them away for a page that is written place by place', async () => {
    const { terminal, laid, draw } = await marked()
    await draw('\x1b[3;1Hthree\x1b[4;1Hfour')
    expect(terminal.written).toBe(`${laid}\x1b[3;1Hthree\x1b[4;1Hfour${laid}`)
  })

  it('never stands in the middle of a sequence or of a letter', async () => {
    const pieces = ['\x1b', '[3', '1mred', '\x1b]0;ti', 'tle\n', '\x07', '\x1bPq\x1b', '\x1b\n', '\x1b\\', Buffer.from('ż').subarray(0, 1), Buffer.from('ż').subarray(1), '\x1b(', 'B', 'end']
    const { terminal, laid, taken, draw } = await marked()
    for (const piece of pieces) await draw(piece)
    const text = terminal.written.replaceAll(laid, '|').replaceAll(taken, '-')
    expect(text).toBe('|-\x1b[31mred|-\x1b]0;title\n\x07|-\x1bPq\x1b\x1b\n\x1b\\|-ż|-\x1b(B|end|')
  })

  it('makes no difference to the rest of the screen, in 150 programs by chance, cut anywhere', async () => {
    const parts = [
      'text', 'ż', '🙂', '\r\n', '\n', '\x1b[H', '\x1b[2J', '\x1b[5;10H', `\x1b[${ROWS};${COLUMNS - 3}Hedge`, '\x1b[1;1Hfirst', '\x1b[31m', '\x1b[0m', '\x1bM', '\x1b[2L\r', '\x1b[M\r', '\x1b[2;5r', '\x1b[r',
      '\x1b[2J\x1b[Hpage', '\x1b[Htop\x1b[K\r\nend\x1b[J', `\x1b[${ROWS}H\x1b[2Jlast row`, '\x1b7', '\x1b8', '\x1b[s', '\x1b[u', '\x1b7', '漢字', 'e\u0301', '\x1b]0;title\x07', '\x1b]8;;http://a\x1b\\', '\x1b[?25l', '\x1b[3;5Hx', '\x1b[K', '\x1b[?1049h', '\x1b[?1049l', '\x1b(B', '\t',
    ]
    for (let seed = 1; seed <= 150; seed += 1) {
      let state = seed
      const next = (below: number): number => {
        state = (state * 48_271) % 2_147_483_647
        return state % below
      }
      // Whoever leaves the other screen has been there, and whoever takes the cursor back has saved it, on the same screen.
      let isThere = false
      let hasSaved = false
      const some = Array.from({ length: 5 + next(25) }, () => parts[next(parts.length)] ?? '').filter((part) => {
        // As often as it likes.
        if (['\x1b8', '\x1b[u'].includes(part)) return hasSaved
        if (['\x1b7', '\x1b[s'].includes(part)) hasSaved = true
        if (hasSaved && part.includes('1049')) return false
        const isLeaving = part.endsWith('1049l')
        const isKept = isThere || !isLeaving
        isThere = (isThere && !isLeaving) || part.endsWith('1049h')
        return isKept
      })
      const bytes = Buffer.from(`${some.join('')}\x1b[2;2H`)
      const { terminal, draw, takeAway, marks } = await marked()
      // With a history this terminal moves a place that was saved along with the text, and tmux does not.
      const hasPlace = some.some((part) => ['\x1b8', '\x1b[u'].includes(part))
      const alone = screenOf(COLUMNS, ROWS, hasPlace ? 0 : 1_000)
      for (let at = 0; at < bytes.length;) {
        let end = Math.min(bytes.length, at + 1 + next(24))
        await feed(alone, bytes.subarray(at, end))
        // Two things would look different here. A page that is full to its last cell, and then a text that goes on behind that.
        // And a letter whose sign comes only after our marks: tmux puts it there all the same, but this screen does not.
        while (end < bytes.length && (isFull(alone) || SIGN.includes(bytes[end] ?? 0))) {
          await feed(alone, bytes.subarray(end, end + 1))
          end += 1
        }
        await draw(bytes.subarray(at, end))
        at = end
      }
      const during = await shown(terminal.written, COLUMNS, ROWS, hasPlace ? 0 : 1_000)
      const isAlternate = alone.buffer.active.type === 'alternate'
      const hint = `seed ${seed}: ${JSON.stringify(bytes.toString())}`
      expect(inside(during.screen), hint).toEqual(inside(alone))
      expect([during.screen.buffer.active.cursorX, during.screen.buffer.active.cursorY], hint).toEqual([alone.buffer.active.cursorX, alone.buffer.active.cursorY])
      // Both or none, and never one anywhere else.
      const { found } = await shown(terminal.written)
      if (found.length > 0) expect(found, hint).toEqual(CORNERS(isAlternate ? 'alternate' : 'main'))
      takeAway()
      expect((await shown(terminal.written)).found, hint).toEqual([])
      expect(marks).not.toBe('')
    }
  }, 60_000)
})

describe.skipIf(TMUX === undefined)('REMOTE-42 where the cursor is', () => {
  interface Watch { readonly cursor: { readonly row: number | null; readonly column: number | null }; read(text: string): unknown; learn(isAlternate: boolean, cursor: { readonly row: number; readonly column: number }): void }
  const { OutputWatch } = sdk as unknown as { readonly OutputWatch: new (stdout: { readonly columns: number; readonly rows: number }) => Watch }

  it('is what a real tmux says, wherever we claim to know it, also behind the last cell of a row', async () => {
    const tmux = new LiveTmux({ conf: 'set -g status off\nset -g window-size manual\n' })
    onTestFinished(() => { tmux.stop() })
    await tmux.ready()
    tmux.run('resize-window', '-t', '%0', '-x', String(COLUMNS), '-y', String(ROWS))
    const ways = [
      '', '\x1b[L', '\x1b[M', '\x1bM', '\x1bD', '\x1bE', '\r\n', '\v', '\r', '\x1b[A', '\x1b[2B', '\x1b[3C', '\x1b[D', '\x1b[7d', '\b', '\t', '\x1b[P', '\x1b[@', '\x1b[X', '\x1b[K', '\x1b[S', '\x1b[T', '\x1b[2;8r', '\x1b[2;8r\x1b[r', '\x1b[?6h',
      '\x1b[?1049h', '\x1b[?47h\x1b[2;2H\x1b[?47l', '\x1b[?1049h\x1b[2;2H\x1b[?1049l', '\x1b7\x1b[2;2H\x1b8', '\x1b[s\x1b[H\x1b[u', '\x1bc', '\x1b[2E', '\x1b[2F', '\x1b[5G', '\x1b[>1u', '\x1b[2 q', '\x1b[?2004h', '\x1b[1;31m', '漢🙂⌚', 'e\u0301', '♠─…①', '\x1b]0;title\x07x',
    ]
    for (const [index, start] of [`\x1b[5;11Hx`, `\x1b[5;11H${'x'.repeat(COLUMNS - 10)}`].entries()) {
      for (const way of ways) {
        // The terminal of a Node program makes `\\r\\n` of a line feed, and this one does not. The letter behind it shows whether the next one goes into the next row.
        for (const text of [start + way, `${start}${way}z`]) {
          writeFileSync(join(tmux.folder, 'text'), text)
          tmux.run('respawn-pane', '-k', '-t', '%0', 'stty raw; cat text; tmux wait-for -S done; sleep 100')
          tmux.run('wait-for', 'done')
          const watch = new OutputWatch({ columns: COLUMNS, rows: ROWS })
          watch.learn(false, { row: 1, column: 0 })
          watch.read(text)
          const [x, y] = tmux.run('display-message', '-p', '-t', '%0', '#{cursor_x} #{cursor_y}').split(' ').map(Number)
          const { row, column } = watch.cursor
          expect({ index, text, column }).toEqual({ index, text, column: x })
          if (row !== null) expect({ index, text, row }).toEqual({ index, text, row: (y ?? 0) + 1 })
        }
      }
    }
  }, 60_000)
})

describe('REMOTE-42 a whole page in one write takes both marks away, and a busy computer may stop the program right behind it', () => {
  const lines = (end: string): string => Array.from({ length: ROWS }, (_, row) => `${row}`.padEnd(COLUMNS, '.') + (row < ROWS - 1 ? end : '')).join('')
  const PAGES: readonly (readonly [string, string])[] = [
    ['draws row by row, to the last cell', Array.from({ length: ROWS }, (_, row) => `\x1b[${row + 1};1H${'x'.repeat(COLUMNS)}`).join('')],
    ['clears the screen and prints a few letters', '\x1b[2J\x1b[3;5Hhello'],
    ['goes to the first cell and clears the rest of each row and of the screen', '\x1b[Hone\x1b[K\r\ntwo\x1b[K\r\n\x1b[J'],
    ['fills all rows one after the other', `\x1b[H${lines('')}`],
    ['goes to the other screen for it', '\x1b[?1049h\x1b[Hhello'],
    ['starts the terminal over', '\x1bchello'],
  ]
  /** What is written in one go. */
  const pieces = ({ terminal }: Setup): string[] => {
    const found: string[] = []
    terminal.stdout.on('data', (piece: Buffer) => { found.push(piece.toString()) })
    return found
  }

  it.each(PAGES)('so they come back with that very write when it %s, and not once more', async (_, page) => {
    const setup = await marked()
    const written = pieces(setup)
    await setup.draw(page)
    expect(written.map((piece) => piece.replace(setup.taken, ''))).toEqual([page + setup.laid])
    const { found } = await shown(setup.terminal.written)
    expect(found).toEqual(CORNERS(page.includes('1049') ? 'alternate' : 'main'))
  })

  it('also in bytes; the answer and the callback of write stay as they are', async () => {
    const setup = await marked()
    const written = pieces(setup)
    const done = vi.fn()
    const [, [, page]] = PAGES as [(typeof PAGES)[0], (typeof PAGES)[0]]
    expect(setup.terminal.stdout.write(new Uint8Array(Buffer.from(page)), done)).toBe(true)
    expect(setup.terminal.stdout.write(page, 'utf8', done)).toBe(true)
    await settle()
    expect(written).toEqual([page + setup.laid, page + setup.laid])
    expect(done).toHaveBeenCalledTimes(2)
  })

  it('behind text in another encoding they come a moment later, as behind everything else', async () => {
    const setup = await marked()
    const written = pieces(setup)
    setup.terminal.stdout.write('\x1b[2J\x1b[Hl\xf3d', 'latin1')
    await settle()
    expect(Buffer.from(written.join('')).toString()).toContain(setup.laid)
    expect(written).toHaveLength(2)
  })

  it.each([['ESC 7', '\x1b7', '\x1b8'], ['CSI s', '\x1b[s', '\x1b[u']])('a place that the program has saved with %s in the same turn is still there for it', async (_, save, restore) => {
    const { terminal, draw } = await marked()
    await draw(`\x1b[4;4H${save}`, restore, '\x1b[2J\x1b[H\x1b[9;1Hpage', `${restore}one`)
    const { rows, found } = await shown(terminal.written)
    expect([rows[3]?.trimEnd(), rows[8]?.trimEnd(), found]).toEqual(['   one', 'page', CORNERS('main')])
  })

  it.each([
    ['clears the screen and prints nothing yet', '\x1b[2J'], ['prints into some rows only', '\x1b[3;1Hthree\x1b[4;1Hfour'], ['leaves one of the marks', '\x1b[Htop'],
  ])('but not with a write that %s: then once, at the end of the turn', async (_, text) => {
    const setup = await marked()
    const written = pieces(setup)
    await setup.draw(text, '\x1b[5;5Hmore')
    expect(written).toEqual([text, '\x1b[5;5Hmore', setup.laid])
  })

  it.each([['keeps the cursor for itself', '\x1b[2J\x1b[Hpage\x1b7'], ['ends in the middle of a sequence', '\x1b[2J\x1b[Hpage\x1b[3']])('nor while the program %s', async (_, page) => {
    const setup = await marked()
    const written = pieces(setup)
    await setup.draw(page)
    expect(written.join('').replace(setup.taken, '')).toBe(page)
  })

  it('and what comes behind the page in the same turn has them behind it as well', async () => {
    const setup = await marked()
    const [, [, page]] = PAGES as [(typeof PAGES)[0], (typeof PAGES)[0]]
    const written = pieces(setup)
    await setup.draw(page, '\x1b[1;1Hx')
    expect(written).toEqual([page + setup.laid, '\x1b[1;1Hx', setup.laid])
  })
})

describe('REMOTE-42 the two screens of a terminal', () => {
  it('leaves the main screen alone when the program goes back to it, as at the end of a game', async () => {
    const { terminal, taken, takeAway, draw } = await marked({ tmux: Object.assign(new FakeTmux(), { isAlternate: true }), before: 'shell\x1b[?1049h' })
    await draw('\x1b[2;2Hgame')
    expect((await shown(terminal.written)).found).toEqual(CORNERS('alternate'))
    const before = terminal.written
    await draw('\x1b[0m\x1b[?25h\x1b[?1049l')
    takeAway()
    await settle()
    expect(terminal.written).toBe(`${before}\x1b[0m\x1b[?25h\x1b[?1049l`)
    expect(terminal.written).not.toContain(taken)
    expect((await shown(terminal.written)).rows[0]?.startsWith('shell')).toBe(true)
  })

  it.each(['1049', '1047', '47'])('takes them from the main screen when the program goes to the other one with %s, and puts them there', async (mode) => {
    const { terminal, draw, takeAway } = await marked()
    await draw(`\x1b[?${mode}h`)
    const { found } = await shown(terminal.written)
    expect(found).toEqual(CORNERS('alternate'))
    await draw(`\x1b[?25;${mode}l`)
    // It had them there before, so it is a program of the main screen.
    expect((await shown(terminal.written)).found.filter((place) => place.startsWith('main'))).toEqual(CORNERS('main'))
    takeAway()
    expect((await shown(terminal.written)).found.filter((place) => place.startsWith('main'))).toEqual([])
  })

  it('nobody can be asked on which one a program is, on the other side of ssh: whoever leaves the other screen was on it', async () => {
    const { terminal, draw, takeAway } = await marked({ tmux: new FakeTmux('there'), before: 'shell\x1b[?1049h' })
    await draw('game')
    await draw('\x1b[?1049l')
    const { written } = terminal
    takeAway()
    await settle()
    expect(terminal.written).toBe(written)
    expect((await shown(written)).rows[0]?.startsWith('shell')).toBe(true)
  })

  it('puts them there again also when they had just been taken away for a line feed as the program went to the other one', async () => {
    const { terminal, draw } = await marked()
    await draw('text\r\n', '\x1b[?1049h\x1b[Hgame')
    expect((await shown(terminal.written)).found).toEqual(CORNERS('alternate'))
    await draw('\x1b[?1049l')
    await draw('back')
    expect((await shown(terminal.written)).found).toEqual(CORNERS('main'))
  })

  it('puts them there again when the program comes back to it, as after Ctrl+Z', async () => {
    const { terminal, draw } = await marked({ tmux: Object.assign(new FakeTmux(), { isAlternate: true }), before: '\x1b[?1049h' })
    await draw('\x1b[?1049l')
    await draw('on the main screen\r\n')
    expect((await shown(terminal.written)).found).toEqual([])
    await draw('\x1b[?1049h\x1b[2Jgame')
    expect((await shown(terminal.written)).found).toEqual(CORNERS('alternate'))
  })
})

describe('REMOTE-42 another size', () => {
  const partsOf = ({ told }: FakeMonitor): { readonly marks: string; readonly cols: number; readonly rows: number }[] =>
    (told as [string, { readonly marks: string; readonly cols: number; readonly rows: number }][]).map(([, part]) => part)
  const marksFor = (monitor: FakeMonitor, columns: number, rows: number): string => frame('0;8', ...marksOf(partsOf(monitor).at(-1)?.marks ?? ''), columns, rows)
  /** Where a mark of any digits stands in what tmux says of the pane. */
  const [OLD] = marksOf('0123456789abcdef')
  const SETTLED = '\x1b7\x1b[?6h\x1b[?6l\x1b8'

  it('is told at once, with new marks; the old last one goes before the program draws, and the new ones come behind it', async () => {
    const { terminal, monitor, laid, marks } = await marked({ tmux: Object.assign(new FakeTmux(), { isAlternate: true }) })
    const page = '\x1b[10;38Hpage'
    terminal.stdout.on('resize', () => { terminal.stdout.write(page) })
    terminal.resize(60, 12)
    expect(partsOf(monitor).slice(1)).toMatchObject([{ cols: 60, rows: 12 }])
    expect(partsOf(monitor)[1]?.marks).not.toBe(marks)
    await settle()
    await settle()
    expect(terminal.written).toBe(`${laid}\x1b7\x1b[?6l\x1b[0m\x1b[10;40H \x1b8${page}${marksFor(monitor, 60, 12)}`)
    const { rows } = await shown(terminal.written, 60, 12)
    expect(rows[9]?.slice(37, 41)).toBe('page')
  })

  it('has nothing to take away on the other screen when the old place has gone, and puts them there also when the program draws nothing', async () => {
    const { terminal, laid, monitor } = await marked({ tmux: Object.assign(new FakeTmux(), { isAlternate: true }) })
    terminal.resize(30, 12)
    await settle()
    await settle()
    expect(terminal.written).toBe(laid + marksFor(monitor, 30, 12))
    terminal.stdout.emit('resize')
    expect(monitor.told).toHaveLength(2)
  })

  it('on the main screen tmux says where the old ones are, and only what is certain is taken away', async () => {
    const { terminal, laid, monitor, tmux } = await marked()
    // Nobody knows how wide the letters of the third row are.
    tmux.text = [`${OLD}ow 1`, `row 2 │ ż${OLD} x${OLD}`, `漢字${OLD}`, '', `   ${OLD}`].map((row) => `${row}\n`).join('')
    terminal.resize(39, 10)
    await settle()
    await settle()
    expect(terminal.written).toBe(`${laid}${SETTLED}\x1b7\x1b[?6l\x1b[0m\x1b[1;1H \x1b[2;10H \x1b[2;13H \x1b[5;4H \x1b8${marksFor(monitor, 39, 10)}`)
  })

  it('does not wait long for a tmux that does not answer, and then they stay', async () => {
    const { terminal, laid, monitor, tmux } = await marked()
    tmux.isStuck = true
    const before = terminal.clock.now()
    terminal.resize(39, 10)
    expect(terminal.clock.now() - before).toBe(500)
    await settle()
    await settle()
    expect(terminal.written).toBe(`${laid}${SETTLED}${marksFor(monitor, 39, 10)}`)
  })

  it('on the side of the player nobody can be asked: only a pane that gets wider has its old mark where it was, on either screen', async () => {
    for (const [columns, rows, isKnown] of [[50, 10, true], [30, 10, false], [40, 12, false], [50, 12, false], [30, 8, false]] as const) {
      const { terminal, laid, monitor } = await marked({ tmux: new FakeTmux('there') })
      terminal.resize(columns, rows)
      await settle()
      await settle()
      const cleared = isKnown ? '\x1b7\x1b[?6l\x1b[0m\x1b[10;40H \x1b8' : ''
      expect(terminal.written, `${columns} by ${rows}`).toBe(`${laid}${cleared}${marksFor(monitor, columns, rows)}`)
    }
  })
})

describe('REMOTE-42 a program that saves a place once and goes back there again and again', () => {
  /** What stands there without the client, and with it. tmux keeps the place where it is, and this terminal does so without a history. */
  const both = async (...pieces: (string | Uint8Array)[]) => {
    const setup = await marked()
    const alone = screenOf(COLUMNS, ROWS, 0)
    for (const piece of pieces) {
      await feed(alone, piece)
      await setup.draw(piece)
    }
    const { screen } = await shown(setup.terminal.written, COLUMNS, ROWS, 0)
    const read = (one: Terminal) => ({ rows: inside(one), cursor: [one.buffer.active.cursorX, one.buffer.active.cursorY] })
    return { ...setup, alone: read(alone), beside: read(screen) }
  }
  const ONCE = '\x1b[4;4H\x1b7\x1b8'

  it.each<readonly [string, readonly (string | Uint8Array)[]]>([
    ['with every write', [ONCE, '\x1b8one', '\x1b8two', '\x1b8six']],
    ['more than once in one write', [ONCE, 'text', '\x1b8one\x1b[6;1Hx\x1b8two']],
    ['and saves another one behind that', [ONCE, 'text', '\x1b8one\x1b[6;6H\x1b7', '\x1b[1;5Hx', '\x1b8two']],
    ['in bytes, behind letters of more than one', [ONCE, 'text', Buffer.from('zażółć 漢\x1b8one'), new Uint8Array(Buffer.from('ż\x1b8two'))]],
    ['behind a letter that has only begun in the write before', [ONCE, 'text', Buffer.from('ż').subarray(0, 1), Buffer.concat([Buffer.from('ż').subarray(1), Buffer.from('é\x1b8one')])]],
    ['also when its sequence is cut in two', [ONCE, 'text', 'more\x1b', '8one', '\x1b[3;3H\x1b', '[u', 'two\x1b[', 'usix']],
    ['behind a line feed, for which the marks are taken away in front of the write', [ONCE, 'text', '\r\nmore\x1b8one', '\x1b8two\r\nbelow']],
    ['behind a whole page', [ONCE, 'text', '\x1b[2J\x1b[H\x1b[9;3Hpage\x1b8one', '\x1b8two']],
    ['with rows that do not scroll', [ONCE, '\x1b[2;5r', '\x1b8one', '\x1b[3;1Hx', '\x1b8two\x1b[r']],
  ])('finds it %s', async (_, pieces) => {
    const { alone, beside } = await both(...pieces)
    expect(beside).toEqual(alone)
  })

  it.each<readonly [string, readonly string[]]>([
    ['the program goes to the other screen twice and back once', ['\x1b[6;1Hmain', '\x1b[?1049h', '\x1b[2;2Hgame', '\x1b[?1049h', '\x1b[?1049l', 'more']],
    ['rows are cut off at the edge', ['\x1b[?7l', `\x1b[2;1H${'x'.repeat(COLUMNS + 5)}`, '\r\nsecond']],
    ['the terminal takes a letter for as wide as we do not', ['\x1b[2;1H🙂🙂', 'text']],
  ])('and nothing else of it is ever moved, though nobody here knows where the cursor is: %s', async (_, pieces) => {
    const { alone, beside } = await both(ONCE, ...pieces)
    expect(beside).toEqual(alone)
  })

  it('nor when something else has written into the same terminal: a message, or a program of its own', async () => {
    const { terminal, draw } = await marked()
    await draw(ONCE, '\x1b[H', 'start\r\n')
    PassThrough.prototype.write.call(terminal.stdout, 'WARNING one\r\n', 'utf8')
    await draw('next line')
    const { rows } = await shown(terminal.written)
    expect(rows.slice(0, 3).map((row) => row.trim().slice(-11))).toEqual(['tart', 'WARNING one', 'next line'])
  })

  it('has it back once more when the marks are gone for good, and then its own write', async () => {
    const { terminal, takeAway, draw } = await marked()
    await draw(ONCE, 'text')
    takeAway()
    const before = terminal.written.length
    await draw('\x1b[9;1Hstill there', '\x1b8one', '\x1b8two')
    expect(terminal.written.slice(before)).toBe('\x1b[9;1Hstill there\x1b[4;4H\x1b7\x1b8one\x1b8two')
    expect(Object.hasOwn(terminal.stdout, 'write')).toBe(false)
  })

  it('adds nothing where the place is there still, and where nobody could say which one it was', async () => {
    const { terminal, laid, draw } = await marked()
    await draw('\x1b[4;4H\x1b7one\x1b8two')
    await draw('\x1b[2;5r\n\x1b7', '\x1b8x\x1b[r')
    await draw('\x1b8y')
    expect(terminal.written.replaceAll(laid, '')).not.toContain('H\x1b7\x1b8')
  })
})

describe('REMOTE-31 the terminal has gone', () => {
  const api = new LiveApi()
  afterAll(() => { api.stop() })

  it.each([[true, false], [false, true]])('and nothing of ours is written there any more, also over the socket. Raw keyboard: %s, so blanks at the end: %s', async (isRaw, hasBlanks) => {
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    terminal.stdin.isRaw = isRaw
    const following = terminal.follow({ env: { ...tmux.env, ...api.shell().env } })
    await vi.waitFor(() => { expect(terminal.written).toContain(MARK) })
    const before = terminal.written
    // Without a raw keyboard it may have been Ctrl+D, and the terminal is still there.
    terminal.stdin.end()
    await terminal.clock.pass(100)
    await following.close()
    await terminal.clock.pass(100)
    expect(terminal.written !== before).toBe(hasBlanks)
  })
})

describe('REMOTE-46 somebody else writes through the same stream', () => {
  it('who has put a write of their own there before gets everything, and has it back afterwards', async () => {
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    const own = terminal.stdout.write.bind(terminal.stdout)
    const passed: unknown[] = []
    const theirs = ((chunk: string) => {
      passed.push(chunk)
      return own(chunk)
    }) as typeof terminal.stdout.write
    Object.assign(terminal.stdout, { write: theirs })
    const takeAway = mark(new FakeMonitor().monitor, { env: tmux.env, stdout: terminal.stdout }, terminal.clock)
    for (let turn = 0; turn < 4; turn += 1) await settle()
    terminal.stdout.write('text')
    await settle()
    takeAway?.()
    // Marks, the text, marks, and blanks.
    expect(passed).toHaveLength(4)
    expect(terminal.stdout).toHaveProperty('write', theirs)
  })

  it('who has put one there after us keeps it, and ours only passes on', async () => {
    const { terminal, takeAway, draw } = await marked()
    const ours = terminal.stdout.write.bind(terminal.stdout)
    const theirs = ((chunk: string) => ours(chunk.toUpperCase())) as typeof terminal.stdout.write
    Object.assign(terminal.stdout, { write: theirs })
    takeAway()
    const { written } = terminal
    await draw('text\r\n')
    expect(terminal.stdout).toHaveProperty('write', theirs)
    expect(terminal.written).toBe(`${written}TEXT\r\n`)
  })
})
