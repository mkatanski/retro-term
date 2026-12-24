import type { LoopClock } from './frame-loop'

/** The part of a renderer this module cares about. */
export interface DisplayDevice {
  /** Resolves with the reason when the device is lost without having been disposed of. */
  readonly lost: Promise<string>
  dispose(): void
}

export interface DisplayOptions<Device extends DisplayDevice> extends Pick<LoopClock, 'now' | 'later'> {
  readonly create: () => Promise<Device>
  /** A new device that shows nothing yet. */
  readonly onReady: (device: Device) => void
  /** There is no picture, and there will be none until start() is called again. */
  readonly onError: (message: string) => void
}

export interface Display<Device extends DisplayDevice> {
  /** Null while there is nothing to draw with. */
  readonly device: Device | null
  /** Joins a start that is still under way. */
  start(): Promise<void>
}

/** Pause before each attempt to rebuild; after the last one the user is asked. */
const REBUILD_DELAYS = [0, 0.3, 1]
/** A device that lived this long has recovered from whatever happened before. */
const STABLE_SECONDS = 10

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** Keeps a GPU device alive: rebuilds it after a loss and gives up when that keeps failing (APP-07). */
export function createDisplay<Device extends DisplayDevice>({ create, now, later, onReady, onError }: DisplayOptions<Device>): Display<Device> {
  let device: Device | null = null
  let readyAt = 0
  let failures = 0
  let starting: Promise<void> | null = null

  const use = (created: Device): void => {
    device?.dispose()
    device = created
    readyAt = now()
    void created.lost.then((reason) => {
      console.warn(`The GPU device was lost: ${reason}`)
      device = null
      created.dispose()
      if (now() - readyAt >= STABLE_SECONDS) failures = 0
      rebuild(reason)
    })
    onReady(created)
  }

  const rebuild = (reason: string): void => {
    const delay = REBUILD_DELAYS[failures]
    if (delay === undefined) {
      onError(reason)
      return
    }
    failures += 1
    later(() => {
      create().then(use, (error: unknown) => { rebuild(messageOf(error)) })
    }, delay)
  }

  const startOnce = async (): Promise<void> => {
    failures = 0
    try {
      use(await create())
    } catch (error) {
      onError(messageOf(error))
    } finally {
      starting = null
    }
  }

  return {
    get device() {
      return device
    },
    start() {
      starting ??= startOnce()
      return starting
    },
  }
}
