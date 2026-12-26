import { describe, expect, it } from 'vitest'
import { moveMark, scrollView, viewOf, type ListView } from './list-view'

const at = (first: number, marked: number): ListView => ({ first, marked })

describe('PAL-03 the mark and what is in view', () => {
  it('the mark is always in view, whatever has become of the list', () => {
    expect(viewOf(at(0, 0), 10, 4)).toEqual(at(0, 0))
    expect(viewOf(at(0, 7), 10, 4)).toEqual(at(4, 7))
    expect(viewOf(at(6, 2), 10, 4)).toEqual(at(2, 2))
    // The list is shorter now, and there is no empty room below it.
    expect(viewOf(at(6, 9), 5, 4)).toEqual(at(1, 4))
    expect(viewOf(at(6, 9), 0, 4)).toEqual(at(0, -1))
    expect(viewOf(at(0, -1), 3, 4)).toEqual(at(0, 0))
    // More room, such as after a resize.
    expect(viewOf(at(6, 9), 10, 20)).toEqual(at(0, 9))
  })

  it('a key pressed anew moves on by one row, and the list only as far as it has to', () => {
    expect(moveMark(at(0, 0), 1, 10, 4, false)).toEqual(at(0, 1))
    expect(moveMark(at(0, 3), 1, 10, 4, false)).toEqual(at(1, 4))
    expect(moveMark(at(3, 3), -1, 10, 4, false)).toEqual(at(2, 2))
  })

  it('stops at the ends', () => {
    expect(moveMark(at(0, 0), -1, 10, 4, false)).toEqual(at(0, 0))
    expect(moveMark(at(6, 9), 1, 10, 4, false)).toEqual(at(6, 9))
    expect(moveMark(at(0, -1), 1, 0, 4, false)).toEqual(at(0, -1))
  })

  it('NFR-08 a key held down turns whole pages, so that the list stands still in between', () => {
    expect(moveMark(at(0, 3), 1, 20, 4, true)).toEqual(at(4, 4))
    expect(moveMark(at(8, 8), -1, 20, 4, true)).toEqual(at(4, 7))
    expect(moveMark(at(14, 17), 1, 20, 4, true)).toEqual(at(16, 18))
    expect(moveMark(at(2, 2), -1, 20, 4, true)).toEqual(at(0, 1))
  })

  it('goes on by whole pages', () => {
    expect(moveMark(at(0, 1), 4, 20, 4, false)).toEqual(at(4, 5))
    expect(moveMark(at(4, 5), -4, 20, 4, false)).toEqual(at(0, 1))
    expect(moveMark(at(14, 17), 4, 20, 4, false)).toEqual(at(16, 19))
    expect(moveMark(at(2, 3), -4, 20, 4, false)).toEqual(at(0, 0))
  })

  it('the wheel moves the list, and takes the mark along where it would go out of view', () => {
    expect(scrollView(at(0, 1), 1, 20, 4)).toEqual(at(1, 1))
    expect(scrollView(at(1, 1), 3, 20, 4)).toEqual(at(4, 4))
    expect(scrollView(at(4, 7), -3, 20, 4)).toEqual(at(1, 4))
    expect(scrollView(at(16, 19), 3, 20, 4)).toEqual(at(16, 19))
    expect(scrollView(at(0, 0), 3, 2, 4)).toEqual(at(0, 0))
  })
})
