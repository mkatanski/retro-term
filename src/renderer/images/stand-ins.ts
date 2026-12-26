import type { Exhibit } from './placed'

/** A picture that takes the place of another one within this many seconds is the next frame of a film. */
export const FILM_PAUSE = 1
/** Kept at most: nobody may look for a while, and a program can place pictures as fast as it prints (NFR-09). */
const MAX_DEPARTED = 256

/**
 * Pictures that have just gone. One that takes over from them has them stand in until it can be shown itself, so that
 * films which are sent picture by picture do not flicker (NFR-08).
 */
export class StandIns<T extends Exhibit> {
  private departed: T[] = []
  private readonly inPlace = new Map<T, T>()

  /** Those that a new one may take over from. */
  recent(t: number): readonly T[] {
    // One that was lost before anybody could see it still has to hand on what is there.
    const isRecent = (one: T): boolean => t - one.placedAt < FILM_PAUSE && (!one.request.image.lost || this.inPlace.has(one))
    const old = this.departed.filter((one) => !isRecent(one))
    this.departed = this.departed.filter(isRecent)
    for (const one of old) this.drop(one)
    return this.departed
  }

  depart(one: T): void {
    this.departed.push(one)
    const oldest = this.departed.length > MAX_DEPARTED ? this.departed.shift() : undefined
    if (oldest !== undefined) this.drop(oldest)
  }

  /** `one` has taken the place of `before`, which has departed. */
  takeOver(one: T, before: T): void {
    if (!this.departed.includes(before)) return
    const shown = this.inPlace.get(before) ?? (before.request.image.bitmap === null ? undefined : before)
    if (shown === undefined) return
    this.departed = this.departed.filter((other) => other !== before)
    if (shown !== before) {
      this.inPlace.delete(before)
      before.dispose()
    }
    this.inPlace.set(one, shown)
  }

  of(one: T): T | undefined {
    return this.inPlace.get(one)
  }

  /** It can do without. */
  dismiss(one: T): void {
    this.inPlace.get(one)?.dispose()
    this.inPlace.delete(one)
  }

  dispose(): void {
    for (const one of [...this.departed, ...this.inPlace.values()]) one.dispose()
    this.departed = []
    this.inPlace.clear()
  }

  private drop(one: T): void {
    this.dismiss(one)
    one.dispose()
  }
}
