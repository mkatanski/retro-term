/** A piece of text on the screen, in cells. */
export interface Slot {
  readonly col: number
  readonly row: number
  readonly text: string
}
