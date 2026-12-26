import { describe, expect, it } from 'vitest'
import { parseColorSpec } from './color-spec'

describe('parseColorSpec', () => {
  it.each([
    ['rgb:ff/80/00', 0xff8000],
    ['rgb:f/8/0', 0xff8800],
    ['rgb:fff/800/000', 0xff8000],
    ['rgb:ffff/8080/0000', 0xff8000],
    ['rgb:F5F5/c2c2/6666', 0xf5c266],
    ['RGB:Ff/80/00', 0xff8000],
    // Each part has as many digits as it likes.
    ['rgb:f/80/0000', 0xff8000],
    ['rgb:0/0/1', 0x000011],
  ])('COLOR-07 reads %s, whose parts are scaled', (spec, color) => {
    expect(parseColorSpec(spec)).toBe(color)
  })

  it.each([
    ['#ff8000', 0xff8000],
    // X takes the digits for the upper bits of each part.
    ['#f80', 0xf08000],
    ['#fff888000', 0xff8800],
    ['#FFFF88880000', 0xff8800],
  ])('COLOR-07 reads %s, whose digits are the upper ones', (spec, color) => {
    expect(parseColorSpec(spec)).toBe(color)
  })

  it.each([
    '', 'red', '#', '#ff', '#ffff', '#ff80000', '#fff8880001', '#gg0000', 'ff8000', 'rgb:', 'rgb:ff/80', 'rgb:ff/80/00/00', 'rgb:fffff/0/0',
    'rgb:ff/80/', 'rgb: ff/80/00', ' #ff8000', '#ff8000 ', '#ff8000\n', 'rgba:ff/80/00/ff', 'rgbi:1/0/0', `#${'0'.repeat(100_000)}`,
  ])('COLOR-07 does not read %j', (spec) => {
    expect(parseColorSpec(spec)).toBeNull()
  })
})
