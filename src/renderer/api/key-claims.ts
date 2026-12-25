import type { ClaimedKey } from '@shared/api'
import { cleanLegend } from '@shared/button-legend'
import { BUTTON_COUNT } from '@shared/buttons'
import type { KeyClaim } from '../contracts/buttons'
import { createHolds, type HoldPatch } from './holds'

export type KeyAction = 'press' | 'release'
type Claimed = Readonly<Record<number, ClaimedKey>>

/** The keys of the chassis that belong to programs of one channel. */
export interface KeyClaims {
  set(client: number, keys: HoldPatch<Claimed>): void
  release(client: number): void
  /** As the chassis takes them. The same map until something changes. */
  readonly claims: ReadonlyMap<number, KeyClaim>
  /** Something else has the keys now: those that are down count as let go. */
  letGo(): void
}

const NUMBERS = Array.from({ length: BUTTON_COUNT }, (_, index) => index + 1)

const clean = ({ legend, light }: ClaimedKey): ClaimedKey => ({
  legend: cleanLegend(legend),
  light: Number.isFinite(light) ? Math.min(1, Math.max(0, light)) : 0,
})

export function createKeyClaims(tell: (client: number, key: number, action: KeyAction) => void): KeyClaims {
  const holds = createHolds<Claimed>(NUMBERS)
  /** Who was told of the press, by the key that is down. */
  const down = new Map<number, number>()
  let claims: ReadonlyMap<number, KeyClaim> = new Map()

  const letGo = (key: number): void => {
    const client = down.get(key)
    if (client === undefined) return
    down.delete(key)
    tell(client, key, 'release')
  }

  const press = (key: number): void => {
    const client = holds.get(key)?.client
    if (client === undefined || down.has(key)) return
    down.set(key, client)
    tell(client, key, 'press')
  }

  const refresh = (): void => {
    for (const [key, client] of [...down]) if (holds.get(key)?.client !== client) letGo(key)
    const next = NUMBERS.flatMap((key) => {
      const held = holds.get(key)
      return held === undefined ? [] : [[key, clean(held.value)] as const]
    })
    const isSame = next.length === claims.size && next.every(([key, { legend, light }]) => claims.get(key)?.legend === legend && claims.get(key)?.light === light)
    if (isSame) return
    claims = new Map(next.map(([key, face]) => [key, { ...face, press: () => { press(key) }, release: () => { letGo(key) } }]))
  }

  return {
    set(client, keys) {
      holds.set(client, keys)
      refresh()
    },
    release(client) {
      // Nobody is there any more to hear of it.
      for (const [key, owner] of [...down]) if (owner === client) down.delete(key)
      holds.release(client)
      refresh()
    },
    get claims() {
      return claims
    },
    letGo() {
      for (const key of [...down.keys()]) letGo(key)
    },
  }
}
