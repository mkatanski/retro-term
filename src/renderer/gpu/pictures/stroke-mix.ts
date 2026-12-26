import type { VectorScene } from '../../contracts/pictures'
import { StrokeList } from './stroke-list'

/** Puts two drawings on the tube at once; either may be missing. The mix is made anew only when one of them has changed. */
export function createStrokeMix(): (one: VectorScene | null, other: VectorScene | null) => VectorScene | null {
  const mixed = new StrokeList()
  let made: readonly unknown[] = []

  return (one, other) => {
    if (one === null || other === null) return one ?? other
    const from = [one, one.revision, other, other.revision]
    if (from.some((part, index) => part !== made[index])) mixed.clear().add(one).add(other)
    made = from
    return mixed
  }
}
