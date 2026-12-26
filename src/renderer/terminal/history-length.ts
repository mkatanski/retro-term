import type { Terminal } from '@xterm/headless'

/** What is used here of the inside of @xterm/headless 6.0.0. */
interface ScreenBuffer {
  x: number
  savedX: number
  scrollTop: number
  scrollBottom: number
  tabs: Record<number, boolean | undefined>
}
interface Internals {
  readonly _bufferService: { readonly buffers: { readonly normal: ScreenBuffer; readonly alt: ScreenBuffer } }
}

/**
 * Lets a terminal keep this many rows above the screen (TERM-16). More keeps what is there, less drops the oldest;
 * markers go with their rows. xterm treats it like a new size of the screen, for which a program would draw anew: the
 * cursor behind a full row, the scroll region and the tab stops would be lost to one that knows nothing of it.
 */
export function setHistoryLength(terminal: Terminal, lines: number): void {
  const { _core: { _bufferService: { buffers } } } = terminal as Terminal & { readonly _core: Internals }
  const kept = [buffers.normal, buffers.alt].map((buffer) => {
    const { x, savedX, scrollTop, scrollBottom, tabs } = buffer
    return { buffer, state: { x, savedX, scrollTop, scrollBottom, tabs: { ...tabs } } }
  })
  terminal.options.scrollback = lines
  for (const { buffer, state } of kept) Object.assign(buffer, state)
}
