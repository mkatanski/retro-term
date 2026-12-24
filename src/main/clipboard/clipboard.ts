/** The part of a clipboard this app uses. Electron's own `clipboard` fits. */
export interface TextClipboard {
  readText(): Promise<string>
  writeText(text: string): Promise<void>
}

/** Keeps automated runs away from the clipboard of the person at the computer. */
export function createMemoryClipboard(): TextClipboard {
  let content = ''
  return {
    readText: () => Promise.resolve(content),
    writeText: (text) => {
      content = text
      return Promise.resolve()
    },
  }
}
