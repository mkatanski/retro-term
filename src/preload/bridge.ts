import { IPC, type RetroTermBridge, type Unsubscribe, type WindowPlace } from '@shared/ipc'

type IpcListener = (event: unknown, ...args: unknown[]) => void

/** The part of `ipcRenderer` the bridge uses. */
export interface RendererIpc {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>
  send(channel: string, ...args: unknown[]): void
  on(channel: string, listener: IpcListener): void
  removeListener(channel: string, listener: IpcListener): void
}

/** The part of `webUtils` the bridge uses. */
export interface FilePaths {
  getPathForFile(file: File): string
}

/** Everything the page can ask of the main process. It gets these functions, never `ipcRenderer` itself. */
export function createBridge(ipc: RendererIpc, files: FilePaths): RetroTermBridge {
  // Main is the other end of the contract in shared/ipc.ts, so its answers have the declared types.
  const ask = <T>(channel: string, ...args: unknown[]): Promise<T> => ipc.invoke(channel, ...args) as Promise<T>
  const listen = <T>(channel: string, listener: (payload: T) => void): Unsubscribe => {
    const onMessage: IpcListener = (_event, payload) => {
      listener(payload as T)
    }
    ipc.on(channel, onMessage)
    return () => {
      ipc.removeListener(channel, onMessage)
    }
  }
  /** For what main tells on its own, perhaps before the page has got round to listening. */
  const listenFromTheStart = <T>(channel: string): ((listener: (payload: T) => void) => Unsubscribe) => {
    let latest: { readonly payload: T } | null = null
    ipc.on(channel, (_event, payload) => {
      latest = { payload: payload as T }
    })
    return (listener) => {
      const missed = latest
      const stop = listen(channel, listener)
      let stopped = false
      queueMicrotask(() => {
        if (!stopped && missed !== null && latest === missed) listener(missed.payload)
      })
      return () => {
        stopped = true
        stop()
      }
    }
  }
  const onPlace = listenFromTheStart<WindowPlace>(IPC.windowPlace)
  const onFullScreen = listenFromTheStart<boolean>(IPC.windowFullScreen)
  const onLoad = listenFromTheStart<number>(IPC.systemLoad)

  return {
    app: {
      info: () => ask(IPC.appInfo),
      setCallsWaiting: (count) => {
        ipc.send(IPC.callsWaiting, count)
      },
    },
    pty: {
      spawn: (options) => ask(IPC.ptySpawn, options),
      write: (id, data) => {
        ipc.send(IPC.ptyWrite, id, data)
      },
      resize: (id, cols, rows) => {
        ipc.send(IPC.ptyResize, id, cols, rows)
      },
      ack: (id, chars) => {
        ipc.send(IPC.ptyAck, id, chars)
      },
      kill: (id) => {
        ipc.send(IPC.ptyKill, id)
      },
      job: (id) => ask(IPC.ptyJob, id),
      onData: (listener) => listen(IPC.ptyData, listener),
      onExit: (listener) => listen(IPC.ptyExit, listener),
    },
    shells: { list: () => ask(IPC.shells) },
    links: { open: (target) => ask(IPC.linkOpen, target) },
    files: { pathOf: (file) => files.getPathForFile(file) },
    settings: {
      get: () => ask(IPC.settingsGet),
      set: (patch) => ask(IPC.settingsSet, patch),
      onChange: (listener) => listen(IPC.settingsChanged, listener),
    },
    clipboard: {
      readText: () => ask(IPC.clipboardRead),
      writeText: (text) => ask(IPC.clipboardWrite, text),
    },
    menu: {
      onCommand: (listener) => listen(IPC.menuCommand, listener),
      popUp: (context) => {
        ipc.send(IPC.menuPopUp, context)
      },
    },
    window: {
      command: (command) => {
        ipc.send(IPC.windowCommand, command)
      },
      onPlace,
      onFullScreen,
      onLowered: (listener) => listen(IPC.windowLowered, () => { listener() }),
      drawn: () => {
        ipc.send(IPC.windowDrawn)
      },
    },
    system: {
      onLoad,
      watchProcesses: (on) => {
        ipc.send(IPC.watchProcesses, on)
      },
      onProcesses: (listener) => listen(IPC.processes, listener),
    },
    shortcuts: {
      capture: (on) => {
        ipc.send(IPC.captureShortcut, on)
      },
      dropDownState: () => ask(IPC.dropDownState),
      onDropDownState: (listener) => listen(IPC.dropDownChanged, listener),
    },
    api: {
      onRequest: (listener) => listen(IPC.apiRequest, listener),
      answer: (answer) => {
        ipc.send(IPC.apiAnswer, answer)
      },
      notify: (notice) => {
        ipc.send(IPC.apiNotice, notice)
      },
      onGone: (listener) => listen(IPC.apiGone, listener),
    },
  }
}
