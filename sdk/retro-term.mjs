// A client for the interface of Retro-Term, docs/api.md. One file, no dependencies; types are in retro-term.d.mts.
import { Buffer } from 'node:buffer'
import { execFile, spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createConnection } from 'node:net'
import { performance } from 'node:perf_hooks'
import { Readable } from 'node:stream'
import { clearTimeout, setImmediate, setTimeout } from 'node:timers'

/** The newest version of the protocol this file knows. */
export const PROTOCOL = 2
/** Bytes of one message at most. */
export const MAX_MESSAGE = 256 * 1024
/** So many calls may wait for their answer. In tmux they do as long as another pane is active. */
const MOST_CALLS = 10_000

export class RetroTermError extends Error {
  name = 'RetroTermError'

  constructor(message, code) {
    super(message)
    this.code = code
  }
}

/** Whether this program was started in a channel of Retro-Term. */
export const isRetroTerm = (env = process.env) => Boolean(env.RETRO_TERM_SOCKET && env.RETRO_TERM_TOKEN)

/** Connects to the monitor of the channel this program runs in. */
export async function connect({ name = '', keep = false, env = process.env } = {}) {
  if (!isRetroTerm(env)) throw new RetroTermError('This program does not run in Retro-Term', 'OUTSIDE')
  const socket = createConnection(env.RETRO_TERM_SOCKET)
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve)
    socket.once('error', (error) => {
      reject(new RetroTermError(`The monitor does not listen (${error.code}). Programs may be turned off in its settings`, 'UNREACHABLE'))
    })
  })
  const monitor = new Monitor(overSocket(socket))
  try {
    await monitor.call('hello', { token: env.RETRO_TERM_TOKEN, name, keep, protocol: PROTOCOL })
    return monitor
  } catch (error) {
    await monitor.close()
    throw error
  }
}

/** What carries the lines of a monitor. This one is a socket; the other is the terminal, see `askTerminal`. */
const overSocket = (socket) => ({
  get isOpen() {
    return socket.writable
  },
  encode: encodeLine,
  write: (line) => { socket.write(line) },
  follow({ read, closed }) {
    socket.setEncoding('utf8')
    socket.on('data', read)
    // 'close' follows.
    socket.on('error', () => undefined)
    socket.once('close', closed)
  },
  // The monitor sees that nothing more will come, answers what is open and hangs up.
  end: () => { socket.end() },
  allAnswered: () => undefined,
  cut: () => { socket.destroy() },
})

class Monitor {
  /** The version of the protocol the monitor knows. */
  protocol = 0
  /** What is known of the monitor; events keep it up to date, `get()` asks for all of it. */
  state = null
  #wire
  #text = ''
  #calls = new Map()
  #lastId = 0
  #listeners = new Map()
  #closed
  #isClosing = false
  /** What calls are told that get no answer any more. */
  #ending = 'The monitor has hung up'

  /** `greeting`: the answer to hello, when that has been said already. */
  constructor(wire, greeting) {
    this.#wire = wire
    if (greeting !== undefined) this.#takeOver('hello', greeting)
    this.#closed = new Promise((resolve) => {
      wire.follow({
        read: (text) => this.#read(text),
        closed: () => {
          const calls = [...this.#calls.values()]
          this.#calls.clear()
          for (const { reject } of calls) reject(this.#hungUp())
          resolve()
          this.#emit('close', { expected: this.#isClosing })
        },
      })
    })
  }

  get isOpen() {
    return !this.#isClosing && this.#wire.isOpen
  }

  get() {
    return this.call('monitor.get')
  }

  set(values) {
    return this.call('monitor.set', values)
  }

  effect(name) {
    return this.call('effect.play', { name })
  }

  sound(name) {
    return this.call('sound.play', { name })
  }

  lamps(lamps) {
    return this.call('lamps.set', lamps)
  }

  keys(keys) {
    return this.call('keys.set', keys)
  }

  osd(label, value) {
    return this.call('osd.show', { label, value })
  }

  show(scene) {
    return this.call('scene.show', scene)
  }

  update(update) {
    return this.call('scene.update', update)
  }

  remove(id) {
    return this.call('scene.remove', { id })
  }

  idle(on) {
    return this.call('idle.set', { on })
  }

  release() {
    return this.call('release')
  }

  /** Any call, also one that is newer than this file. */
  async call(method, params) {
    const id = (this.#lastId += 1)
    const line = this.#wire.encode({ id, method, params })
    if (!this.isOpen) throw this.#hungUp()
    return new Promise((resolve, reject) => {
      this.#calls.set(id, { method, resolve, reject })
      this.#wire.write(line)
      if (this.#calls.size > MOST_CALLS) this.#giveUpOldest()
    })
  }

  #giveUpOldest() {
    const [[id, { reject }]] = this.#calls
    this.#calls.delete(id)
    reject(new RetroTermError(`More than ${MOST_CALLS} calls wait for an answer`, 'CLOSED'))
  }

  /** The same without an answer: nobody hears whether it worked, and nothing is thrown when the monitor has gone. */
  tell(method, params) {
    const line = this.#wire.encode({ method, params })
    if (this.isOpen) this.#wire.write(line)
  }

  /** Returns a function that ends it. */
  on(event, listener) {
    const listeners = this.#listeners.get(event) ?? new Set()
    this.#listeners.set(event, listeners.add(listener))
    return () => {
      listeners.delete(listener)
    }
  }

  /** Leaves once everything that was asked for is answered. Unless `keep` was set, all this program held is given back. */
  async close() {
    this.#isClosing = true
    this.#wire.end()
    if (this.#calls.size === 0) this.#wire.allAnswered()
    const timer = setTimeout(() => this.#wire.cut(), 2_000)
    await this.#closed
    clearTimeout(timer)
  }

  #read(text) {
    const lines = (this.#text + text).split('\n')
    this.#text = lines.pop()
    for (const line of lines) {
      let message
      try {
        message = JSON.parse(line)
        this.#receive(message)
      } catch {
        // Whatever this is, it is not the monitor. Thrown from here the error would reach no `catch` of the program. 'close' follows.
        this.#ending = 'The other side does not speak the protocol of Retro-Term'
        this.#wire.cut()
        return
      }
      // Not in there: what a listener throws is a matter of the program.
      if (message.method !== undefined) this.#emit(message.method, message.params)
    }
  }

  #receive({ id, method, params, result, error }) {
    if (method !== undefined) {
      this.#follow(method, params)
      return
    }
    const call = this.#calls.get(id)
    if (error === undefined) {
      this.#takeOver(call?.method, result)
      call?.resolve(result)
    } else call?.reject(new RetroTermError(error.message, error.code))
    // Last: a call whose answer cannot be read still waits, and hears of the end.
    this.#calls.delete(id)
    if (this.#isClosing && this.#calls.size === 0) this.#wire.allAnswered()
  }

  /** Before the next line is read, not when the program gets the answer: an event in that line is newer. */
  #takeOver(method, result) {
    if (method === 'hello') this.protocol = result.protocol
    if (method === 'hello' || method === 'monitor.get') this.state = result
  }

  #follow(event, params) {
    if (this.state !== null && ['resize', 'shown', 'idle', 'values'].includes(event)) this.state = { ...this.state, ...params }
  }

  #emit(event, params) {
    for (const listener of [...(this.#listeners.get(event) ?? [])]) listener(params)
  }

  #hungUp() {
    return new RetroTermError(this.#ending, 'CLOSED')
  }
}

const encodeLine = (message) => checked(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)

function checked(line) {
  // The monitor could not tell which call it was that it did not read to the end.
  if (Buffer.byteLength(line) > MAX_MESSAGE) throw new RetroTermError(`A message has at most ${MAX_MESSAGE} bytes`, 'TOO_LONG')
  return line
}

// --- Through the terminal, for a program on another machine ---

const ESC = 0x1b
const BEL = 0x07
const ST = '\x1b\\'
/** What we say to the monitor and what it says to us has this number. Other terminals skip it. */
const START = '\x1b]1979;'
const START_BYTES = Buffer.from(START)
/** The newest version of this conversation that we know. */
const CONVERSATION = 1
/** What it says: a word, the tag of the program that is meant, and the rest. */
const SAID = new RegExp(`^(hi:${CONVERSATION}|say|end):([0-9a-f]{8}):(.*)$`)
/** Every terminal answers this question. When that comes first, there is no Retro-Term. */
const WHO_IS_THERE = '\x1b[c'

/** A key that nobody else may keep for longer: Esc, or Option and `]`. */
const KEY_MS = 50
/** For what no key sends. */
const PART_MS = 1_000
/** Of one answer. The monitor sends nothing as long as that. */
const LONGEST_ANSWER = 1024 * 1024
const LONGEST_SELF_REPORT = 64

const isDigit = (byte) => byte >= 0x30 && byte <= 0x39
/** A letter, a digit, `-`, `_`, `:` or `;`: all there is in an answer. */
const isWord = (byte) => isDigit(byte) || (byte >= 0x61 && byte <= 0x7a) || (byte >= 0x41 && byte <= 0x5a) || byte === 0x2d || byte === 0x5f || byte === 0x3a || byte === 0x3b

/**
 * Takes the answers of the monitor out of what the player types, wherever they are cut. Whatever may be the beginning of
 * one waits, but a key never for more than 50 ms. Should it have been a beginning all the same, only that is given out,
 * and the rest is still recognised. Exported for its test, and no part of the interface.
 */
export class AnswerReader {
  #typed
  #said
  #reported
  #clock
  #isOn = false
  /** Answers to WHO_IS_THERE that are still to come. */
  #reports = 0
  /** The beginning of an answer, or what may be one. */
  #held = []
  /** So many of these have been given out, because the rest did not come in time. */
  #released = 0
  #heldAt = 0
  #cancel = () => undefined
  #pieces = []

  /** `typed` gets what the player types, `said` the words of an answer, `reported` hears that the terminal has said who it is. */
  constructor({ typed, said, reported, clock }) {
    this.#typed = typed
    this.#said = said
    this.#reported = reported
    this.#clock = clock
  }

  /** While off, nothing waits. */
  turn(on) {
    this.#isOn = on
    if (!on && !this.#isReport) this.end()
  }

  /** The terminal has been asked who it is: one answer belongs to us. */
  expectReport() {
    this.#reports += 1
  }

  read(bytes) {
    let from = 0
    let at = 0
    while (at < bytes.length) {
      if (this.#held.length === 0) {
        const start = this.#isOn || this.#reports > 0 ? bytes.indexOf(ESC, at) : -1
        if (start === -1) break
        this.#pass(bytes.subarray(from, start))
        this.#hold(ESC)
        from = at = start + 1
      } else if (this.#goesOnWith(bytes[at])) {
        this.#hold(bytes[at])
        from = at += 1
        if (this.#isComplete) this.#take()
      } else this.#giveUp()
    }
    this.#pass(bytes.subarray(from))
    this.#flush()
    this.#wait()
  }

  /** Nothing more will come: what was held has been typed. */
  end() {
    this.#pass(Buffer.from(this.#held.slice(this.#released)))
    this.#forget()
    this.#flush()
    this.#wait()
  }

  get #isReport() {
    return this.#held[1] === 0x5b
  }

  get #isAnswer() {
    return !this.#isReport && this.#held.length >= START_BYTES.length
  }

  #goesOnWith(byte) {
    const { length } = this.#held
    if (length === 1) return (byte === 0x5d && this.#isOn) || (byte === 0x5b && this.#reports > 0)
    if (this.#isReport) return length === 2 ? byte === 0x3f : length < LONGEST_SELF_REPORT && (isDigit(byte) || byte === 0x3b || byte === 0x63)
    if (!this.#isAnswer) return byte === START_BYTES[length]
    if (this.#held[length - 1] === ESC) return byte === 0x5c
    return length < LONGEST_ANSWER && (isWord(byte) || byte === ESC || byte === BEL)
  }

  get #isComplete() {
    const last = this.#held.at(-1)
    return this.#isReport ? last === 0x63 : this.#isAnswer && (last === 0x5c || last === BEL)
  }

  #take() {
    const isReport = this.#isReport
    const end = this.#held.at(-1) === BEL ? -1 : -2
    const words = isReport ? '' : Buffer.from(this.#held.slice(START_BYTES.length, end)).toString('latin1')
    this.#forget()
    // Before and behind an answer are two keys, not one.
    this.#flush()
    if (isReport) {
      this.#reports -= 1
      this.#reported()
    } else this.#said(words)
  }

  /** It was no answer. Its last ESC may still begin one. */
  #giveUp() {
    const isAnew = this.#held.length > 1 && this.#held.at(-1) === ESC
    this.#pass(Buffer.from(this.#held.slice(this.#released, isAnew ? -1 : undefined)))
    this.#forget()
    if (isAnew) this.#hold(ESC)
  }

  #hold(byte) {
    if (this.#held.length === this.#released) this.#heldAt = this.#clock.now()
    this.#held.push(byte)
  }

  #forget() {
    this.#held = []
    this.#released = 0
  }

  /** What has the whole beginning is an answer on a slow line, so that waits for its end. */
  #wait() {
    this.#cancel()
    if (this.#held.length === this.#released || this.#isAnswer) return
    const limit = this.#released === 0 && this.#held.length > 2 ? PART_MS : KEY_MS
    this.#cancel = this.#clock.after(Math.max(0, this.#heldAt + limit - this.#clock.now()), () => {
      this.#pass(Buffer.from(this.#held.slice(this.#released)))
      this.#released = this.#held.length
      this.#flush()
    })
  }

  #pass(bytes) {
    if (bytes.length > 0) this.#pieces.push(bytes)
  }

