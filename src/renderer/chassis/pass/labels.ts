import type { ChassisLayout, Rect } from '../layout'

export type LabelStyle = 'plate' | 'legend'

export interface Label {
  readonly text: string
  readonly style: LabelStyle
  /** Box the text is fitted into, CSS px. */
  readonly rect: Rect
}

const KNOB_LEGENDS = ['BRT', 'GLOW', 'INT'] as const
const KEY_LEGENDS = ['COLOR', 'ICE', 'GREEN', 'AMBER'] as const

export const LABEL_COUNT = 1 + KNOB_LEGENDS.length + KEY_LEGENDS.length

/** Where the stamped texts go: the name plate, then the knob legends, then the key legends. */
export function computeLabels(layout: ChassisLayout): readonly Label[] {
  const s = layout.scale
  const { plate } = layout
  const centred = (cx: number, y: number, width: number, height: number): Rect => ({ x: cx - width / 2, y, width, height })

  return [
    {
      text: 'RETRO-TERM',
      style: 'plate',
      rect: { x: plate.x + plate.width * 0.13, y: plate.y + plate.height * 0.29, width: plate.width * 0.74, height: plate.height * 0.44 },
    },
    ...layout.knobs.map((knob, index): Label => ({
      text: KNOB_LEGENDS[index] ?? '',
      style: 'legend',
      rect: centred(knob.cx, knob.cy + knob.radius + 2 * s, 34 * s, 7 * s),
    })),
    ...layout.buttons.map((button, index): Label => ({
      text: KEY_LEGENDS[index] ?? '',
      style: 'legend',
      rect: centred(button.x + button.width / 2, button.y - 11 * s, button.width + 4 * s, 6.5 * s),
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
