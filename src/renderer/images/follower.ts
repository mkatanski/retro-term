import type { LightRecord } from './light-record'
import type { PictureFrame } from './picture-frame'
import type { Anchor, PictureRequest, Piece, Place, Placed } from './placed'
import type { Reveal } from './reveal'

export interface FollowerOptions {
  readonly request: PictureRequest
  readonly parent: Anchor
  /** The way from there, in cells. */
  readonly right: number
  readonly down: number
  readonly placedAt: number
  readonly reveal: Reveal
  readonly record: LightRecord
}

/** How many pictures may follow each other, the first of them not counted. */
const MAX_DEPTH = 8

/** Everything that a picture with this parent hangs on, the nearest first. */
function chainOf(parent: Anchor): readonly Anchor[] {
  const chain: Anchor[] = []
  for (let one: Anchor | null = parent; one !== null; one = one.parent) chain.push(one)
  return chain
}

/** Why a picture cannot be placed relative to this one; null when it can. `replaced`: its name is taken from that one. */
export function refusalOf(parent: Anchor, replaced: Anchor | undefined): string | null {
  const chain = chainOf(parent)
  if (replaced !== undefined && chain.includes(replaced)) return 'ECYCLE:a picture cannot follow itself'
  return chain.length > MAX_DEPTH ? 'ETOODEEP:too many pictures follow each other' : null
}

/** A picture that goes where another one goes, and with it (IMG-09). It lies over the cells and leaves them as they are. */
export class Follower implements Placed {
  readonly request: PictureRequest
  readonly placedAt: number
  readonly reveal: Reveal
  readonly record: LightRecord
  readonly frame: PictureFrame
  readonly cols: number
  readonly rows: number
  private readonly options: FollowerOptions
  private leader: Anchor
  private readonly whole: readonly Piece[]

  constructor(options: FollowerOptions) {
    const { request, parent, placedAt, reveal, record } = options
    const { frame, image, name } = request
    const { left, top, width, height } = frame
    this.options = options
    this.request = request
    this.leader = parent
    this.placedAt = placedAt
    this.reveal = reveal
    this.record = record
    this.frame = frame
    this.cols = frame.cols
    this.rows = frame.rows
    this.whole = [{ share: { x: 0, y: 0, width: 1, height: 1 }, left, top, width, height }]
    if (name !== null) image.retain()
  }

  get parent(): Anchor {
    return this.leader
  }

  get place(): Place | null {
    const { right, down } = this.options
    const place = this.leader.place
    return place && { line: place.line + down, col: place.col + right }
  }

  get isAlternate(): boolean | null {
    return this.leader.isAlternate
  }

  get isGone(): boolean {
    return this.leader.isGone || this.request.image.lost
  }

  get pieces(): readonly Piece[] {
    return this.request.image.bitmap === null ? [] : this.whole
  }

  /** What it follows has been put somewhere else under the same name. */
  follow(parent: Anchor): void {
    this.leader = parent
  }

  check(): void {
    // Whatever the cells under it are, they belong to somebody else.
  }

  cover(): void {
    // The same.
  }

  dispose(): void {
    this.request.image.release()
  }
}
