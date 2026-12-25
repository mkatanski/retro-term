import type { KeyClaim } from '../contracts/buttons'

type Claims = ReadonlyMap<number, KeyClaim>

/** Another legend means that the whole body is rendered anew (CTRL-10). */
const PAUSE = 1 / 3

/** Hands the claims of programs to the chassis, no faster than it can be painted. */
export interface ClaimsPace {
  /** Because a program wants it so. */
  offer(claims: Claims, t: number): void
  /** Because the user does something: at once. */
  set(claims: Claims): void
  nextChange(t: number): number
}

const legendsOf = (claims: Claims): string => JSON.stringify([...claims].map(([key, { legend }]) => [key, legend]).sort())

export function createClaimsPace(apply: (claims: Claims) => void): ClaimsPace {
  let shown: Claims = new Map()
  let legends = legendsOf(shown)
  let paintedAt = Number.NEGATIVE_INFINITY
  let isWaiting = false

  const set = (claims: Claims): void => {
    isWaiting = false
    if (claims === shown || (claims.size === 0 && shown.size === 0)) return
    shown = claims
    legends = legendsOf(claims)
    apply(claims)
  }

  return {
    set,
    offer(claims, t) {
      isWaiting = false
      if (claims === shown) return
      if (legendsOf(claims) !== legends) {
        if (t < paintedAt + PAUSE) {
          isWaiting = true
          return
        }
        paintedAt = t
      }
      set(claims)
    },
    nextChange: (t) => (isWaiting ? Math.max(t, paintedAt + PAUSE) : Number.POSITIVE_INFINITY),
  }
}
