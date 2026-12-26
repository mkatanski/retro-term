import type { Film } from './film'
import type { KittyControl } from './kitty-control'

export interface KnownImage {
  readonly id: number
  /** Chosen by the program, 0 for none. Not unique: the newest one is meant. */
  readonly number: number
  readonly film: Film
}

/** Ids handed out for programs that only give a number; far from where programs start counting. */
const FIRST_OWN_ID = 0x40000000
/** Names without a picture on the screen are cheap, but not free. */
const MAX_IMAGES = 1_024

/** The pictures that programs can ask for by name. */
export class KittyNames {
  /** Oldest first. */
  private readonly images = new Map<number, KnownImage>()
  private lastOwnId = FIRST_OWN_ID

  get ids(): readonly number[] {
    return [...this.images.keys()]
  }

  ownId(): number {
    do this.lastOwnId += 1
    while (this.images.has(this.lastOwnId))
    return this.lastOwnId
  }

  /** Takes over the use of the film. Whether another one has had the name. */
  add(known: KnownImage): boolean {
    const isTaken = this.images.has(known.id)
    this.forget(known.id)
    this.images.set(known.id, known)
    for (const oldest of this.ids.slice(0, Math.max(0, this.images.size - MAX_IMAGES))) this.forget(oldest)
    return isTaken
  }

  forget(id: number): void {
    const known = this.images.get(id)
    if (known === undefined) return
    this.images.delete(id)
    known.film.release()
  }

  get(id: number): KnownImage | undefined {
    return this.images.get(id)
  }

  /** The picture that a command means, if there still is one. */
  find({ image, number }: Pick<KittyControl, 'image' | 'number'>): KnownImage | null {
    const found = image > 0 ? this.images.get(image) : [...this.images.values()].findLast((known) => number > 0 && known.number === number)
    return found?.film.lost === false ? found : null
  }

  clear(): void {
    for (const id of this.ids) this.forget(id)
  }
}
