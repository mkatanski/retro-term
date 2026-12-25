/** The page tells when it has handed over a frame. The window server shows it a little later. */
const SETTLED_MS = 250

export interface ShadowKeeperOptions {
  readonly invalidate: () => void
  /** Runs something later, and gives back how to call it off. */
  readonly after: (delay: number, run: () => void) => () => void
}

/**
 * macOS takes the shadow of a transparent window from its picture, and only looks at that picture again when told to.
 * The result is called whenever the page has drawn the monitor in a new size (APP-13).
 */
export function createShadowKeeper({ invalidate, after }: ShadowKeeperOptions): () => void {
  let callOff = (): void => undefined
  return () => {
    callOff()
    invalidate()
    callOff = after(SETTLED_MS, invalidate)
  }
}
