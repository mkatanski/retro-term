import { BUTTON_COUNT } from '@shared/buttons'
import type { ChassisLayout, Circle, Rect } from '../layout'

export type LabelStyle = 'plate' | 'legend'

export interface Label {
  readonly text: string
  readonly style: LabelStyle
  /** Box the text is fitted into, CSS px. */
  readonly rect: Rect
}

const KNOB_LEGENDS = ['BRT', 'GLOW', 'INT'] as const

/** Height of the legends' capitals in CSS px that a small window does not go below, or they could not be read. */
const MIN_LEGEND_HEIGHT = 5.5

/** Those that never change and are baked into the metal come first: the name plate, the knobs, the two switches. */
export const FIXED_LABELS = 1 + KNOB_LEGENDS.length + 2
export const LABEL_COUNT = FIXED_LABELS + BUTTON_COUNT

/** Where the stamped texts go. `keys` are the legends of the programmable keys. */
export function computeLabels(layout: ChassisLayout, keys: readonly string[] = []): readonly Label[] {
  const s = layout.scale
  const { plate } = layout
  const legendHeight = (height: number): number => Math.max(MIN_LEGEND_HEIGHT, height * s)
  const keyLegendHeight = legendHeight(6.5)
  const centred = (cx: number, y: number, width: number, height: number): Rect => ({ x: cx - width / 2, y, width, height })
  const under = (knob: Circle, text: string, width: number): Label => ({
    text, style: 'legend', rect: centred(knob.cx, knob.cy + knob.radius + 2 * s, width * s, legendHeight(7)),
  })

  return [
    {
      text: 'RETRO-TERM',
      style: 'plate',
      rect: { x: plate.x + plate.width * 0.13, y: plate.y + plate.height * 0.29, width: plate.width * 0.74, height: plate.height * 0.44 },
    },
    ...layout.knobs.map((knob, index) => under(knob, KNOB_LEGENDS[index] ?? '', 34)),
    under(layout.phosphorSwitch.knob, 'PHOSPHOR', 46),
    under(layout.channelSwitch.knob, 'CH', 34),
    ...layout.keys.map((key, index): Label => ({
      text: keys[index] ?? '',
      style: 'legend',
      rect: centred(key.x + key.width / 2, key.y - 4.5 * s - keyLegendHeight, key.width + 4 * s, keyLegendHeight),
    })),
  ]
}

/** A label's place in the window and in the atlas texture, whole device px, so texels map 1:1 to pixels. */
export interface LabelCell {
  readonly text: string
  readonly style: LabelStyle
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly atlasX: number
  readonly atlasY: number
}

export interface LabelAtlasLayout {
  readonly width: number
  readonly height: number
  readonly cells: readonly LabelCell[]
}

/** Stacks the labels top to bottom. */
export function packLabelAtlas(labels: readonly Label[], dpr: number): LabelAtlasLayout {
  let cursor = 0
  const cells = labels.map((label): LabelCell => {
    const width = Math.max(1, Math.round(label.rect.width * dpr))
    const height = Math.max(1, Math.round(label.rect.height * dpr))
    const cell: LabelCell = {
      text: label.text,
      style: label.style,
      x: Math.round(label.rect.x * dpr),
      y: Math.round(label.rect.y * dpr),
      width,
      height,
      atlasX: 0,
      atlasY: cursor,
    }
    cursor += height
    return cell
  })
  return { width: Math.max(1, ...cells.map((cell) => cell.width)), height: Math.max(1, cursor), cells }
}
