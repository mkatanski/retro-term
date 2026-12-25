import type { Shell } from 'electron'

/** Whoever really opens things: macOS, or its double in tests. */
export interface LinkDesk {
  /** Hands an address to the app for its scheme. Rejects when there is none. */
  openAddress(address: string): Promise<void>
  /** Hands a file to the app for its type, or a folder to the Finder. False when nobody would have it. */
  openFile(path: string): Promise<boolean>
  /** Shows it in the Finder, selected. */
  showFile(path: string): void
}

export const electronDesk = (shell: Pick<Shell, 'openExternal' | 'openPath' | 'showItemInFolder'>): LinkDesk => ({
  openAddress: (address) => shell.openExternal(address),
  openFile: async (path) => (await shell.openPath(path)) === '',
  showFile: (path) => {
    shell.showItemInFolder(path)
  },
})
