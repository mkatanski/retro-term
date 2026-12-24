import type { Settings } from '@shared/settings'
import type { ChassisLayout } from '../chassis/layout'
import type { RenderInput } from '../contracts/render'

/** What a picture depends on besides its RenderInput. */
export interface Surroundings {
  readonly layout: ChassisLayout
  readonly dpr: number
  readonly headroom: number
}

export interface PictureMemory {
  /** True when drawing this would show something else than the picture remembered last. */
  isNew(input: RenderInput, around: Surroundings): boolean
  remember(input: RenderInput, around: Surroundings): void
  /** The canvas no longer shows it. */
  forget(): void
}

/** Everything visible that changes from outside; time and flicker move a picture only while it is restless. */
function facts({ grid, cursor, settings, signal, leds, controls, reducedMotion }: RenderInput, { layout, dpr, headroom }: Surroundings): readonly unknown[] {
  return [
    grid, grid.revision, cursor, settings, reducedMotion,
    signal.power, signal.collapse, signal.glitch, signal.roll, signal.noise, signal.flash,
    leds.power, leds.activity, leds.fault,
    controls.pressedButton, controls.highlighted,
    layout, dpr, headroom,
  ]
}

export function createPictureMemory(): PictureMemory {
  let shown: readonly unknown[] | null = null

  return {
    isNew(input, around) {
      return shown === null || facts(input, around).some((fact, index) => fact !== shown?.[index])
    },
    remember(input, around) {
      shown = facts(input, around)
    },
    forget() {
      shown = null
    },
  }
}

/** Snow moves for as long as there is any; flicker and the hum bar only in `full`, and never under reduced motion. */
export const isRestless = ({ effects, interference }: Settings, reducedMotion: boolean): boolean =>
  effects !== 'off' && (interference > 0 || (effects === 'full' && !reducedMotion))
