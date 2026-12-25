import type { Terminal } from './terminal'

/** Drops files from the disk on a point of the window, as the Finder does. */
export async function dropFiles(term: Terminal, files: readonly string[], { x, y }: { x: number; y: number }): Promise<void> {
  const session = await term.page.context().newCDPSession(term.page)
  const data = { items: [], files: [...files], dragOperationsMask: 1 }
  try {
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await session.send('Input.dispatchDragEvent', { type, x, y, data })
  } finally {
    await session.detach()
  }
}
