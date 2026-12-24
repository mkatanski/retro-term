import { IPC, type RetroTermBridge, type Unsubscribe } from '@shared/ipc'

type IpcListener = (event: unknown, ...args: unknown[]) => void

/** The part of `ipcRenderer` the bridge uses. */
export interface RendererIpc {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>
  send(channel: string, ...args: unknown[]): void
  on(channel: string, listener: IpcListener): void
  removeListener(channel: string, listener: IpcListener): void
}

/** Everything the page can ask of the main process. It gets these functions, never `ipcRenderer` itself. */
export function createBridge(ipc: RendererIpc): RetroTermBridge {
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

  return {
    app: { info: () => ask(IPC.appInfo) },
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
      onData: (listener) => listen(IPC.ptyData, listener),
      onExit: (listener) => listen(IPC.ptyExit, listener),
    },
    settings: {
      get: () => ask(IPC.settingsGet),
      set: (patch) => ask(IPC.settingsSet, patch),
      onChange: (listener) => listen(IPC.settingsChanged, listener),
    },
    clipboard: {
      readText: () => ask(IPC.clipboardRead),
      writeText: (text) => ask(IPC.clipboardWrite, text),
    },
    menu: { onCommand: (listener) => listen(IPC.menuCommand, listener) },
    window: {
      command: (command) => {
        ipc.send(IPC.windowCommand, command)
      },
    },
  }
}
