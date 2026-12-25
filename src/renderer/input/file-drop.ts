export interface FileDropOptions {
  readonly window: Window
  /** Transparent layer over the glass. */
  readonly surface: HTMLElement
  /** Whether there is somebody to give files to. */
  readonly mayDrop: () => boolean
  /** Files are held over the glass. Called again and again meanwhile. */
  readonly onOver: () => void
  readonly onFiles: (files: readonly File[]) => void
  /** Aborting it ends the listening. */
  readonly signal?: AbortSignal
}

/**
 * Files that are dropped on the glass (INPUT-12). Whatever is dropped anywhere else goes nowhere: left to the browser,
 * it would take the place of the page.
 */
export function listenForFiles({ window, surface, mayDrop, onOver, onFiles, signal }: FileDropOptions): void {
  const options: AddEventListenerOptions = signal === undefined ? {} : { signal }
  const isWelcome = ({ target, dataTransfer }: DragEvent): boolean =>
    target === surface && dataTransfer?.types.includes('Files') === true && mayDrop()

  window.addEventListener('dragover', (event) => {
    event.preventDefault()
    const welcome = isWelcome(event)
    if (event.dataTransfer !== null) event.dataTransfer.dropEffect = welcome ? 'copy' : 'none'
    if (welcome) onOver()
  }, options)

  window.addEventListener('drop', (event) => {
    event.preventDefault()
    if (isWelcome(event)) onFiles([...(event.dataTransfer?.files ?? [])])
  }, options)
}