  #flush() {
    const pieces = this.#pieces
    this.#pieces = []
    if (pieces.length > 0) this.#typed(pieces.length === 1 ? pieces[0] : Buffer.concat(pieces))
  }
}

/** So long the monitor may take to say that it is there. */
const ANSWER_MS = 5_000
/** It answers only so many hello a second. Once it has answered one, it is worth asking again. */
const AGAIN_MS = 1_500
const MOST_TRIES = 5
/** A program that says nothing for longer than three seconds counts as gone. */
const HERE_MS = 1_000
const RAW_LOOK_MS = 50
/** The socket is looked for this often once it has been there. */
const SOCKET_LOOK_MS = 2_000
/** What was on its way when we left still comes. */
const LATE_MS = 10_000
const NAME_LENGTH = 32

/** In ASCII: some of the other characters would end the sequence. */
const inAscii = (value) => JSON.stringify(value).replace(/[\u007f-\uffff]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)

/** The first 32 hexadecimal digits of the SHA-256 of a text. */
const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 32)

/** So long tmux may take, also at the end of the program. It takes 10 ms, or 300 when the machine is busy. */
const TMUX_MS = 3_000
/** The same while the program runs and has to wait. */
const SHORT_MS = 500
/** So long the tmux of the player may take to draw a pane. */
const DRAWN_MS = 50
/** Between two tries with the last word. */
const AGAIN_SENT_MS = 20
/** Bytes of that word at least. The cursor alone takes 7. */
const LEAST_SENT = 40
/** Windows has no SIGQUIT and complains when somebody listens to it. */
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT'].filter((signal) => signal !== 'SIGQUIT' || process.platform !== 'win32')

/** What tmux has not answered yet. */
const asked = new Set()
/** What has to be done before the program ends. */
const endings = new Set()

const finish = () => { for (const run of [...endings]) run() }

/** So many listeners for each signal belong to the package `signal-exit`, which others bring along. When nobody else listens it lets the program die. */
const thoseOfSignalExit = () => (process.__signal_exit_emitter__?.count ?? 0) + (globalThis[Symbol.for('signal-exit emitter')]?.count ?? 0)

/** Without a listener a signal ends the program, and it still does with this one. */
function onSignal(signal) {
  // Whoever looks whether they are alone has to find that they are.
  process.off(signal, onSignal)
  const others = process.listenerCount(signal)
  if (others === thoseOfSignalExit()) finish()
  if (others === 0) process.kill(process.pid, signal)
  // The program has its own way to end, or goes on.
  setImmediate(() => {
    if (isWatching && !process.listeners(signal).includes(onSignal)) process.prependListener(signal, onSignal)
  }).unref()
}

let isWatching = false
function watchTheEnd(isNeeded) {
  if (isNeeded === isWatching) return
  isWatching = isNeeded
  // Node opens it when it is used for the first time. Should that be to tell of an error because the terminal has gone, then
  // macOS never comes back from there, and the program would live on for ever.
  void process.stderr
  const how = isNeeded ? 'prependListener' : 'off'
  process[how]('exit', finish)
  for (const signal of SIGNALS) process[how](signal, onSignal)
}
/** A signal that has already come in goes nowhere when its listener is taken off, and the program would live on. So it stays for so long. */
const LAST_SIGNAL_MS = 1_000
let cancelLastSignal = () => undefined

/** Time, chance, tmux, and the end of the program. Nothing of it keeps the program running. A test brings its own. */
const SYSTEM = {
  now: () => performance.now(),
  after(milliseconds, run) {
    const timer = setTimeout(run, milliseconds)
    timer.unref()
    return () => { clearTimeout(timer) }
  },
  /** Once the program has written what it has to write now. */
  soon(run) { setImmediate(run) },
  /** So many hexadecimal digits. */
  chance: (digits) => randomBytes(digits / 2).toString('hex'),
  /** Another stream belongs to a player of a server, which has many of them. */
  isOwn: (stdout) => stdout === process.stdout,
  onExit(stdout, run) {
    if (!SYSTEM.isOwn(stdout)) return () => undefined
    process.once('exit', run)
    return () => { process.off('exit', run) }
  },
  /** The same, and also before a signal ends the program. */
  onEnd(stdout, run) {
    if (!SYSTEM.isOwn(stdout)) return () => undefined
    cancelLastSignal()
    watchTheEnd(true)
    endings.add(run)
    return () => {
      if (!endings.delete(run) || endings.size > 0) return
      cancelLastSignal = SYSTEM.after(LAST_SIGNAL_MS, () => { watchTheEnd(false) })
    }
  },
  tmux: (args, env) => new Promise((resolve, reject) => {
    const child = execFile('tmux', args, { env }, (error, said) => {
      cancel()
      asked.delete(child)
      if (error) reject(error)
      else resolve(said)
    })
    const cancel = SYSTEM.after(TMUX_MS, () => { child.kill('SIGKILL') })
    asked.add(child)
    for (const one of [child, child.stdin, child.stdout, child.stderr]) one?.unref?.()
  }),
  /** The answer, or null when it did not work. What was asked before must not come behind this. */
  tmuxNow(args, env, limit) {
    for (const child of asked) child.kill('SIGKILL')
    const { status, stdout } = spawnSync('tmux', args, { env, timeout: limit, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return status === 0 ? stdout : null
  },
  /** Nothing else happens meanwhile, for at the end of the program nothing else can. */
  pause(milliseconds) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds) },
  /** For a tmux that is slow. It may take until after the end of the program. */
  tmuxLater(args, env) {
    spawn('tmux', args, { env, detached: true, stdio: 'ignore' }).on('error', () => undefined).unref()
  },
}

/**
 * What may be believed of the environment. That of a player of a server may come from the player, who could name any socket
 * and any tmux on the server, so only the name of their terminal counts. Without one nothing is known of it.
 */
