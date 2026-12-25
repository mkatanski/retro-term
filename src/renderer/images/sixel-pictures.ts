import type { PictureDesk } from './file-pictures'
import { MAX_ENCODED_BYTES } from './limits'
import { naturalFrame } from './picture-frame'
import { bitmapFile } from './raw-pixels'
import type { CursorRule } from './room'
import { SixelDecoder } from './sixel-decoder'
import type { PayloadReader } from './stream-scanner'

const DISPLAY_MODE = 80

/** Pictures in sixels, the way xterm places them. */
export class SixelPictures {
  private readonly desk: PictureDesk
  /** DECSDM: the picture goes to the top left corner and nothing scrolls. */
  private displayMode = false
  private cursorRight = false

  constructor(desk: PictureDesk) {
    this.desk = desk
  }

  setMode(mode: 80 | 8452, on: boolean): void {
    if (mode === DISPLAY_MODE) this.displayMode = on
    else this.cursorRight = on
  }

  reset(): void {
    this.displayMode = false
    this.cursorRight = false
  }

  open(): PayloadReader {
    const decoder = new SixelDecoder()
    return {
      allowance: { left: MAX_ENCODED_BYTES },
      read: (text, from, to) => decoder.read(text, from, to),
      end: () => this.show(decoder),
      drop: () => '',
    }
  }

  private get cursorRule(): CursorRule {
    if (this.displayMode) return 'home'
    return this.cursorRight ? 'right' : 'left'
  }

  private show(decoder: SixelDecoder): string {
    const picture = decoder.finish()
    if (picture === null) return ''
    const { store, screen, place, changed } = this.desk
    const { drawn, bytes, pixels } = picture
    const size = screen()
    const { width, height } = naturalFrame(drawn, size)
    const image = store.add({ ...drawn, bytes, load: () => bitmapFile(pixels()) }, changed)
    // The room is for the size the program gave, the bitmap only for the part it drew in.
    return place({ image, source: null, frame: { ...naturalFrame(picture, size), width, height }, cursor: this.cursorRule, shrinks: false, z: 0, name: null })
  }
}
