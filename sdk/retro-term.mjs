// A client for the interface of Retro-Term, docs/api.md. One file, no dependencies; types are in retro-term.d.mts.
import { Buffer } from 'node:buffer'
import { createConnection } from 'node:net'
import { performance } from 'node:perf_hooks'
import { Readable } from 'node:stream'
import { clearTimeout, setTimeout } from 'node:timers'

/** The newest version of the protocol this file knows. */
export const PROTOCOL = 1
/** Bytes of one message at most. */
export const MAX_MESSAGE = 256 * 1024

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
    })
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

/** Time, and the end of the program. No timer keeps it running. A test brings its own. */
const SYSTEM = {
  now: () => performance.now(),
  after(milliseconds, run) {
    const timer = setTimeout(run, milliseconds)
    timer.unref()
    return () => { clearTimeout(timer) }
  },
  onExit(stdout, run) {
    // Another stream belongs to a player of a server, which has many of them.
    if (stdout !== process.stdout) return () => undefined
    process.once('exit', run)
    return () => { process.off('exit', run) }
  },
}

/** tmux and screen swallow what they do not know. */
const isPlainTerminal = (stdin, stdout, env) => Boolean(stdin.isTTY && stdout.isTTY) && !env.TMUX && !/^(?:tmux|screen)/.test(env.TERM ?? '')

/**
 * Asks for the monitor through the terminal, and talks to it there. `changed` gets a monitor each time there is one, and
 * undefined when it has gone without our doing; `began` hears that we read the answers from now on, `ended` that we do
 * not ask any more.
 */
function askTerminal({ name, stdin, stdout, reader, system, changed, began, ended }) {
  /** With what we talk: from `open` on until one side says that it is over. */
  let secret = null
  let light = null
  let isAsking = false
  /** There is a Retro-Term, so it will answer sooner or later. */
  let isKnown = false
  let tries = 0
  let isOver = false
  let cancelLook = () => undefined
  let cancelHere = () => undefined

  const write = (words, behind = '') => {
    if (stdout.writable !== false) stdout.write(`${START}${words}${ST}${behind}`)
  }
  const say = (word, text = '') => {
    write(`${word};${secret}${text}`)
    cancelHere()
    cancelHere = system.after(HERE_MS, () => { say('here') })
  }
  /** At the end of the program there is no time for more. */
  const sayBye = () => {
    if (secret !== null) write(`bye;${secret}`)
  }
  const cancelExit = system.onExit(stdout, sayBye)

  const stop = () => {
    if (isOver) return
    isOver = true
    isAsking = false
    cancelLook()
    cancelHere()
    cancelExit()
    ended()
  }

  const ask = () => {
    if (isOver) return
    cancelLook()
    if (!stdin.isRaw) {
      cancelLook = system.after(RAW_LOOK_MS, ask)
      return
    }
    isAsking = true
    tries += 1
    began()
    reader.turn(true)
    // All of it before the question: the answer may be there before write() returns.
    const isFirst = !isKnown
    cancelLook = isFirst ? system.after(ANSWER_MS, stop) : system.after(AGAIN_MS, tries < MOST_TRIES ? ask : stop)
    if (isFirst) reader.expectReport()
    write(`hello;${CONVERSATION}`, isFirst ? WHO_IS_THERE : '')
  }

  /** The conversation is over; `goOn` says what comes then. The monitor that the program has is closed first. */
  const leave = (goOn) => {
    const left = light
    const isWanted = left?.monitor.isOpen === true
    light = null
    secret = null
    cancelHere()
    left?.closed()
    // Whoever has closed it knows, and wants no other.
    if (left !== null && !isWanted) stop()
    else goOn()
    if (isWanted) changed(undefined)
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
      write: (line) => { say('call', `;${line}`) },
      follow: (given) => { Object.assign(handlers, given) },
      end: () => undefined,
      allAnswered: finish,
      cut: finish,
    }
    const monitor = new Monitor(wire, greeting)
    light = { monitor, handlers, closed: () => { handlers.closed() } }
    changed(monitor)
  }

  const open = (given) => {
    if (!isAsking) return
    isAsking = false
    isKnown = true
    tries = 0
    cancelLook()
    secret = given
    say('open', `;${inAscii({ name, protocol: PROTOCOL, tmux: false })}`)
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

  return {
    start: ask,
    /** Something the terminal has said to us. */
    said(words) {
      const [word, ...rest] = words.split(':')
      if (word === 'hi' && /^[0-9a-f]{32}$/.test(rest[1] ?? '')) open(rest[1])
      else if (word === 'say') hear(Buffer.from(rest[0] ?? '', 'base64url').toString())
      else if (word === 'end' && secret !== null) leave(rest[0] === 'gone' ? ask : stop)
    },
    /** It has said who it is. */
    reported() {
      if (isAsking && !isKnown) stop()
    },
    /** The keyboard is gone, and with it the way back: whoever waits for an answer gets none. */
    lost: () => { leave(stop) },
    async close() {
      if (light !== null) await light.monitor.close()
      sayBye()
      secret = null
      stop()
    },
  }
}

/** Keeps the socket of the channel this program runs in. Resolves with false when there is none to be had, and the terminal should be asked. */
function keepSocket({ name, env, system, changed, ended }) {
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
    if (isOver) {
      await found.close()
      return true
    }
    monitor = found
    found.on('close', ({ expected }) => {
      monitor = undefined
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
export function followMonitor({ name = '', env = process.env, stdin = process.stdin, stdout = process.stdout } = {}, listener = () => undefined, system = SYSTEM) {
  const about = { name: String(name).slice(0, NAME_LENGTH), env, stdin, stdout, system, changed: (monitor) => { listener(monitor) } }
  let terminal = null
  let isAttached = false
  let isOver = false
  /** Answers of the terminal may come. */
  let isTalking = false
  let hasEnded = false

  const input = new Readable({ read: () => { tend() } })
  const reader = new AnswerReader({
    clock: system,
    typed: (bytes) => { input.push(bytes) },
    said: (words) => { terminal?.said(words) },
    reported: () => { terminal?.reported() },
  })

  const onData = (chunk) => {
    const encoding = typeof chunk === 'string' ? stdin.readableEncoding ?? 'utf8' : null
    if (encoding !== null && input.readableEncoding === null) input.setEncoding(encoding)
    reader.read(encoding === null ? chunk : Buffer.from(chunk, encoding))
  }
  const onEnd = () => {
    if (hasEnded) return
    hasEnded = true
    reader.end()
    terminal?.lost()
    input.push(null)
  }
  const onError = (error) => {
    hasEnded = true
    terminal?.lost()
    input.destroy(error)
  }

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
    if (isOver || !isPlainTerminal(stdin, stdout, env)) return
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