function environmentOf(stdout, env, system) {
  if (system.isOwn(stdout)) return env ?? process.env
  return env?.TERM === undefined ? {} : { TERM: env.TERM }
}

// --- tmux ---

const isTmuxName = (term = '') => /^(?:tmux|screen)/.test(term)
/** There is a tmux on the way: around this program, or on the side of the player. */
const isInTmux = (env) => Boolean(env.TMUX) || isTmuxName(env.TERM)

/** All that we want to know of our pane, in one go. */
const ABOUT_PANE = '#{client_termname}|#{client_utf8}|#{pane_active}|#{window_active}|#{session_attached}|#{alternate_on}|#{cursor_x}|#{cursor_y}'

/** What it has sent to its terminal, and whether our pane can be seen there. */
const ABOUT_SENT = '#{client_written}|#{window_active}|#{pane_in_mode}|#{pane_active}|#{window_zoomed_flag}'

/** What stands between the program and the terminal of the player, as far as it lets itself be asked. */
class Tmux {
  /** Whether it has letters for marks. It says so itself, or we hope so. */
  isUtf8 = true
  /** Whether the program is on the alternate screen; null when nobody can say. */
  isAlternate = null
  /** Where its cursor is, `{ row, column }` as in `OutputWatch`, or null. */
  cursor = null
  #env
  #system
  #pane
  /** The terminal around it, by its TERM. Until tmux has said so, any. */
  #around
  /** Tells tmux to let things through, if that is needed. */
  #opening
  /** What puts it back, as long as that has to be done. */
  #back = null
  #closing
  #isOver = false

  constructor(env, system) {
    this.#env = env
    this.#system = system
    // Without the number of our pane it would take any.
    this.#pane = env.TMUX && /^%\d+$/.test(env.TMUX_PANE ?? '') ? env.TMUX_PANE : null
    this.#around = env.TMUX ? '' : env.TERM
    if (this.isScreen) this.isUtf8 = false
  }

