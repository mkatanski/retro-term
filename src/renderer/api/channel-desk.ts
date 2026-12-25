import { API_LAMPS, type ApiLamp } from '@shared/api'
import type { Stage } from '../scene'
import { createHeldValues, type HeldValues } from './held-values'
import { createHolds, type Holds } from './holds'
import { createKeyClaims, type KeyAction, type KeyClaims } from './key-claims'
import type { LampLights } from './lamps'
import { createSceneBook, type SceneBook } from './scene-book'

/** Everything that the programs of one channel hold, claim and show. It counts while the channel is on the tube. */
export interface ChannelDesk {
  readonly values: HeldValues
  readonly lamps: Holds<Readonly<Record<ApiLamp, number>>>
  readonly keys: KeyClaims
  readonly scenes: SceneBook
  readonly lights: LampLights
  release(client: number): void
}

export interface ChannelDeskOptions {
  readonly createStage: () => Stage
  readonly onKey: (client: number, key: number, action: KeyAction) => void
}

export function createChannelDesk({ createStage, onKey }: ChannelDeskOptions): ChannelDesk {
  const values = createHeldValues()
  const lamps = createHolds<Readonly<Record<ApiLamp, number>>>(API_LAMPS)
  const keys = createKeyClaims(onKey)
  const scenes = createSceneBook(createStage)

  return {
    values,
    lamps,
    keys,
    scenes,
    get lights() {
      return Object.fromEntries(lamps.names.map((lamp) => [lamp, lamps.get(lamp)?.value ?? 0]))
    },
    release(client) {
      values.release(client)
      lamps.release(client)
      keys.release(client)
      scenes.release(client)
    },
  }
}
