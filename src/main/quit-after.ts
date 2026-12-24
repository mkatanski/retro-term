/** The part of Electron's `app` this module uses. */
export interface QuittingApp {
  on(event: 'will-quit', listener: (event: { preventDefault(): void }) => void): unknown
  quit(): void
}

/**
 * Lets the app quit only once `end` has finished. A shell that is still running would hold up the end of the
 * process, with all windows gone, for as long as it lives: node-pty waits for it (APP-06).
 */
export function quitAfter(app: QuittingApp, end: () => Promise<void>): void {
  let state: 'running' | 'ending' | 'ended' = 'running'
  app.on('will-quit', (event) => {
    if (state === 'ended') return
    event.preventDefault()
    if (state === 'ending') return
    state = 'ending'
    void end().then(() => {
      state = 'ended'
      // With nothing to end this still runs inside the event, where Electron ignores another quit().
      setImmediate(() => { app.quit() })
    })
  })
}
