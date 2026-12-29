import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { createGame } from '../game.mjs'
import { changes, openTerminal } from './terminal.mjs'
import { quiet, ship } from '../testing/worlds.mjs'
import { draw } from './draw.mjs'
import { SILENT } from '../radio/radio.mjs'
import { sweep } from '../harbour/world.mjs'

// Whole watches are played here; on a busy machine that takes a while.
vi.setConfig({ testTimeout: 60_000 })

/** Each code that the game writes, for instance `1;20H` or `7m`, and the text after it. */
const codes = (bytes) => bytes.split('\x1b[').slice(1).map((part) => /^([\d;]*[A-Za-z])(.*)$/s.exec(part).slice(1))

const line = (text, look = ' '.repeat(text.length)) => ({ text, look })

/** What a terminal shows after these bytes, given what it showed before. Knows only what the game uses. */
function applied(rows, bytes) {
  const cells = rows.map(({ text, look }) => [...text].map((letter, index) => [letter, look[index]]))
  let [row, column, look] = [0, 0, ' ']
  for (const [code, text] of codes(bytes)) {
    if (code.endsWith('H')) [row, column] = code.slice(0, -1).split(';').map((value) => value - 1)
    else look = { '0m': ' ', '1m': 'b', '7m': 'i' }[code]
    for (const letter of text) {
      cells[row][column] = [letter, look]
      column += 1
    }
  }
  return cells.map((letters) => ({ text: letters.map(([letter]) => letter).join(''), look: letters.map(([, one]) => one).join('') }))
}

function fakeTerminal() {
  const stdin = Object.assign(new PassThrough(), { isRaw: false, setRawMode(on) { this.isRaw = on } })
  const stdout = Object.assign(new EventEmitter(), { columns: 80, rows: 24, written: '', write(text) { this.written += text } })
  return { stdin, stdout }
}

describe('SW-32 only what has changed is written', () => {
  it('writes nothing for the same page, and the letters that differ for another', () => {
    const page = [line('HANDLED 9'), line('K 270')]
    expect(changes(page, page)).toBe('')
    expect(changes(page, [line('HANDLED 8'), line('K 270')])).toBe('\x1b[1;9H8')
    expect(changes(page, [line('HANDLED 9'), line('K 270', 'i    ')])).toBe('\x1b[2;1H\x1b[7mK\x1b[0m')
  })

  it('makes one page of the other, whatever they are', () => {
    const game = createGame({ seeds: () => 7, columns: 80, rows: 24 })
    let before = draw(game.view())
    game.press({ name: 'return' })
    for (let index = 0; index < 130; index += 1) {
      if (index % 9 === 0) game.press({ name: 'tab' })
      if (index % 13 === 0) game.press({ name: 'right' })
      game.pass(4000)
      const after = draw(game.view())
      expect(applied(before, changes(before, after))).toEqual(after)
      before = after
    }
  })

  it('writes the clock and nothing else for a sweep in which nothing moves', () => {
    const still = quiet([ship('K', { x: 3, y: 6, speed: 0 }), ship('M', { x: -5, y: 2, speed: 0 })], { sweep: 71 })
    const page = (world) => draw({ world, radio: SILENT, pending: {}, selected: 'K', typed: 'K 2', note: null, calm: false, cover: null, columns: 80, rows: 24 })
    const written = changes(page(still), page(sweep(still).world))
    // 02:11 and LEFT 0:49 become 02:12 and LEFT 0:48.
    expect(written.replaceAll('\x1b[1m', '').replaceAll('\x1b[0m', '')).toBe('\x1b[1;20H2\x1b[1;32H8')
  })
})

describe('SW-31 the bytes', () => {
  it('has bold and inverse only, no colours', () => {
    const game = createGame({ seeds: () => 5, columns: 80, rows: 24 })
    let [before, bytes] = [draw(game.view()), '']
    game.press({ name: 'return' })
    game.press({ name: 'tab' })
    for (let index = 0; index < 125; index += 1) {
      game.pass(4000)
      const after = draw(game.view())
      bytes += changes(before, after)
      before = after
    }
    expect(new Set(codes(bytes).map(([code]) => code).filter((code) => !code.endsWith('H')))).toEqual(new Set(['1m', '7m', '0m']))
  })
})

describe('SW-33 the terminal', () => {
  it('is taken and given back, once', () => {
    const { stdin, stdout } = fakeTerminal()
    const keys = []
    const terminal = openTerminal({ stdin, stdout, onKey: (key) => keys.push(key), onResize: () => {} })
    expect(stdin.isRaw).toBe(true)
    expect(stdout.written).toBe('\x1b[?1049h\x1b[?25l\x1b[2J')
    stdout.written = ''
    terminal.close()
    terminal.close()
    expect(stdout.written).toBe('\x1b[0m\x1b[?25h\x1b[?1049l')
    // Something may still be said to the game that no shell should write down (REMOTE-54). What is typed goes nowhere.
    expect(stdin.isRaw).toBe(true)
    stdin.emit('keypress', 'k', { name: 'k' })
    expect(keys).toEqual([])
    terminal.leave()
    terminal.leave()
    expect(stdin.isRaw).toBe(false)
    expect(stdout.written).toBe('\x1b[0m\x1b[?25h\x1b[?1049l')
    // The screen is that of the shell by now.
    stdout.emit('resize')
    terminal.show([line('TOO LATE')])
    expect(stdout.written).toBe('\x1b[0m\x1b[?25h\x1b[?1049l')
    expect(stdout.written).not.toContain('TOO LATE')
  })

  it('is written anew as a whole when its size changes', () => {
    const { stdin, stdout } = fakeTerminal()
    const sizes = []
    const terminal = openTerminal({ stdin, stdout, onKey: () => {}, onResize: (...size) => sizes.push(size) })
    terminal.show([line('SLACK WATER')])
    stdout.written = ''
    Object.assign(stdout, { columns: 100, rows: 30 }).emit('resize')
    expect(sizes).toEqual([[100, 30]])
    terminal.show([line('SLACK WATER')])
    expect(stdout.written).toBe('\x1b[2J\x1b[1;1HSLACK\x1b[1;7HWATER')
  })

  it('reads the keys where it is told to, for the keyboard may bring more than keys', async () => {
    const { stdin, stdout } = fakeTerminal()
    const input = new PassThrough()
    const keys = []
    const terminal = openTerminal({ stdin, input, stdout, onKey: ({ name }) => keys.push(name), onResize: () => {} })
    expect(stdin.isRaw).toBe(true)
    input.write('k')
    await new Promise((resolve) => { setTimeout(resolve, 20) })
    expect([keys, stdin.listenerCount('data')]).toEqual([['k'], 0])
    terminal.leave()
    expect(input.isPaused()).toBe(true)
  })

  it('gives the names of keys, however the terminal sends its arrows', async () => {
    const { stdin, stdout } = fakeTerminal()
    const keys = []
    openTerminal({ stdin, stdout, onKey: (key) => keys.push(key), onResize: () => {} })
    stdin.write('k \x1b[A\x1bOB\x1b[C\x1bOD\t\x7f\r\x03+')
    await new Promise((resolve) => { setTimeout(resolve, 20) })
    expect(keys.map(({ name, text }) => name ?? text)).toEqual(['k', 'space', 'up', 'down', 'right', 'left', 'tab', 'backspace', 'return', 'c', '+'])
    expect(keys[9]).toMatchObject({ ctrl: true })
  })
})