  /** GNU screen calls its terminal the same as tmux once did, but it shows what is meant for tmux. */
  get isScreen() {
    return Boolean(this.#env.STY) && /^screen/.test(this.#around)
  }

  /** Whether our pane gets what is typed. Null when nobody here can say, as with another tmux on the side of the player. */
  async look() {
    if (this.#pane === null) return null
    let said
    try {
      said = await this.#system.tmux(['display-message', '-p', '-t', this.#pane, ABOUT_PANE], this.#env)
    } catch {
      return null
    }
    const [around, utf8, pane, window, attached, alternate, x, y] = said.trim().split('|')
    if (around !== '') {
      this.#around = around
      this.isUtf8 = utf8 !== '0' && !this.isScreen
    }
    if (alternate) this.isAlternate = alternate === '1'
    this.cursor = x && y ? { row: Number(y) + 1, column: Number(x) } : null
    if (pane !== '1' || window !== '1' || !(Number(attached) > 0)) return false
    return isTmuxName(this.#around) ? null : true
  }

  /** So that the terminal gets it, and not tmux. */
  wrap(text) {
    let wrapped = text
    for (let layers = this.#env.TMUX && isTmuxName(this.#around) ? 2 : 1; layers > 0; layers -= 1) {
      wrapped = `\x1bPtmux;${wrapped.replaceAll('\x1b', '\x1b\x1b')}${ST}`
    }
    return wrapped
  }

  /** Only for our own pane, only when tmux says that it is off, and once. When none of this works tmux may be an old one, which lets everything through. */
  letThrough() {
    this.#opening ??= this.#open().catch(() => undefined)
    return this.#opening
  }

  async #open() {
    if (this.#pane === null) return
    const ask = async (...args) => (await this.#system.tmux([...args, 'allow-passthrough'], this.#env)).trim()
    const [own, counts] = await Promise.all([ask('show-options', '-pqv', '-t', this.#pane), ask('show-options', '-Apqv', '-t', this.#pane)])
    if (counts !== 'off' || this.#isOver) return
    const option = ['-t', this.#pane, 'allow-passthrough']
    this.#back = own === '' ? ['set-option', '-pu', ...option] : ['set-option', '-p', ...option, own]
    await this.#system.tmux(['set-option', '-p', ...option, 'on'], this.#env)
  }

  /** Resolves with false when that did not work, and has to be tried again at the end of the program. */
  putBack() {
    this.#isOver = true
    this.#closing ??= this.#close()
    return this.#closing
  }

  async #close() {
    await this.#opening
    if (this.#back !== null) await this.#system.tmux(this.#back, this.#env).then(() => { this.#back = null }, () => undefined)
    return this.#back === null
  }

  /**
   * Waits until tmux has read all that the program has written, and has drawn it. Then it carries out `order`. tmux reads what
   * programs write and what it is told side by side, so a mode is set behind the last word, and tmux is asked for that. Nobody
   * sees this mode, and `ESC 8` ends it. Gives what tmux says to the order, or null when it does not answer. `write` gets
   * past everything to the terminal.
   */
  settle(write, order = [], limit = TMUX_MS) {
    if (this.#pane === null) return null
    const until = this.#system.now() + limit
    const orders = [...(order.length > 0 ? [order.join(' ')] : []), 'display-message -p done'].join(' ; ')
    write('\x1b7\x1b[?6h')
    let said = ''
    while (said === '') {
      const rest = Math.ceil(until - this.#system.now())
      said = rest > 0 ? this.#system.tmuxNow(['if-shell', '-F', '-t', this.#pane, '#{origin_flag}', orders], this.#env, rest) : null
    }
    write('\x1b[?6l\x1b8')
    return said === null ? null : said.replace(/done\n$/, '')
  }

  /** The rows of the pane as they can be seen, once all is drawn that the program has written. Null when nobody knows. */
  rows(write) {
    return this.settle(write, ['capture-pane', '-p', '-t', this.#pane], SHORT_MS)?.split('\n') ?? null
  }

  /** Says the last word, if there is one, and puts the option back behind it. */
  end(write, word = '') {
    this.#isOver = true
    const back = this.#back
    this.#back = null
    const isThere = word === '' || this.#sayUntilSent(write, word)
    if (back !== null && (!isThere || this.settle(write, back) === null)) this.#system.tmuxLater(back, this.#env)
  }

  /**
   * tmux lets nothing through while it has to draw the pane anew, as after a program has left the alternate screen, and that
   * waits until its terminal has read all before. But it counts what it sends there. So the word is said again until it has
   * cost the same twice: a pane that is drawn costs more, and what is dropped next to nothing. While nobody can see the pane,
   * or it is in copy mode, nothing gets through however long one waits. False when tmux does not answer.
   */
  #sayUntilSent(write, word) {
    const count = () => {
      const said = this.settle(write, ['display-message', '-p', '-t', this.#pane, `'${ABOUT_SENT}'`])
      if (said === null) return null
      const [sent, window, mode, pane, zoom] = said.split('|').map((number) => Number.parseInt(number))
      return window === 1 && mode === 0 && (pane === 1 || zoom === 0) ? sent : Number.NaN
    }
    const until = this.#system.now() + TMUX_MS
    write(word)
    let before = count()
    if (before === null) {
      this.#system.pause(DRAWN_MS)
      write(word)
      return false
    }
    for (let last = 0; this.#system.now() < until;) {
      write(word)
      const after = count()
      if (after === null) return false
      const sent = after - before
      if (Number.isNaN(sent) || (sent >= LEAST_SENT && Math.abs(sent - last) < LEAST_SENT)) return true
      if (sent < LEAST_SENT) this.#system.pause(AGAIN_SENT_MS)
      before = after
      last = sent
    }
    return true
  }
}

/** A letter of the private area, which the terminal draws as a blank, with a sign on top of it for each hexadecimal digit. */
const MARK = '\u{10eeed}'
const MARK_SIGNS = [
  '\u0305', '\u030d', '\u030e', '\u0310', '\u0312', '\u033d', '\u033e', '\u033f', '\u0346', '\u034a', '\u034b', '\u034c', '\u0350', '\u0351', '\u0352', '\u0357',
]
const MARK_DIGITS = 8
const markOf = (digits) => MARK + [...digits].map((digit) => MARK_SIGNS[Number.parseInt(digit, 16)]).join('')

/** What we say waits so long at most for the end of a sequence of the program. */
const WHOLE_MS = 300
/** And marks for the program to say where the cursor is, or to come back to the one that it has saved. */
const FREE_MS = 500
const SAVED_MS = 3_000

const PLAIN = '0'
/** Another terminal on the same session would show the letters. */
const HIDDEN = '0;8'
/** Writes into cells, `[row, column, text]`, and leaves the cursor and the look of the text as they were. */
const inCells = (look, ...cells) => `\x1b7\x1b[?6l\x1b[${look}m${cells.map(([row, column, text]) => `\x1b[${row};${column}H${text}`).join('')}\x1b8`

/** In which columns of a row marks stand. Behind a letter that may be wider than one cell nobody knows, and rather a mark stays than that a letter goes. */
function columnsOfMarks(row) {
  const letters = [...row.replaceAll(/\p{M}/gu, '')]
  const sure = letters.findIndex((letter) => !/[ -~\u00a1-\u00ac\u00ae-\u02ff\u0370-\u052f\u2010-\u2027\u2500-\u259f\u{10eeed}]/u.test(letter))
  return letters.slice(0, sure === -1 ? undefined : sure).flatMap((letter, index) => letter === MARK ? index + 1 : [])
}

/** How many bytes at the end belong to a letter that goes on in the next piece. */
function unfinished(bytes) {
  for (let back = 1; back <= Math.min(3, bytes.length); back += 1) {
    const byte = bytes.at(-back)
    if (byte >= 0xc0) return back < (byte < 0xe0 ? 2 : byte < 0xf0 ? 3 : 4) ? back : 0
    if (byte < 0x80) return 0
  }
  return 0
}

/** Terminals do not agree how many cells these take, or how many the letter in front of them does: joined emoji, their variants and colours, flags. */
const UNSURE = /[\u200b-\u200f\p{Variation_Selector}\p{Emoji_Modifier}\p{Regional_Indicator}]/u
const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{17000}-\u{18dff}\u{1b000}-\u{1b2ff}\u{20000}-\u{3fffd}\p{Emoji_Presentation}]/u
/** Cells that a letter takes, or null when nobody knows. */
function widthOf(code) {
  if (code < 0x300) return 1
  const letter = String.fromCodePoint(code)
  if (UNSURE.test(letter)) return null
  if (WIDE.test(letter)) return 2
  if (/\p{M}/u.test(letter)) return 0
  // A picture that is a letter in one font and an emoji in another.
  return code > 0xffff && /\p{Extended_Pictographic}/u.test(letter) ? null : 1
}

const isKnown = (place) => place != null && place.row !== null && place.column !== null

/**
 * Follows what a program writes, as far as two cells are concerned that nothing may move: where a sequence ends, what
 * scrolls, which screen it is on, and where the cursor is, as long as that can be known. The rules are those of tmux: other
 * terminals do some things in another way. Exported for its test, and no part of the interface.
 */
export class OutputWatch {
  /** Null while nobody can say. */
  isAlternate = null
  /** So many times the program has written something. */
  writes = 0
  #stdout
  /** In the middle of what: 'escape', 'csi', 'string', 'dcs', 'dcs-escape', or '' for text. */
  #inside = ''
  /** What is known of the sequence so far. */
  #middle = ''
  /** The bytes of a letter that has only begun. */
  #begun = Buffer.alloc(0)
  /** From 1, and null when nobody knows. */
  #row = null
  /** So many cells are to the left of the cursor: all of them when the next letter goes into the next row. */
  #column = null
  /** What `ESC 8` would go back to, `{ row, column }`, and what leaving the alternate screen would. */
  #saved = null
  /** What the program itself has saved last. It may go back there more than once. */
  #own = null
  /** `ESC 8` still goes there: nothing of ours was written since. */
  #isOwnThere = false
  #main = null
  /** The program has saved the cursor and not come back to it. */
  #isAway = false
  /** It has done so in the last write. */
  #hasSavedNow = false
  /** The first time that it goes back in the last write to a place from before that: `{ at, place }`, where in the text and to which one. */
  #return = null
  /** Where in this text the sequence begins that is being read. One from the write before begins at 0, once `#beginning` is said again. */
  #sequenceAt = 0
  #beginning = ''
  #at = 0
  /** Row and column count from the first row that scrolls. */
  #isOrigin = false
  /** Only some of the rows scroll, so the last one is not the end. */
  #hasMargins = false
  /** Tab stops are not where they are from the start. */
  #hasOwnTabs = false
  /** The program has said in this turn where its text goes. */
  #isPlaced = false
  #seen
  /** What of the screen a write has gone over. */
  #covered

  constructor(stdout) {
    this.#stdout = stdout
  }

  /** What tmux has said, as far as the program has not shown it already. `cursor` is null when it may be elsewhere by now. */
  learn(isAlternate, cursor) {
    this.isAlternate ??= isAlternate
    if (this.#column !== null || cursor === null) return
    this.#row = cursor.row
    this.#column = cursor.column
  }

  /** `row` from 1, and `column`: so many cells are to the left. Null for what nobody knows. */
  get cursor() {
    return { row: this.#row, column: this.#column }
  }

  /** Neither a sequence nor a letter has only begun. */
  get isWhole() {
    return this.#inside === '' && this.#begun.length === 0
  }

  /**
   * The next letter goes into the next row. A terminal that puts the cursor back forgets that, so it would replace the last
   * one. Behind a page that is full to its last cell nothing is to be expected.
   */
  get isAtEdge() {
    const { columns, rows } = this.#stdout
    return this.#column === columns && !(this.#isPlaced && this.#row === rows)
  }

  /** The cursor may be taken away and put back, and the program is none the worse for it. */
  get isFree() {
    return this.#column !== null && !this.#isAway
  }

  /** The program has saved the cursor and not taken it back. */
  get hasSaved() {
    return this.#isAway
  }

  endTurn() {
    this.#isPlaced = false
  }

  /** Something of ours has saved the cursor. `before`: where that was, if it stands in front of the last write. */
  borrowed(before = null) {
    if (before === null) {
      this.#saved = this.cursor
      this.#isOwnThere = false
      return
    }
    if (this.#return !== null) this.#return.isMissing = true
    if (this.#hasSavedNow) return
    this.#saved = before
    this.#isOwnThere = false
  }

  /** Terminals keep one place for a cursor, and ours was the last. The program may still want to go back to its own. */
  get owes() {
    return !this.#isOwnThere && isKnown(this.#own)
  }

  /**
   * What has to stand in the last write in front of an `ESC 8` that would not go to the place of the program any more:
   * `{ at, words }`, or null. The cursor is given up there anyway, so nobody has to know where it is.
   */
  takeReturn() {
    const { at, beginning, place, isMissing } = this.#return ?? {}
    if (isMissing !== true || !isKnown(place)) return null
    if (!this.#hasSavedNow) {
      this.#saved = this.#own
      this.#isOwnThere = true
    }
    // Each ESC begins anew, so what has come of a sequence before is forgotten.
    return { at, words: `\x1b[${place.row};${Math.min(place.column + 1, this.#stdout.columns)}H\x1b7${beginning}` }
  }

  /**
   * `moves`: some cells may be elsewhere afterwards. `flows`: the same, but only if the text goes beyond the last row, and
   * nobody knows whether it does. `enters`: the program goes to the alternate screen. `isPage`: it has printed something, and
   * neither the first cell of the screen nor the last one is as it was before.
   */
  read(chunk, encoding) {
    this.writes += 1
    this.#seen = { moves: false, flows: false, enters: false, isPage: false }
    this.#covered = { first: false, last: false, text: false }
    this.#hasSavedNow = false
    this.#return = null
    this.#sequenceAt = 0
    this.#beginning = this.#inside === 'escape' ? '\x1b' : this.#inside === 'csi' ? '\x1b[' : ''
    const lead = this.#begun.length
    const text = this.#textOf(chunk, encoding)
    for (let at = 0; at < text.length;) {
      const code = text.codePointAt(at)
      this.#at = at
      this.#take(code)
      at += code > 0xffff ? 2 : 1
    }
    const { first, last, text: hasText } = this.#covered
    this.#seen.isPage = first && last && hasText
    if (this.#return !== null && typeof chunk !== 'string') this.#countBytes(chunk, text, lead)
    return this.#seen
  }

  /** Bytes that are no text cannot be counted, and then nothing is put in between them. `lead`: so many of the first letter came before. */
  #countBytes(chunk, text, lead) {
    const head = Buffer.from(text.slice(0, this.#return.at)).subarray(lead)
    const isSame = head.equals(Buffer.from(chunk.buffer, chunk.byteOffset, Math.min(head.length, chunk.byteLength)))
    if (isSame) this.#return.at = head.length
    else this.#return = null
  }

  #textOf(chunk, encoding) {
    if (typeof chunk === 'string' && !(typeof encoding === 'string' && !/^utf-?8$/i.test(encoding))) return chunk
    const piece = typeof chunk === 'string' ? Buffer.from(chunk, encoding) : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
    const bytes = Buffer.concat([this.#begun, piece])
    const end = bytes.length - unfinished(bytes)
    this.#begun = bytes.subarray(end)
    return bytes.toString('utf8', 0, end)
  }

  #take(code) {
    if (this.#inside === 'dcs') {
      if (code === ESC) this.#inside = 'dcs-escape'
    } else if (this.#inside === 'dcs-escape') this.#inside = code === 0x5c ? '' : 'dcs'
    else if (code === ESC) {
      this.#sequenceAt = this.#at
      this.#beginning = ''
      this.#begin('escape')
    }
    else if (code === 0x18 || code === 0x1a) this.#begin('')
    else if (this.#inside === 'string') {
      if (code === BEL) this.#begin('')
    } else if (code < 0x20) this.#takeKey(code)
    else if (this.#inside === 'escape') this.#takeEscape(code)
    else if (this.#inside === 'csi') this.#takeControl(code)
    else this.#takeText(widthOf(code))
  }

  #begin(what) {
    this.#inside = what
    this.#middle = ''
  }

  /** Null stays null: whoever does not know where the cursor is does not know where it goes from there. Never behind the last cell. */
  #go(row, column) {
    this.#goToRow(row)
    this.#column = column === null ? null : Math.max(0, Math.min(column, this.#stdout.columns - 1))
  }

  /** To another row and nothing else: behind the last cell it stays there. */
  #goToRow(row) {
    this.#row = row === null || this.#hasMargins ? null : Math.max(1, Math.min(row, this.#stdout.rows))
  }

  /** From behind the last cell the first step goes into it. */
  #beside(count) {
    return this.#column === null ? null : this.#column + (this.#column === this.#stdout.columns ? Math.min(-1, count) : count)
  }

  #below(count) {
    return this.#row === null ? null : this.#row + count
  }

  #takeKey(code) {
    if (code === 0x08) this.#go(this.#row, this.#beside(-1))
    else if (code === 0x09) this.#takeTab()
    else if (code === 0x0d) this.#column = 0
    else if (code >= 0x0a && code <= 0x0c) {
      this.#seen.moves = true
      this.#goToRow(this.#below(1))
      // The terminal makes a carriage return of a line feed as well.
      if (code === 0x0a) this.#column = 0
    }
  }

  /** At the end of a row it goes nowhere. */
  #takeTab() {
    if (this.#column === null || this.#column === this.#stdout.columns) return
    this.#go(this.#row, this.#hasOwnTabs ? null : (Math.floor(this.#column / 8) + 1) * 8)
  }

  #takeText(width) {
    const { columns, rows } = this.#stdout
    if (width === null) this.#column = null
    if (this.#column === null) this.#seen.flows = true
    else if (this.#column + width <= columns) this.#column += width
    else {
      this.#column = width
      if (this.#row === null) this.#seen.flows = true
      else if (this.#row < rows) this.#row += 1
      else this.#seen.moves = true
    }
    if (width > 0) this.#covered.text = true
    if (this.#column !== null) this.#cover(this.#column - width, this.#column)
  }

  /** Cells of this row, from the first one to the one before the last. */
  #cover(from, to) {
    const { columns, rows } = this.#stdout
    if (this.#row === 1 && from <= 0 && to > 0) this.#covered.first = true
    if (this.#row === rows && to >= columns) this.#covered.last = true
  }

  #coverAll() {
    this.#covered.first = true
    this.#covered.last = true
  }

  /** `how`: 0 for all from the cursor on, 1 for all up to it, 2 for both, and 3 for what is above the screen. */
  #erase(isScreen, how) {
    const { columns } = this.#stdout
    if (isScreen && how === 2) this.#coverAll()
    if (how === 3 || this.#column === null) return
    this.#cover(how === 0 ? Math.min(this.#column, columns - 1) : 0, how === 1 ? this.#column + 1 : columns)
    if (isScreen) this.#covered[how === 0 ? 'last' : 'first'] = true
  }

  #takeEscape(code) {
    const letter = String.fromCodePoint(code)
    if (code < 0x30) {
      this.#middle += letter
      return
    }
    const isPlain = this.#middle === ''
    this.#begin('')
    if (!isPlain) return
    if (letter === '[') this.#begin('csi')
    else if (letter === 'P') this.#begin('dcs')
    // `ESC k` begins a title in tmux and screen.
    else if (']X^_k'.includes(letter)) this.#begin('string')
    else if ('DEM'.includes(letter)) {
      this.#seen.moves = true
      this.#goToRow(this.#below(letter === 'M' ? -1 : 1))
      if (letter === 'E') this.#column = 0
    } else if (letter === '7') this.#save()
    else if (letter === '8') this.#restore()
    else if (letter === 'H') this.#hasOwnTabs = true
    else if (letter === 'c') {
      this.#hasMargins = false
      this.#hasOwnTabs = false
      this.#isAway = false
      this.#isOrigin = false
      this.#own = null
      this.#go(1, 0)
      this.#coverAll()
    }
  }

  #save() {
    this.#saved = this.cursor
    this.#own = this.cursor
    this.#isOwnThere = true
    this.#isAway = true
    this.#hasSavedNow = true
  }

  #restore() {
    this.#isAway = false
    if (this.#return === null && !this.#hasSavedNow && !(this.#hasMargins && this.#isOrigin)) {
      this.#return = { at: this.#sequenceAt, beginning: this.#beginning, place: this.#own, isMissing: !this.#isOwnThere }
    }
    this.#goTo(isKnown(this.#own) ? this.#own : this.#saved)
  }

  /** To a place from before, or to nowhere. */
  #goTo(place) {
    this.#go(place?.row ?? null, place?.column ?? null)
  }

  #takeControl(code) {
    const [letter, middle] = [String.fromCodePoint(code), this.#middle]
    if (code < 0x40) {
      if (middle.length < 64) this.#middle += letter
      return
    }
    this.#begin('')
    // Those with a sign in front are questions, modes of the keyboard and the like, and leave the cursor alone.
    if ('hl'.includes(letter)) this.#takeMode(letter === 'h', middle)
    else if (!/^[<=>?]/.test(middle)) this.#takePlain(letter, middle)
  }

  #takePlain(letter, middle) {
    const [first, second = 1] = middle.split(';').map((value) => Number(value) || 1)
    if ('STLM@P'.includes(letter)) this.#seen.moves = true
    else if ('Hf'.includes(letter)) {
      this.#go(first, second - 1)
      this.#isPlaced = true
    } else if (letter === 'd') this.#goToRow(first)
    else if ('G`'.includes(letter)) this.#go(this.#row, first - 1)
    else if (letter === 'A') this.#go(this.#below(-first), this.#column)
    else if (letter === 'B') this.#go(this.#below(first), this.#column)
    else if (letter === 'C') this.#go(this.#row, this.#beside(first))
    else if (letter === 'D') this.#go(this.#row, this.#beside(-first))
    else if (letter === 'E') this.#go(this.#below(first), 0)
    else if (letter === 'F') this.#go(this.#below(-first), 0)
    else if (letter === 's' && middle === '') this.#save()
    else if (letter === 'u' && middle === '') this.#restore()
    else if (letter === 'g') this.#hasOwnTabs = true
    else if (letter === 'r') {
      this.#hasMargins = first > 1 || (middle.includes(';') && second > 1 && second < this.#stdout.rows)
      this.#go(1, 0)
    } else if (letter === 'b') {
      // The last letter again, and nobody here remembers it.
      this.#seen.flows = true
      this.#go(null, null)
    } else if ('JK'.includes(letter)) this.#erase(letter === 'J', Number(middle) || 0)
    // What does not move the cursor in tmux.
    else if (!'Xacemnpqt'.includes(letter)) this.#go(null, null)
  }

  #takeMode(isOn, middle) {
    const modes = middle.startsWith('?') ? middle.slice(1).split(';') : []
    if (modes.includes('6')) {
      this.#isOrigin ||= isOn
      this.#go(1, 0)
    }
    const screen = modes.find((mode) => mode === '1049' || mode === '1047' || mode === '47')
    if (screen === undefined) return
    // The cursor stays where it is, but one of these takes it back.
    if (isOn) this.#main = this.cursor
    else if (screen === '1049') this.#goTo(this.#main)
    this.isAlternate = isOn
    this.#seen.enters ||= isOn
    if (isOn) this.#coverAll()
  }
}

/**
 * The part of the screen that a program has in tmux. The terminal finds it by two marks, one in its first cell and one in
 * its last, which tmux moves along with the text. The program knows nothing of them and writes over them, so they are put
 * there again behind whatever it writes.
 */
class ScreenPart {
  #stdout
  #system
  #tmux
  /** By chance, and others for each size and each monitor: tmux leaves old marks in other places, and none may pass for a new one. */
  #marks = ''
  /** Who gets to know of it, between `show` and `hide`. */
  #monitor = null
  /** What they know. */
  #told = null
  /** Follows the program while we talk through its terminal, and while there may be marks. */
  #output = null
  #isTalking = false
  /** The marks belong there now. */
  #hasMarks = false
  /** The size of the part whose marks can be seen now. */
  #standing = null
  /** They have been put on this screen before, though they may just have been taken away. */
  #hasStood = false
  /** The same for the main screen, while the program is on the other one. */
  #wasOnMain = false
  /** The program has come back to a main screen that never had any: what stands there is from before the program. */
  #isBare = false
  #isDue = false
  /** They went along with the last write of the program. */
  #isFresh = false
  /** Ends the time in which marks wait for the cursor to be free. */
  #cancelWait = null
  /** They have waited long enough, so the program is of those that never set it free. */
  #hasWaited = false
  /** What is meant for the terminal, and would land in the middle of a sequence of the program. */
  #unsaid = []
  #cancelSaying = null
  /** Whoever writes to a terminal that has gone gets an error, and the program would have to hear it. */
  #isGone = false
  /** Where the cursor is, while something is written in front of what the program writes: the output has been read further already. */
  #before = null
  /** Past everything that follows the program. */
  #write
  #unwatch = () => undefined
  #undo = []

  constructor({ stdout, system, tmux }) {
    this.#stdout = stdout
    this.#system = system
    this.#tmux = tmux
    this.#write = (text) => { stdout.write(text) }
  }

  /** There are cells for marks, and not a file. */
  get isThere() {
    const { isTTY, columns, rows } = this.#stdout
    return Boolean(isTTY && columns > 0 && rows > 0)
  }

  write(text) {
    if (this.#stdout.writable === false || this.#isGone) return
    this.#write(text)
    if (text.includes('\x1b7')) this.#output?.borrowed(this.#before)
  }

  /** The keyboard has ended, and so has the screen. */
  lose() {
    this.#isGone = true
  }

  /** From now on something is said through the terminal, or not any more. */
  talk(isOn) {
    this.#isTalking = isOn
    if (isOn) this.#watch()
    else {
      this.flush()
      this.#rest()
    }
  }

  /** Something for the terminal. Never in the middle of what the program writes, but it does not wait for ever, and nothing gets ahead of it. */
  say(text) {
    this.#unsaid.push(text)
    if (this.#output?.isWhole !== false) this.flush()
    else this.#cancelSaying ??= this.#system.after(WHOLE_MS, () => { this.flush() })
  }

  flush() {
    this.#cancelSaying?.()
    this.#cancelSaying = null
    for (const text of this.#unsaid.splice(0)) this.write(text)
  }

  /** What the monitor has to know of it, with new marks. */
  describe() {
    this.#marks = this.#system.chance(2 * MARK_DIGITS)
    this.#told = { marks: this.#marks, cols: this.#stdout.columns || 80, rows: this.#stdout.rows || 24 }
    return this.#told
  }

  /** Tells the monitor at once, and writes the marks as soon as tmux has said whether it has letters for them. */
  show(monitor) {
    const stdout = this.#stdout
    this.#monitor = monitor
    this.#tell()
    // Before the program draws anew.
    const resized = () => { this.#resized() }
    stdout.prependListener?.('resize', resized)
    this.#undo = [() => { stdout.off?.('resize', resized) }, this.#system.onEnd(stdout, () => { this.hide() })]
    if (!this.isThere) return
    this.#watch()
    const { writes } = this.#output
    void this.#tmux.look().then(() => {
      if (this.#monitor !== monitor || !this.#tmux.isUtf8) return
      // Whatever the program has written meanwhile, tmux may have read it or not.
      this.#output.learn(this.#tmux.isAlternate, this.#output.writes === writes ? this.#tmux.cursor : null)
      this.#hasMarks = true
      this.#hasStood = false
      this.#wasOnMain = false
      this.#isBare = false
      this.#put()
    })
  }

  /** Takes them away. At any time, and as often as one likes. */
  hide() {
    if (this.#monitor === null) return
    this.#monitor = null
    this.#told = null
    this.#isFresh = false
    this.#erase()
    this.#hasMarks = false
    this.#endWait()
    this.#hasWaited = false
    for (const undo of this.#undo.splice(0)) undo()
    this.#rest()
  }

  #tell() {
    const { columns, rows } = this.#stdout
    if (this.#told !== null && this.#told.cols === (columns || 80) && this.#told.rows === (rows || 24)) return
    this.#monitor.tell('part.set', this.describe())
  }

  /** From now on every write of the program is followed. */
  #watch() {
    if (this.#output !== null) return
    const stdout = this.#stdout
    const { write } = stdout
    const isItsOwn = Object.hasOwn(stdout, 'write')
    const output = new OutputWatch(stdout)
    const follow = (chunk, ...rest) => {
      // Somebody has put a write of their own in front of this one, and it could not be taken out.
      if (this.#output !== output) return write.call(stdout, chunk, ...rest)
      const whole = this.#follow(chunk, rest[0])
      this.#putSoon()
      const isTaken = write.call(stdout, whole, ...rest)
      if (this.#unsaid.length > 0 && output.isWhole) this.flush()
      this.#rest()
      return isTaken
    }
    this.#output = output
    this.#write = (text) => { write.call(stdout, text) }
    stdout.write = follow
    this.#unwatch = () => {
      this.#output = null
      this.#write = (text) => { stdout.write(text) }
      if (stdout.write !== follow) return
      if (isItsOwn) stdout.write = write
      else delete stdout.write
    }
  }

  /** Before the program writes. Gives what is to be written instead. */
  #follow(chunk, encoding) {
    this.#isFresh = false
    if (typeof chunk !== 'string' && !ArrayBuffer.isView(chunk)) return chunk
    const { isAlternate, cursor } = this.#output
    const seen = this.#output.read(chunk, encoding)
    const makeWay = () => {
      this.#before = cursor
      this.#makeWay(isAlternate, seen)
      this.#before = null
    }
    if (typeof chunk === 'string' && typeof encoding === 'string' && !/^utf-?8$/i.test(encoding)) {
      makeWay()
      return chunk
    }
    if (!this.#hasMarks || !seen.isPage) {
      makeWay()
      return this.#withReturn(chunk)
    }
    const ahead = this.#gather(makeWay)
    const whole = this.#withReturn(chunk)
    const behind = this.#gather(() => { this.#putAlong() })
    return typeof whole === 'string' ? ahead + whole + behind : Buffer.concat([Buffer.from(ahead), whole, Buffer.from(behind)])
  }

  /** The same, and where the program goes back to a place that it has saved it finds that, though marks have needed the room since. */
  #withReturn(chunk) {
    const missing = this.#output.takeReturn()
    if (typeof chunk === 'string') return missing === null ? chunk : chunk.slice(0, missing.at) + missing.words + chunk.slice(missing.at)
    const bytes = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
    return missing === null ? bytes : Buffer.concat([bytes.subarray(0, missing.at), Buffer.from(missing.words), bytes.subarray(missing.at)])
  }

  /** What `run` would have written. */
  #gather(run) {
    const write = this.#write
    let gathered = ''
    this.#write = (text) => { gathered += text }
    run()
    this.#write = write
    return gathered
  }

  #rest() {
    if (!this.#isTalking && this.#monitor === null && this.#output !== null && !this.#output.owes) this.#unwatch()
  }

  /** Whether marks may be written behind what the program has written so far. */
  get #mayWrite() {
    const { isWhole, isAtEdge, isFree } = this.#output
    return isWhole && !isAtEdge && (isFree || this.#hasWaited)
  }

  /** Before the program writes: no mark may be carried off, nor stay on a screen that is left. Afterwards it may be too late. */
  #makeWay(wasAlternate, { moves, flows, enters }) {
    const { isAlternate } = this.#output
    if (enters && wasAlternate !== true) {
      this.#wasOnMain = this.#hasStood
      this.#hasStood = false
      this.#isBare = false
    }
    if (wasAlternate !== false && isAlternate === false) {
      // They go with that screen.
      this.#standing = null
      this.#isBare = !this.#wasOnMain
      this.#hasStood = this.#wasOnMain
    } else if (moves || flows || enters || !this.#mayWrite) this.#erase()
  }

  #putSoon() {
    if (this.#isDue || !this.#hasMarks) return
    this.#isDue = true
    this.#system.soon(() => {
      this.#isDue = false
      this.#put()
    })
  }

  #put() {
    if (!this.#hasMarks) return
    const { isFree } = this.#output
    if (isFree) this.#hasWaited = false
    const mayWrite = this.#mayWrite
    this.#output.endTurn()
    if (this.#isBare || !this.isThere) return
    if (!mayWrite) {
      if (!isFree) this.#wait()
      return
    }
    this.#endWait()
    if (!this.#isFresh) this.#lay()
  }

  /**
   * A whole page has taken both of them away. Until the end of the turn a busy computer may stop the program, and the terminal
   * would have a page without its light. So they go along with that very write.
   */
  #putAlong() {
    if (!this.#mayWrite || this.#isBare || !this.isThere) return
    this.#lay()
    this.#isFresh = true
  }

  #lay() {
    const { columns: cols, rows } = this.#stdout
    this.#inCells(HIDDEN, [[1, 1, markOf(this.#marks.slice(0, MARK_DIGITS))], [rows, cols, markOf(this.#marks.slice(MARK_DIGITS))]])
    this.#standing = { cols, rows }
    this.#hasStood = true
  }

  /**
   * The program has saved the cursor and wants to come back to it, or nobody knows where it is. Both are over soon, or never:
   * some save it again and again. These wait once and not each time, or the light would go on and off.
   */
  #wait() {
    this.#cancelWait ??= this.#system.after(this.#output.hasSaved ? SAVED_MS : FREE_MS, () => {
      this.#cancelWait = null
      this.#hasWaited = true
      this.#put()
    })
  }

  #endWait() {
    this.#cancelWait?.()
    this.#cancelWait = null
  }

  #erase() {
    if (this.#standing === null) return
    const { cols, rows } = this.#standing
    this.#standing = null
    this.#inCells(PLAIN, [[1, 1, ' '], [rows, cols, ' ']])
  }

  #inCells(look, cells) {
    this.write(inCells(look, ...cells))
  }

  /** Before the program draws: the marks of the size before are somewhere, and new ones come. */
  #resized() {
    const { columns: cols, rows } = this.#stdout
    const before = this.#standing
    if (this.#told?.cols === cols && this.#told.rows === rows) return
    this.#isFresh = false
    if (before !== null) {
      const cells = this.#oldMarks(before, { cols, rows })
      if (cells.length > 0) this.#inCells(PLAIN, cells.map((cell) => [...cell, ' ']))
      this.#standing = { cols, rows }
    }
    this.#tell()
    this.#putSoon()
  }

  /**
   * Where old marks are, `[row, column]`, as far as that is certain. The alternate screen stays as it is, and is cut or gets
   * new cells. On the main one tmux wraps rows anew and takes some from the history or puts them there, so it has to be asked.
   * What has gone into the history stays there.
   */
  #oldMarks(before, now) {
    const { isAlternate } = this.#output
    if (isAlternate === false) {
      const rows = this.#tmux.rows((text) => { this.write(text) })
      if (rows !== null) return rows.flatMap((text, row) => columnsOfMarks(text).map((column) => [row + 1, column]))
    }
    const isSame = before.cols === now.cols && before.rows === now.rows
    // Without a tmux that can be asked: the last row of the main screen stays the last, unless it is another number of rows.
    const isSure = isAlternate === true ? before.rows <= now.rows : before.rows === now.rows
    return isSure && !isSame && before.cols <= now.cols ? [[before.rows, before.cols]] : []
  }
}

/** The first version of the protocol that knows of parts. */
const PARTS_SINCE = 2

/**
 * For a program that uses `connect` and may run in tmux: tells the monitor which part of the screen it has, and marks that
 * by two cells. Gives a function that takes the marks away. Null when the monitor is too old, so that scenes would lie anywhere.
 */
export function markPart(monitor, { env: given, stdout = process.stdout } = {}, system = SYSTEM) {
  const env = environmentOf(stdout, given, system)
  if (!isInTmux(env)) return () => undefined
  if (monitor.protocol < PARTS_SINCE) return null
  const part = new ScreenPart({ stdout, system, tmux: new Tmux(env, system) })
  part.show(monitor)
  monitor.on('close', () => { part.hide() })
  return () => { part.hide() }
}

// --- The conversation ---

/** Forms of what comes from a keyboard, behind their ESC. */
const behindEscape = (...forms) => forms.map((form) => `\\x1b${form}`).join('|')
/** One thing that was typed after the other, by the names of these groups. What fits none of them is an order. */
const TYPED = new RegExp([
  // tmux tells it in the old form to programs that know no other: button, column and row are letters.
  `(?<mouse>${behindEscape('\\[<(?<button>\\d+);\\d+;\\d+(?<way>[Mm])', '\\[M(?<old>[^])[^]{2}')})`,
  // Who the terminal is, its modes, the focus, strings, and the ends of a paste, which tmux wants for itself. And what tmux answers itself: where the cursor is, how it goes, a size.
  `(?<report>${behindEscape('\\[20[01]~', '\\[[?>=][\\d;]*(?:[cu]|\\$y)', '\\[[IO]', '\\[[\\d;]*[Rnt]', '[\\]P_][^\\x07\\x1b]*(?:\\x07|\\x1b\\\\)')})`,
  `(?<key>${behindEscape('[[O][A-D]')}|[\\r\\t\\x7f]|\\P{Cc})`,
  `${behindEscape('\\[[0-?]*[ -/]*[@-~]', 'O[^\\x1b]', '[^\\x1b[\\]P_O]')}|[^]`,
].join('|'), 'gu')

/** What a click counts as: 'nothing' while the pointer only moves, and with a right button that goes down a menu may open. */
function readMouse({ button, way, old }) {
  const code = old === undefined ? Number(button) : old.codePointAt(0) - 32
  const isMotion = code >= 35 && code < 64 && (code & 3) === 3
  return { is: isMotion ? 'nothing' : 'order', opens: way !== 'm' && code < 32 && (code & 3) === 2 }
}

/**
 * Counts what the player types into this program, one by one: keys, and what may have been an order to tmux, such as Esc, Ctrl
 * or Option with a letter, a function key, a click. The terminal counts it before it gets to tmux, by the same rule, and so
 * it knows what has come here. Exported for its test, and no part of the interface.
 */
export class TypedCount {
  keys = 0
  orders = 0
  /** The last one may wait for more: a prefix for its key, a menu for a choice. That belongs to it, whatever it is. */
  #isOpen = false

  /** Gives whether there was anything to count. Where no marks can be written nobody knows what the mouse has hit, so it does not count. */
  read(text, hasMarks) {
    const before = this.keys + this.orders
    for (const { groups } of text.matchAll(TYPED)) {
      if (groups.report !== undefined || (groups.mouse !== undefined && !hasMarks)) continue
      const { is, opens } = groups.mouse === undefined ? { is: groups.key === undefined ? 'order' : 'key', opens: groups.key === undefined } : readMouse(groups)
      if (is === 'nothing') continue
      if (is === 'order' || this.#isOpen) this.orders += 1
      else this.keys += 1
      this.#isOpen = opens
    }
    return this.keys + this.orders > before
  }

  /** A new conversation begins, but a prefix still waits for its key. */
  reset() {
    this.keys = 0
    this.orders = 0
  }
}

/** Whether only a player can have sent this: letters, Enter, Tab, Backspace and arrows, and nothing else. */
const isTyped = (text) => text !== '' && [...text.matchAll(TYPED)].every(({ groups }) => groups.key !== undefined)

/** In tmux: so often at most the terminal hears what is typed here. */
const TYPED_MS = 150
/** After so long without a word of the terminal the next key makes sure that it is still there. */
const QUIET_MS = 10_000
/** tmux loses words while it draws anew, and it does that just when a pane has got another size. So the size is said again after these times. */
const SIZE_AGAIN_MS = [40, 80, 120, 160, 200, 250, 300, 350, 400, 500, 700, 1_000]
const PROOF_MS = 5_000

/**
 * Asks for the monitor through the terminal, and talks to it there. `changed` gets a monitor each time there is one, and
 * undefined when it has gone without our doing; `began` hears that we read the answers from now on, `ended` that we do
 * not ask any more. `tmux` and `part` are null when there is no tmux on the way.
 */
function askTerminal({ name, stdin, stdout, reader, system, tmux, part, changed, began, ended }) {
  /** Only the terminal ever gets to see it, and only in `open`. Before that it sees the seal. */
  const key = system.chance(32)
  const seal = digest(key)
  const tag = seal.slice(0, 8)
  /** With what we talk: from `open` on until one side says that it is over. */
  let secret = null
  /** All of `open`, since in tmux it may have to be said again. */
  let opening = ''
  /** So many calls there were with this secret. The terminal misses one that got lost. */
  let calls = 0
  let light = null
  let isAsking = false
  /** There is a Retro-Term, so it will answer sooner or later. */
  let isKnown = false
  let tries = 0
  let isOver = false
  /** In tmux: the next key that is typed into the program says that its pane is active. */
  let isWaitingForKey = false
  /** Counts what is begun in tmux, so that an answer that comes too late starts nothing. */
  let round = 0
  /** The one in which the last key has come here: while tmux is still being asked nobody waits for it yet. */
  let typedIn = -1
  /** In tmux: what was typed here, since `open`. */
  const typed = new TypedCount()
  /** There is more than the terminal knows of. */
  let hasTyped = false
  let saidTypedAt = Number.NEGATIVE_INFINITY
  /** Of the last line that the terminal has said. It wants that back, to know that its lines come here. */
  let receipt = '0'
  let cancelReceipt = null
  /** The last call that has said where our part is, for as long as it may have got lost. */
  let sizeCall = null
  let heardAt = 0
  let cancelLook = () => undefined
  let cancelHere = () => undefined
  let cancelTyped = null
  let cancelProof = null
  let cancelEnd = null

  const write = (words, behind = '') => {
    if (stdout.writable === false) return
    const text = `${START}${words}${ST}${behind}`
    if (tmux === null) stdout.write(text)
    else part.say(tmux.wrap(text))
  }
  const sayHere = () => {
    write(`here;${secret};${calls};${typed.keys};${typed.orders};${receipt}`)
    if (hasTyped) saidTypedAt = system.now()
    hasTyped = false
    cancelReceipt?.()
    cancelReceipt = null
  }
  /** A second after the last word there is another one. */
  const stayHeard = () => {
    cancelHere()
    cancelHere = system.after(HERE_MS, () => {
      if (tmux !== null && light === null) write(opening)
      else sayHere()
      stayHeard()
    })
  }
  const sayBye = () => {
    if (secret === null) return
    const bye = `${START}bye;${secret}${ST}`
    if (tmux === null) write(`bye;${secret}`)
    else {
      part.flush()
      tmux.end((text) => { part.write(text) }, tmux.wrap(bye))
    }
  }
  const cancelExit = tmux === null ? system.onExit(stdout, sayBye) : () => undefined

  const stop = () => {
    if (isOver) return
    isOver = true
    isAsking = false
    isWaitingForKey = false
    cancelLook()
    cancelHere()
    cancelExit()
    part?.talk(false)
    void tmux?.putBack().then((isBack) => { if (isBack) cancelEnd?.() })
    ended()
  }

  /** There is a Retro-Term, and it has not answered. The next key is a reason to try again. */
  const waitForKey = () => {
    tries = 0
    isWaitingForKey = true
  }

  const hello = () => {
    cancelLook()
    isAsking = true
    tries += 1
    began()
    reader.turn(true)
    // All of it before the question: the answer may be there before write() returns.
    if (tmux !== null) {
      part.talk(true)
      cancelLook = tries < MOST_TRIES ? system.after(AGAIN_MS, ask) : system.after(ANSWER_MS, isKnown ? waitForKey : stop)
      write(`hello;${CONVERSATION};${seal};tmux`)
      return
    }
    const isFirst = !isKnown
    cancelLook = isFirst ? system.after(ANSWER_MS, stop) : system.after(AGAIN_MS, tries < MOST_TRIES ? ask : stop)
    if (isFirst) reader.expectReport()
    write(`hello;${CONVERSATION};${seal}`, isFirst ? WHO_IS_THERE : '')
  }

  /** tmux gives the answer to the pane that is active. While that is not ours, it would be typed into a shell. */
  const askInTmux = async (hasKey) => {
    const mine = (round += 1)
    const mayAsk = (isActive) => isActive === true || (isActive === null && (hasKey || typedIn === mine))
    let isActive = await tmux.look()
    if (mine !== round || isOver) return
    if (tmux.isScreen) {
      stop()
      return
    }
    if (mayAsk(isActive) && cancelEnd === null) {
      cancelEnd = system.onEnd(stdout, () => {
        sayBye()
        tmux.end((text) => { part.write(text) })
      })
      await tmux.letThrough()
      isActive = await tmux.look()
      if (mine !== round || isOver) return
    }
    if (mayAsk(isActive)) hello()
    else isWaitingForKey = true
  }

  function ask() {
    if (isOver) return
    cancelLook()
    if (!stdin.isRaw) cancelLook = system.after(RAW_LOOK_MS, ask)
    else if (tmux === null) hello()
    else void askInTmux(false)
  }

  /** Whoever hears this is active, and there is no need to ask tmux. */
  const askAtOnce = () => {
    if (stdin.isRaw) hello()
    else ask()
  }

  /** The conversation is over; `goOn` says what comes then. The monitor that the program has is closed first. */
  const leave = (goOn) => {
    const left = light
    const isWanted = left?.monitor.isOpen === true
    light = null
    secret = null
    sizeCall = null
    cancelHere()
    cancelReceipt?.()
    cancelReceipt = null
    cancelProof?.()
    cancelProof = null
    part?.hide()
    left?.closed()
    // Whoever has closed it knows, and wants no other.
    if (left !== null && !isWanted) stop()
    else goOn()
    if (isWanted) changed(undefined)
  }

  const saySize = (call) => {
    sizeCall = call
    write(call)
    for (const [index, wait] of SIZE_AGAIN_MS.entries()) {
      system.after(wait, () => {
        if (sizeCall !== call) return
        write(call)
        if (index === SIZE_AGAIN_MS.length - 1) sizeCall = null
      })
    }
  }

  const shine = (greeting) => {
    const handlers = { read: () => undefined, closed: () => undefined }
    const finish = () => {
      if (light?.handlers !== handlers) return
      sayBye()
      leave(stop)
    }
    const wire = {
      get isOpen() {
        return light?.handlers === handlers
      },
      encode: (message) => checked(inAscii({ jsonrpc: '2.0', ...message })),
      write(line) {
        calls += 1
        const call = `call;${secret};${calls};${line}`
        if (tmux !== null && line.includes('"method":"part.set"')) saySize(call)
        else {
          // With the same number as before: for the terminal it is still one call, and none is missing in front of this one.
          if (sizeCall !== null) write(sizeCall)
          write(call)
        }
        stayHeard()
      },
      follow: (given) => { Object.assign(handlers, given) },
      end: () => undefined,
      allAnswered: finish,
      cut: finish,
    }
    const monitor = new Monitor(wire, greeting)
    light = { monitor, handlers, closed: () => { handlers.closed() } }
    part?.show(monitor)
    changed(monitor)
  }

  const open = (given) => {
    if (!isAsking) return
    isAsking = false
    isWaitingForKey = false
    isKnown = true
    round += 1
    tries = 0
    cancelLook()
    secret = digest(key + given)
    calls = 0
    typed.reset()
    hasTyped = false
    receipt = '0'
    opening = `open;${secret};${key};${inAscii({ name, protocol: PROTOCOL, part: part?.describe() ?? null })}`
    write(opening)
    stayHeard()
  }

  const hear = (line) => {
    if (light !== null) {
      light.handlers.read(`${line}\n`)
      return
    }
    if (secret === null) return
    let message
    try {
      message = JSON.parse(line)
    } catch {
      return
    }
    if (message?.id !== 'open') return
    if (message.result) shine(message.result)
    else leave(stop)
  }

  /**
   * The terminal cannot see who gets what is typed: another pane, a menu of tmux, or tmux itself, which waits for a second key.
   * Only what has come here tells.
   */
  const tellTyped = () => {
    if (cancelTyped !== null) return
    const wait = saidTypedAt + TYPED_MS - system.now()
    if (wait <= 0) sayHere()
    else {
      cancelTyped = system.after(wait, () => {
        cancelTyped = null
        if (hasTyped && secret !== null) sayHere()
      })
    }
  }

  /** Within a second, whatever else is said meanwhile, and once for all lines that come until then. */
  const keepReceipt = (given) => {
    receipt = given
    cancelReceipt ??= system.after(HERE_MS, sayHere)
  }

  /** The terminal with the light may have left tmux, and nobody would say so. Another one may be there instead. */
  const makeSure = () => {
    if (light?.monitor.isOpen !== true || cancelProof !== null || system.now() - heardAt < QUIET_MS) return
    cancelProof = system.after(PROOF_MS, () => { leave(ask) })
    light.monitor.get().catch(() => undefined)
  }

  return {
    start: ask,
    /** Something the terminal has said. What has another tag was meant for another program. */
    said(words) {
      const [, word, mine, rest] = SAID.exec(words) ?? []
      if (mine !== tag) return
      heardAt = system.now()
      cancelProof?.()
      cancelProof = null
      if (word === 'end') {
        if (secret !== null) leave(rest === 'gone' ? askAtOnce : stop)
      } else if (word === 'say') {
        const [, given, encoded] = /^([0-9a-f]{8}):(.*)$/.exec(rest) ?? []
        if (encoded === undefined || secret === null) return
        keepReceipt(given)
        const line = Buffer.from(encoded, 'base64url').toString()
        // Until its receipt is back the terminal says nothing else. Within a text the quotes would be written otherwise.
        if (line.includes('"method":"waiting"')) sayHere()
        else hear(line)
      } else if (/^[0-9a-f]{32}$/.test(rest)) open(rest)
    },
    /** It has said who it is. */
    reported() {
      if (isAsking && !isKnown) stop()
    },
    /** A piece of what comes from the keyboard, without the answers. */
    typed(bytes) {
      if (tmux === null || isOver) return
      const text = String(bytes)
      const isNew = typed.read(text, tmux.isUtf8)
      if (secret !== null) {
        if (isNew) {
          hasTyped = true
          tellTyped()
        }
        if (isTyped(text)) makeSure()
      } else if (stdin.isRaw && isTyped(text)) {
        if (isWaitingForKey) {
          isWaitingForKey = false
          void askInTmux(true)
        } else typedIn = round
      }
    },
    /** The keyboard is gone, and with it the way back: whoever waits for an answer gets none. */
    lost: () => { leave(stop) },
    async close() {
      if (light !== null) await light.monitor.close()
      sayBye()
      secret = null
      stop()
      await tmux?.putBack()
    },
  }
}

/** Keeps the socket of the channel this program runs in. Resolves with false when there is none to be had, and the terminal should be asked. */
function keepSocket({ name, env, system, part, changed, ended }) {
  let monitor
  let isOver = false
  let cancelLook = () => undefined

  const stop = () => {
    isOver = true
    cancelLook()
  }
  const lookAgain = () => {
    if (!isOver) cancelLook = system.after(SOCKET_LOOK_MS, () => { void look() })
  }
  /** Whoever answers this is a Retro-Term with too much to do. Everything else is as good as no socket. */
  const isBusy = ({ code }) => typeof code === 'number' && code !== -32002

  const look = async (isFirst = false) => {
    let found
    try {
      found = await connect({ name, env })
    } catch (error) {
      if (isFirst && !isBusy(error)) return false
      lookAgain()
      return true
    }
    // In tmux the scenes of an older monitor would lie anywhere.
    const isTooOld = part !== null && found.protocol < PARTS_SINCE
    if (isOver || isTooOld) {
      await found.close()
      if (isFirst && isTooOld) return false
      lookAgain()
      return true
    }
    monitor = found
    part?.show(found)
    found.on('close', ({ expected }) => {
      monitor = undefined
      part?.hide()
      if (isOver) return
      if (expected) {
        stop()
        ended()
        return
      }
      lookAgain()
      changed(undefined)
    })
    changed(found)
    return true
  }

  return {
    found: look(true),
    async close() {
      stop()
      await monitor?.close()
    },
  }
}

/**
 * Finds the monitor wherever it is: the socket when this program runs in Retro-Term, and else through the terminal, when
 * the player sits in front of one far away. `input` is what the player types, without what the monitor answers.
 */
export function followMonitor({ name = '', env: given, stdin = process.stdin, stdout = process.stdout } = {}, listener = () => undefined, system = SYSTEM) {
  const env = environmentOf(stdout, given, system)
  const tmux = isInTmux(env) ? new Tmux(env, system) : null
  const part = tmux === null ? null : new ScreenPart({ stdout, system, tmux })
  const about = { name: String(name).slice(0, NAME_LENGTH), env, stdin, stdout, system, tmux, part, changed: (monitor) => { listener(monitor) } }
  let terminal = null
  let isAttached = false
  let isOver = false
  /** Answers of the terminal may come. */
  let isTalking = false
  let hasEnded = false

  const input = new Readable({ read: () => { tend() } })
  const reader = new AnswerReader({
    clock: system,
    typed(bytes) {
      input.push(bytes)
      terminal?.typed(bytes)
    },
    said: (words) => { terminal?.said(words) },
    reported: () => { terminal?.reported() },
  })

  const onData = (chunk) => {
    const encoding = typeof chunk === 'string' ? stdin.readableEncoding ?? 'utf8' : null
    if (encoding !== null && input.readableEncoding === null) input.setEncoding(encoding)
    reader.read(encoding === null ? chunk : Buffer.from(chunk, encoding))
  }
  /** When the terminal has gone there is a signal on its way, too, and that goes first: it ends the program. */
  const loseKeyboard = (endInput) => {
    if (hasEnded) return
    hasEnded = true
    // Unless it is raw, Ctrl+D ends it as well.
    if (stdin.isTTY && stdin.isRaw) part?.lose()
    system.soon(() => {
      terminal?.lost()
      endInput()
    })
  }
  const onEnd = () => {
    if (!hasEnded) reader.end()
    loseKeyboard(() => { input.push(null) })
  }
  const onError = (error) => { loseKeyboard(() => { input.destroy(error) }) }

  const isWanted = () => (input.listenerCount('data') > 0 && !input.isPaused()) || input.listenerCount('readable') > 0
  /** Somebody has to listen to the keyboard while there is a conversation, or while the program wants to know what is typed. */
  function tend() {
    const isNeeded = isTalking || isWanted()
    if (isNeeded === isAttached) return
    isAttached = isNeeded
    const how = isNeeded ? 'on' : 'off'
    stdin[how]('end', onEnd)
    stdin[how]('close', onEnd)
    stdin[how]('error', onError)
    stdin[how]('data', onData)
    // Once it was paused, a listener alone does not set it going again.
    if (isNeeded) stdin.resume()
    else stdin.pause()
  }
  input.on('resume', tend)
  input.on('pause', tend)
  if (stdin.readableEncoding) input.setEncoding(stdin.readableEncoding)

  const began = () => {
    isTalking = true
    tend()
  }
  const ended = () => {
    isOver = true
    isTalking = false
    system.after(LATE_MS, () => { reader.turn(false) })
    tend()
  }
  const startTerminal = () => {
    if (isOver || !stdin.isTTY || !stdout.isTTY) return
    if (part !== null && (!part.isThere || tmux.isScreen)) return
    terminal = askTerminal({ ...about, reader, began, ended })
    terminal.start()
  }

  const socket = isRetroTerm(env) ? keepSocket({ ...about, ended }) : null
  if (socket === null) startTerminal()
  else void socket.found.then((isThere) => { if (!isThere) startTerminal() })

  return {
    input,
    /** Leaves the monitor and asks for no other. `input` goes on. */
    async close() {
      isOver = true
      await Promise.all([socket?.close(), terminal?.close()])
      tend()
    },
  }
}
