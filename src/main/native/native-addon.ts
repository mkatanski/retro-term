import { createRequire } from 'node:module'
import { join } from 'node:path'

/**
 * What an Apple event says, in the terms of JavaScript. Types and codes are Apple's four characters. A code is a word
 * of a dictionary; `fields` belong to a record, and are empty for a type that the addon does not translate.
 */
export type AppleValue =
  | null
  | boolean
  | number
  | string
  | readonly AppleValue[]
  | { readonly type: string; readonly code: string }
  | { readonly type: string; readonly fields: Readonly<Record<string, AppleValue>> }

/** Where a process comes from, in process ids. */
export interface ProcessOrigin {
  /** The one that macOS holds responsible for it, and asks the user about; -1 when that cannot be told. */
  readonly responsible: number
  /** What launchd has started together with it, which macOS calls a coalition; 0 when that cannot be told. */
  readonly group: number
  /** The process itself, its parent and so on up to launchd, which is 1. Ends with -1 where they cannot be followed. */
  readonly parents: readonly number[]
  /** The file that the responsible process runs, as the kernel knows it; empty when that cannot be told. */
  readonly program: string
}

/** An event whose sender waits for the answer. */
export interface AppleEvent {
  readonly ticket: number
  /** Class and id, eight characters. */
  readonly kind: string
  /** By keyword. Null when there was more in it than the addon translates (NFR-09). */
  readonly parameters: Readonly<Record<string, AppleValue>> | null
  /** The sender, from both notes that macOS makes of it. They differ for one that sends in the name of another. */
  readonly senders: readonly ProcessOrigin[]
  /** This app. */
  readonly ours: ProcessOrigin
}

export type AppleReply = { readonly value: AppleValue } | { readonly error: { readonly number: number; readonly message: string } }

/** How a process was started. */
export interface ProcessStart {
  /** The file, by the path that it was called with. */
  readonly program: string
  /** Without the name in front of them. `ps` shows them as one text, in which one with a space looks like two. */
  readonly args: readonly string[]
  /** When, in milliseconds on the clock of Date.now(). */
  readonly at: number
}

/** The code in native/. It translates and decides nothing. */
export interface NativeAddon {
  /** From now on events of these kinds, and all others in the dictionary, go to `listener` and wait for `answer`. Once. */
  listen(kinds: readonly string[], listener: (event: AppleEvent) => void): void
  /** False when nobody waits for it any more. */
  answer(ticket: number, reply: AppleReply): boolean
  originOf(pid: number): ProcessOrigin
  /** All bytes of a shared memory object; null when it cannot be read or has more than `most`. */
  readSharedMemory(name: string, most: number): Uint8Array | null
  /** Whether there was one to take away. */
  unlinkSharedMemory(name: string): boolean
  /** Null for a process that is gone, or belongs to somebody else. */
  startedAs(pid: number): ProcessStart | null
}

/** Null when the app was built without it: everything else works all the same. */
export function loadNativeAddon(file = join(import.meta.dirname, '../native/retro-term.node')): NativeAddon | null {
  try {
    return createRequire(import.meta.url)(file) as NativeAddon
  } catch {
    return null
  }
}
