import { describe, expect, it } from 'vitest'
import { findScroll } from './find-scroll'

const BLANK = 0
const rows = (...hashes: number[]): Int32Array => Int32Array.from(hashes)

describe('findScroll', () => {
  it('is 0 when nothing moved', () => {
    expect(findScroll(rows(1, 2, 3), rows(1, 2, 3), BLANK)).toBe(0)
    expect(findScroll(rows(1, 2, 3), rows(1, 9, 3), BLANK)).toBe(0)
  })

  it('counts the rows the text moved up', () => {
    expect(findScroll(rows(1, 2, 3, 4), rows(2, 3, 4, 5), BLANK)).toBe(1)
    expect(findScroll(rows(1, 2, 3, 4), rows(4, 5, 6, 7), BLANK)).toBe(3)
  })

  it('is negative when the text moved down', () => {
    expect(findScroll(rows(1, 2, 3, 4), rows(8, 9, 1, 2), BLANK)).toBe(-2)
  })

  it('sees a scrolling region between fixed rows', () => {
    expect(findScroll(rows(10, 1, 2, 3, 20), rows(10, 2, 3, 4, 21), BLANK)).toBe(1)
  })

  it('does not take a repeated line for a moved one', () => {
    expect(findScroll(rows(1, 0, 0), rows(1, 1, 0), BLANK)).toBe(0)
  })

  it('takes no evidence from blank rows', () => {
    expect(findScroll(rows(1, 0, 0, 0), rows(2, 3, 0, 0), BLANK)).toBe(0)
  })
})
