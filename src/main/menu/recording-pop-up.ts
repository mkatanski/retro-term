import type { PopUp, PopUpItem } from './pop-up-menu'

/** Stands in for a menu of macOS, which would hold up the test until somebody closes it. */
export class RecordingPopUp implements PopUp {
  /** How often one was opened. */
  shown = 0
  private items: readonly PopUpItem[] = []
  private onClosed: () => void = () => undefined

  /** From top to bottom, "-" for a line between them. */
  get labels(): readonly string[] {
    return this.items.map((item) => ('label' in item ? item.label : '-'))
  }

  get disabled(): readonly string[] {
    return this.items.flatMap((item) => ('label' in item && !item.enabled ? [item.label] : []))
  }

  show(items: readonly PopUpItem[], onClosed: () => void = () => undefined): void {
    this.shown += 1
    this.items = items
    this.onClosed = onClosed
  }

  /** As Escape does. */
  close(): void {
    this.onClosed()
  }

  /** As a click on the item does. */
  choose(label: string): void {
    const chosen = this.items.find((item) => 'label' in item && item.label === label)
    if (chosen === undefined || !('click' in chosen)) throw new Error(`The menu has no "${label}"`)
    if (chosen.enabled) chosen.click()
    this.onClosed()
  }
}
