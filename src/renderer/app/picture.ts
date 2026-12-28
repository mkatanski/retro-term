import type { Settings } from '@shared/settings'
import type { ChassisLayout } from '../chassis/layout'
import type { RenderInput } from '../contracts/render'

/** What a picture depends on besides its RenderInput. */
export interface Surroundings {
  readonly layout: ChassisLayout
  readonly dpr: number
  readonly headroom: number
}

/** How a picture differs from the one on the screen: `nudged` when only the machine's load moves it. */
export type Difference = 'none' | 'nudged' | 'new'

export interface PictureMemory {
  compare(input: RenderInput, around: Surroundings): Difference
  remember(input: RenderInput, around: Surroundings): void
  /** The canvas no longer shows it. */
  readonly forget: () => void
}

/** Everything visible that changes from outside; time and flicker move a picture only while it is restless. */
function facts({ grid, cursor, settings, signal, leds, channels, controls, keys, vectors, images, plates, place, drawer, reducedMotion }: RenderInput, { layout, dpr, headroom }: Surroundings): readonly unknown[] {
  return [
    grid, grid.revision, cursor, settings, reducedMotion,
    signal.power, signal.collapse, signal.glitch, signal.roll, signal.noise, signal.flash,
    signal.degauss, signal.degaussAge,
    leds.power, leds.activity, leds.fault, leds.call,
    channels.active, ...channels.lamps, vectors, vectors?.revision, place.x, place.y, drawer,
    controls.pressedKey, controls.plateIn, controls.highlighted, ...keys.flatMap(({ legend, light }) => [legend, light]),
    layout, dpr, headroom,
    images.length, ...plates.flatMap(({ x, y, width, height, light }) => [x, y, width, height, light]),
    ...images.flatMap(({ id, x, y, width, height, revealed, part }) => [id, x, y, width, height, revealed, part?.x, part?.y, part?.width, part?.height]),
  ]
}

export function createPictureMemory(): PictureMemory {
  let shown: readonly unknown[] | null = null
  let load = 0

  return {
    compare(input, around) {
      const next = facts(input, around)
      if (next.length !== shown?.length || next.some((fact, index) => fact !== shown?.[index])) return 'new'
      return input.signal.load === load ? 'none' : 'nudged'
    },
    remember(input, around) {
      shown = facts(input, around)
      load = input.signal.load
    },
    forget() {
      shown = null
    },
  }
}

/** Snow moves for as long as there is any; flicker and the hum bar only in `full`, and never under reduced motion. */
export const isRestless = ({ effects, interference }: Settings, reducedMotion: boolean): boolean =>
  effects !== 'off' && (interference > 0 || (effects === 'full' && !reducedMotion))
