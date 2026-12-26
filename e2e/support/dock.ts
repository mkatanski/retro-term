import type { Terminal } from './terminal'

/** What the Dock has been asked for; in a test it is a double. */
export const dock = (term: Terminal): Promise<string[]> => term.app.evaluate(() => [...(globalThis.retroTermMain?.dock.calls ?? ['no double'])])

/** As if the user had gone to another app, or come back. The window of a test never has the focus of the machine. */
export const setInFront = (term: Terminal, inFront: boolean): Promise<void> =>
  term.app.evaluate((_, active) => { globalThis.retroTermMain?.dropDown.onActiveChange(active) }, inFront)
