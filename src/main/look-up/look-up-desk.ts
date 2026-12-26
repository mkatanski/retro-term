import type { BrowserWindow } from 'electron'

/** Whoever really shows things: macOS, or its double in tests. */
export interface LookUpDesk {
  /** The word that is selected in the page, in the dictionary of macOS (APP-16). */
  define(word: string): void
  /** A file in Quick Look, under this name. */
  preview(path: string, name: string): void
}

export const electronLookUp = (window: Pick<BrowserWindow, 'previewFile' | 'webContents' | 'isDestroyed'>): LookUpDesk => ({
  define: () => { window.webContents.showDefinitionForSelection() },
  preview: (path, name) => {
    // It may have been closed while main asked for the file once more.
    if (!window.isDestroyed()) window.previewFile(path, name)
  },
})
