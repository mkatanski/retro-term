import type { AppState } from './lifecycle'
import type { Message } from './message'

export interface StatusOptions {
  readonly setPageState: (state: AppState | 'gpu-error') => void
  readonly message: Message
  readonly retry: () => void
  readonly quit: () => void
}

export interface Status {
  setState(state: AppState): void
  /** Null when there is a picture. */
  setGpuError(reason: string | null): void
  /** Null when the shown channel has a shell. */
  setShellNotice(notice: string | null): void
}

/** Tells on the page what the app is doing and what is wrong with it. */
export function createStatus({ setPageState, message, retry, quit }: StatusOptions): Status {
  let state: AppState = 'booting'
  let gpuError: string | null = null
  let shellNotice: string | null = null

  const report = (): void => {
    if (gpuError === null) {
      if (shellNotice === null) message.clear()
      else message.announce(shellNotice)
      return
    }
    message.show({
      title: 'NO PICTURE',
      text: `Retro-Term draws with the GPU, and that is not possible right now: ${gpuError}. ${shellNotice ?? 'Your shell is still running.'}`,
      actions: [{ label: 'Retry', run: retry }, { label: 'Quit', run: quit }],
    })
  }

  const showState = (): void => {
    setPageState(gpuError !== null && state !== 'powering-off' ? 'gpu-error' : state)
  }

  return {
    setState(next) {
      state = next
      showState()
    },
    setGpuError(reason) {
      gpuError = reason
      showState()
      report()
    },
    setShellNotice(notice) {
      if (notice === shellNotice) return
      shellNotice = notice
      report()
    },
  }
}
