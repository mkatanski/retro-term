import type { IBuffer, IBufferCell } from '@xterm/headless'
import type { PicturePart } from '../contracts/pictures'
import type { PixelRect, ShownImage } from './image-store'
import type { LightRecord } from './light-record'
import type { PictureFrame } from './picture-frame'
import type { Reveal } from './reveal'
import type { CursorRule } from './room'

/** What the program calls a placement: `image` is the number of the picture, `placement` 0 when it has none. */
export interface PlacementName {
  readonly image: number
  readonly placement: number
}

/** A picture and how it is to be shown. */
export interface PictureRequest {
  readonly image: ShownImage
  /** The part of the image to show; null for all of it. */
  readonly source: PixelRect | null
  readonly frame: PictureFrame
  /** Below 0 it lies behind the text and goes only when it is deleted or the screen is cleared. */
  readonly z: number
  /** Null for a picture that nothing but this placement uses. */
  readonly name: PlacementName | null
}

export interface PlaceRequest extends PictureRequest {
  readonly cursor: CursorRule
  /** Where the picture is wider than the rest of the line: made smaller, or cut off. */
  readonly shrinks: boolean
}

/** A cell: the line counted from the top of the scrollback. */
export interface Place {
  readonly line: number
  readonly col: number
}

/** A part of a picture. Positions in cells from its first cell. */
export interface Piece {
  /** What it shows, in shares of what the whole placement does. */
  readonly share: PicturePart
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface Area extends Place {
  readonly cols: number
  readonly rows: number
}

/** A picture that is, was or will be shown. */
export interface Exhibit {
  readonly request: PictureRequest
  readonly placedAt: number
  readonly reveal: Reveal
  readonly record: LightRecord
  /** Its picture is no longer needed here. */
  dispose(): void
}

/** What another picture can be placed relative to. */
export interface Anchor {
  readonly request: PictureRequest
  /** Its first cell; null while it is nowhere to be seen. */
  readonly place: Place | null
  /** The buffer it belongs to; null when it shows in either. */
  readonly isAlternate: boolean | null
  readonly isGone: boolean
  /** What it is placed relative to itself. */
  readonly parent: Anchor | null
}

/** One picture that has got its place. */
export interface Placed extends Exhibit, Anchor {
  readonly request: PictureRequest
  /** As it fits in: the one of the request, or a smaller one. */
  readonly frame: PictureFrame
  readonly cols: number
  readonly rows: number
  /** What can be shown now: nothing until the picture is decoded. */
  readonly pieces: readonly Piece[]
  /**
   * Looks at the cells under the picture: rows that were erased or overwritten are gone for good. `isTaken` tells whether
   * another picture that begins in the same column is on a line.
   */
  check(buffer: IBuffer, cell: IBufferCell, isTaken: (line: number) => boolean): void
  /** Rows whose first cell lies in the given area belong to another picture now. */
  cover(area: Area): void
}

export const isNamed = ({ request: { name } }: Pick<Anchor, 'request'>, { image, placement }: PlacementName): boolean =>
  name?.image === image && name.placement === placement
