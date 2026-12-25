// A client for the interface of Retro-Term, docs/api.md. One file, no dependencies; types are in retro-term.d.mts.
import { Buffer } from 'node:buffer'
import { createConnection } from 'node:net'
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
  const monitor = new Monitor(socket)
  try {
    await monitor.call('hello', { token: env.RETRO_TERM_TOKEN, name, keep, protocol: PROTOCOL })
    return monitor
  } catch (error) {
    await monitor.close()
    throw error
  }
}

class Monitor {
  /** The version of the protocol the monitor knows. */
  protocol = 0
  /** What is known of the monitor; events keep it up to date, `get()` asks for all of it. */
  state = null
  #socket
  #text = ''
  #calls = new Map()
  #lastId = 0
  #listeners = new Map()
  #closed
  #isClosing = false

  constructor(socket) {
    this.#socket = socket
    socket.setEncoding('utf8')
    socket.on('data', (text) => this.#read(text))
    // 'close' follows.
    socket.on('error', () => undefined)
    this.#closed = new Promise((resolve) => {
      socket.once('close', () => {
        const calls = [...this.#calls.values()]
        this.#calls.clear()
        for (const { reject } of calls) reject(hungUp())
        resolve()
        this.#emit('close', { expected: this.#isClosing })
      })
    })
  }

  get isOpen() {
    return !this.#isClosing && this.#socket.writable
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
    const line = encode({ id, method, params })
    if (!this.isOpen) throw hungUp()
    const result = await new Promise((resolve, reject) => {
      this.#calls.set(id, { resolve, reject })
      this.#socket.write(line)
    })
    if (method === 'hello') this.protocol = result.protocol
    if (method === 'hello' || method === 'monitor.get') this.state = result
    return result
  }

  /** The same without an answer: nobody hears whether it worked, and nothing is thrown when the monitor has gone. */
  tell(method, params) {
    const line = encode({ method, params })
    if (this.isOpen) this.#socket.write(line)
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
    this.#socket.end()
    const timer = setTimeout(() => this.#socket.destroy(), 2_000)
    await this.#closed
    clearTimeout(timer)
  }

  #read(text) {
    const lines = (this.#text + text).split('\n')
    this.#text = lines.pop()
    for (const line of lines) this.#receive(JSON.parse(line))
  }

  #receive({ id, method, params, result, error }) {
    if (method !== undefined) {
      this.#follow(method, params)
      this.#emit(method, params)
      return
    }
    const call = this.#calls.get(id)
    this.#calls.delete(id)
    if (error === undefined) call?.resolve(result)
    else call?.reject(new RetroTermError(error.message, error.code))
  }

  #follow(event, params) {
    if (this.state !== null && ['resize', 'shown', 'idle', 'values'].includes(event)) this.state = { ...this.state, ...params }
  }

  #emit(event, params) {
    for (const listener of [...(this.#listeners.get(event) ?? [])]) listener(params)
  }
}

const hungUp = () => new RetroTermError('The monitor has hung up', 'CLOSED')

function encode(message) {
  const line = `${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`
  // The monitor could not tell which call it was that it did not read to the end.
  if (Buffer.byteLength(line) > MAX_MESSAGE) throw new RetroTermError(`A message has at most ${MAX_MESSAGE} bytes`, 'TOO_LONG')
  return line
}
