import { readFile } from 'node:fs/promises'
import { createConnection, type Socket } from 'node:net'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import type { Terminal } from './terminal'

/** Where a program of one channel finds the monitor. */
export interface Door {
  readonly socket: string
  readonly token: string
}

/** Asks the shell of the channel shown, as only its programs can. */
export async function readDoor(term: Terminal, name = 'door'): Promise<Door> {
  await term.run(`print -r -- $RETRO_TERM_SOCKET $RETRO_TERM_TOKEN > ${name}`)
  const [socket = '', token = ''] = (await readFile(join(term.dirs.home, name), 'utf8')).trim().split(' ')
  return { socket, token }
}

export interface Reply {
  readonly id?: number | null
  readonly method?: string
  readonly result?: unknown
  readonly error?: { readonly code: number; readonly message: string }
}

/** A program that speaks the protocol by hand, outside of the app. */
export class Program {
  readonly socket: Socket
  isOpen = true
  #text = ''
  #calls = 0

  constructor(door: Pick<Door, 'socket'>) {
    this.socket = createConnection(door.socket)
    this.socket.setEncoding('utf8')
    this.socket.on('error', () => undefined)
    this.socket.on('data', (piece: string) => { this.#text += piece })
    this.socket.on('close', () => { this.isOpen = false })
  }

  get replies(): Reply[] {
    return this.#text.split('\n').slice(0, -1).map((line) => JSON.parse(line) as Reply)
  }

  say(text: string): void {
    this.socket.write(text)
  }

  /** Returns the id of the call. */
  call(method: string, params?: unknown): number {
    this.#calls += 1
    this.say(`${JSON.stringify({ jsonrpc: '2.0', id: this.#calls, method, params })}\n`)
    return this.#calls
  }

  async reply(id: number | null): Promise<Reply> {
    let found: Reply | undefined
    await expect.poll(() => (found = this.replies.find((reply) => reply.id === id)), { message: `an answer to ${id}` }).toBeDefined()
    return found ?? {}
  }

  /** Main takes a client in on its own; that it goes on listening shows that it did. */
  async expectWelcome(token: string): Promise<void> {
    this.call('hello', { token, name: 'test' })
    expect((await this.reply(this.call('knock'))).error?.code).toBe(-32601)
  }

  async expectGone(): Promise<void> {
    await expect.poll(() => this.isOpen).toBe(false)
  }
}
