import type { Base64Stream } from './base64-stream'
import type { PayloadReader } from './stream-scanner'

export interface Base64ReaderOptions {
  readonly allowance: PayloadReader['allowance']
  /** Null for data nobody needs. */
  readonly stream: Base64Stream | null
  readonly end: PayloadReader['end']
  readonly drop: () => string
}

const BASE64 = /[A-Za-z0-9+/=]*/y

function skip(text: string, from: number, to: number): number {
  BASE64.lastIndex = from
  return Math.min(to, from + (BASE64.exec(text)?.[0].length ?? 0))
}

/** Reads the data of a sequence that carries base64. */
export const base64Reader = ({ allowance, stream, end, drop }: Base64ReaderOptions): PayloadReader => ({
  allowance,
  read: (text, from, to) => (stream === null ? skip(text, from, to) : stream.push(text, from, to)),
  end,
  drop,
})
