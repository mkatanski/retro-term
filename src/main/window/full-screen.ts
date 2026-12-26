/** Tells the page when the window has a space of macOS to itself. Only macOS knows: a window may be as large without that. */
export class FullScreenReporter {
  readonly #read: () => boolean
  readonly #send: (on: boolean) => void
  #sent = false

  constructor({ read, send }: { readonly read: () => boolean; readonly send: (on: boolean) => void }) {
    this.#read = read
    this.#send = send
  }

  /** The window has changed somehow. On the way in this is the first to know, before macOS says that the way is over. */
  look(): void {
    this.changed(this.#read())
  }

  /** What an event has said: within it, Electron still answers as before. */
  changed(on: boolean): void {
    if (on === this.#sent) return
    this.#sent = on
    this.#send(on)
  }

  /** For a page that has just been loaded and takes the window for an ordinary one. */
  announce(): void {
    this.#sent = this.#read()
    this.#send(this.#sent)
  }
}
