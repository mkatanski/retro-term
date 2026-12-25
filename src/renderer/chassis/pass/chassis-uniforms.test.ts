import { describe, expect, it } from 'vitest'
import { hexToLinear } from '../../gpu/phosphor'
import { computeLayout } from '../layout'
import chassisWgsl from './chassis.wgsl?raw'
import { CHASSIS_FLOATS, packChassis } from './chassis-uniforms'
import { computeLabels, packLabelAtlas } from './labels'
import { CHANNEL_LAMP_COLOUR, LED_COLOURS, phosphorColour, screwSlotAngles, ventSlots } from './parts'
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
    close(at('body'), [0, 0, 2566, 1722])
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
    layout.keys.forEach((key, index) => {
      close(at('keys', index), [key.x * 2, key.y * 2, key.width * 2, key.height * 2])
    })
    layout.screws.forEach((screw, index) => {
      close(at('screws', index), [screw.cx * 2, screw.cy * 2, screw.radius * 2, screwSlotAngles()[index] ?? Number.NaN])
    })
  })

  it('CHAN-08 CTRL-08 writes both switches with their lamps, and none where there is none', () => {
    ;[layout.channelSwitch, layout.phosphorSwitch].forEach(({ knob, lamps }, index) => {
      close(at('switches', index), [knob.cx * 2, knob.cy * 2, knob.radius * 2, 0])
      lamps.forEach((lamp, position) => {
        close(at('switch_lamps', index * 8 + position), [lamp.cx * 2, lamp.cy * 2, lamp.radius * 2, 0])
      })
    })
    for (const position of [13, 14, 15]) close(at('switch_lamps', position), [0, 0, 0, 0])
    close(at('switch_colors', 7), [...CHANNEL_LAMP_COLOUR, 1])
    close(at('switch_colors', 8 + 1), [...phosphorColour('ice'), 1])
    close(at('switch_colors', 8 + 3), [...hexToLinear(0xc4701c), 1])
  })

  it('CHASSIS-04 writes where each label is in the window and in the atlas', () => {
    atlas.cells.forEach((cell, index) => {
      close(at('labels', index), [cell.x, cell.y, cell.width, cell.height])
      close(at('label_cells', index), [cell.atlasX, cell.atlasY, cell.style === 'plate' ? 0 : 1, 0])
    })
  })

  it('CTRL-03 writes the colours of the lamps', () => {
    close(at('led_colors', 0), [...LED_COLOURS[0], 1])
    close(at('led_colors', 2), [...LED_COLOURS[2], 1])
  })

  it('refuses a target of the wrong size', () => {
    expect(() => { packChassis(new Float32Array(8), layout, dpr, atlas.cells) }).toThrow(/340/)
  })
})
