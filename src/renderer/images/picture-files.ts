import type { PictureFileKind, PictureFileRequest } from '@shared/ipc'
import type { KittyControl } from './kitty-control'
import { isRaw, rawLength, readUpload, uploadRefusal, type Outcome } from './kitty-upload'

/** Pictures that a program does not send, but names a file or an object in shared memory of (IMG-11, IMG-12). */
export interface PictureFiles {
  /** Whether pictures can be sent this way, which the protocol names with a letter. */
  readonly reads: (medium: string) => boolean
  /** Why pictures cannot be sent this way; null when they can. */
  readonly refusal: (control: KittyControl) => string | null
  /** What is in the file whose path was sent. */
  readonly read: (control: KittyControl, path: Uint8Array<ArrayBuffer>) => Promise<Outcome>
}

export interface PictureFilesOptions {
  /** The user allows it. */
  readonly isOn: () => boolean
  /** Main can read shared memory. */
  readonly hasMemory: boolean
  /** Asks main, which opens and checks the file. */
  readonly read: (request: PictureFileRequest) => Promise<Uint8Array<ArrayBuffer> | null>
  /** Seconds. */
  readonly now: () => number
  readonly wait: (seconds: number) => Promise<void>
}

/** The same whatever is wrong with a file: who asks may sit at another machine and must not learn what there is here. */
const FAILURE = { error: 'EBADF:Failed to read image file' } as const
/** Every failure takes this long, seconds, so that it does not tell either how far the reading got. */
const LEAST = 0.1
/** A disk that sleeps, or a server that is gone. */
const MOST = 2
/** Seconds that the output of a program may be held up in one go, and how much of that comes back in a second (NFR-09). */
const PATIENCE = 3
const RECOVERY = 0.25

const DIRECT = 'd'
const KINDS: ReadonlyMap<string, PictureFileKind> = new Map([['f', 'file'], ['t', 'temporary'], ['s', 'memory']])

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

function textOf(bytes: Uint8Array): string | null {
  try {
    return decoder.decode(bytes)
  } catch {
    return null
  }
}

/** How much to read. macOS rounds the size of shared memory up, so main has to know where the pixels end. */
const sizeOf = (control: KittyControl, kind: PictureFileKind): number =>
  (control.size === 0 && kind === 'memory' && isRaw(control) && control.compression === '' ? rawLength(control) : control.size)

export function createPictureFiles({ isOn, hasMemory, read, now, wait }: PictureFilesOptions): PictureFiles {
  let patience = PATIENCE
  let last = now()

  const load = async (control: KittyControl, path: string): Promise<Outcome> => {
    const kind = KINDS.get(control.medium) ?? 'file'
    const bytes = await read({ path, offset: control.offset, size: sizeOf(control, kind), kind, isRaw: isRaw(control) })
    return bytes === null ? FAILURE : readUpload(control, bytes)
  }

  const reads = (medium: string): boolean => medium === DIRECT || (KINDS.has(medium) && isOn() && (medium !== 's' || hasMemory))

  return {
    reads,
    refusal: (control) => {
      if (!reads(control.medium)) return 'EINVAL:unsupported medium'
      return control.medium === DIRECT ? null : uploadRefusal(control)
    },
    read: async (control, sent) => {
      const from = now()
      patience = Math.min(PATIENCE, patience + (from - last) * RECOVERY)
      last = from
      const path = textOf(sent)
      // Not even looked at.
      if (patience <= 0 || path === null) return FAILURE
      const outcome = await Promise.race([load(control, path).catch(() => FAILURE), wait(MOST).then(() => FAILURE)])
      const isRead = 'source' in outcome
      if (!isRead) await wait(LEAST - (now() - from))
      patience -= now() - from
      return isRead ? outcome : FAILURE
    },
  }
}
