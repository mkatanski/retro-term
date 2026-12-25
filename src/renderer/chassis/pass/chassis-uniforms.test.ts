import { describe, expect, it } from 'vitest'
import { hexToLinear } from '../../gpu/phosphor'
import { computeLayout } from '../layout'
import chassisWgsl from './chassis.wgsl?raw'
import { CHASSIS_FLOATS, packChassis } from './chassis-uniforms'
import { computeLabels, packLabelAtlas } from './labels'
import { CHANNEL_LAMP_COLOUR, LED_COLOURS, screwSlotAngles, ventSlots } from './parts'
import { vec4StructLayout } from './wgsl-struct'

describe('packChassis', () => {
  const layout = computeLayout({ width: 1283, height: 861 })
  const dpr = 2
  const atlas = packLabelAtlas(computeLabels(layout), dpr)
  const { offsets, size } = vec4StructLayout(chassisWgsl, 'Chassis')
  const data = new Float32Array(CHASSIS_FLOATS)
  packChassis(data, layout, dpr, atlas.cells)

  const at = (name: string, index = 0): number[] => {
    const offset = offsets.get(name)
    if (offset === undefined) throw new Error(`no field ${name}`)
    return [...data.subarray(offset + index * 4, offset + index * 4 + 4)]
  }
  const close = (actual: number[], expected: number[]): void => {
    expect(actual).toHaveLength(expected.length)
    actual.forEach((value, index) => { expect(value).toBeCloseTo(expected[index] ?? Number.NaN, 3) })
  }

  it('is exactly as large as the Chassis struct in chassis.wgsl', () => {
    expect(size).toBe(CHASSIS_FLOATS)
  })

  it('CHASSIS-01 writes window, body, recess and screen in device px', () => {
    close(at('window'), [2566, 1722, 2, layout.scale * 2])
    close(at('body'), [28, 28, 2510, 1666])
    close(at('recess'), [layout.recess.x * 2, layout.recess.y * 2, layout.recess.width * 2, layout.recess.height * 2])
    close(at('screen'), [layout.screen.x * 2, layout.screen.y * 2, layout.screen.width * 2, layout.screen.height * 2])
    close(at('radii'), [layout.body.radius * 2, layout.recess.radius * 2, layout.screen.radius * 2, 0])
  })

  it('CHASSIS-05 writes plate, vents, speaker and their slot rows', () => {
    close(at('plate'), [layout.plate.x * 2, layout.plate.y * 2, layout.plate.width * 2, layout.plate.height * 2])
    close(at('vents'), [layout.vents.x * 2, layout.vents.y * 2, layout.vents.width * 2, layout.vents.height * 2])
    close(at('speaker'), [layout.speaker.x * 2, layout.speaker.y * 2, layout.speaker.width * 2, layout.speaker.height * 2])
    const vents = ventSlots(layout)
    close(at('slots'), [vents.count, vents.pitch * 2, 4, 9 * layout.scale * 2])
  })

  it('CHASSIS-05 writes every knob, lamp, key and screw', () => {
    layout.knobs.forEach((knob, index) => { close(at('knobs', index), [knob.cx * 2, knob.cy * 2, knob.radius * 2, 0]) })
    layout.leds.forEach((led, index) => { close(at('leds', index), [led.cx * 2, led.cy * 2, led.radius * 2, 0]) })
    layout.buttons.forEach((button, index) => {
      close(at('buttons', index), [button.x * 2, button.y * 2, button.width * 2, button.height * 2])
    })
    layout.screws.forEach((screw, index) => {
      close(at('screws', index), [screw.cx * 2, screw.cy * 2, screw.radius * 2, screwSlotAngles()[index] ?? Number.NaN])
    })
  })

  it('CHAN-08 writes the channel switch and its eight lamps', () => {
    const { channelKnob, channelLamps } = layout
    close(at('channel_knob'), [channelKnob.cx * 2, channelKnob.cy * 2, channelKnob.radius * 2, 0])
    expect(channelLamps).toHaveLength(8)
    channelLamps.forEach((lamp, index) => { close(at('channel_lamps', index), [lamp.cx * 2, lamp.cy * 2, lamp.radius * 2, 0]) })
    close(at('channel_color'), [...CHANNEL_LAMP_COLOUR, 1])
  })

  it('CHASSIS-04 writes where each label is in the window and in the atlas', () => {
    atlas.cells.forEach((cell, index) => {
      close(at('labels', index), [cell.x, cell.y, cell.width, cell.height])
      close(at('label_cells', index), [cell.atlasX, cell.atlasY, cell.style === 'plate' ? 0 : 1, 0])
    })
  })

  it('CTRL-02 CTRL-03 writes key and lamp colours', () => {
    close(at('key_colors', 3), [...hexToLinear(0xc4701c), 1])
    close(at('led_colors', 0), [...LED_COLOURS[0], 1])
    close(at('led_colors', 2), [...LED_COLOURS[2], 1])
  })

  it('refuses a target of the wrong size', () => {
    expect(() => { packChassis(new Float32Array(8), layout, dpr, atlas.cells) }).toThrow(/256/)
  })
})
