import { describe, expect, it } from 'vitest'
import { isProgress, isSameProgress, readProgress, type Progress } from './progress'

const before: Progress = { state: 'value', value: 40 }

describe('readProgress TERM-13', () => {
  it.each<[string, Progress | null]>([
    ['4;0', null],
    ['4;0;', null],
    ['4;0;50', null],
    ['4;1;50', { state: 'value', value: 50 }],
    ['4;1;50;', { state: 'value', value: 50 }],
    ['4;1;007', { state: 'value', value: 7 }],
    ['4;1', { state: 'value', value: 0 }],
    ['4;2;80', { state: 'error', value: 80 }],
    ['4;3', { state: 'unknown', value: null }],
    ['4;3;', { state: 'unknown', value: null }],
    ['4;3;70', { state: 'unknown', value: null }],
    ['4;4;10', { state: 'paused', value: 10 }],
  ])('reads %s', (data, expected) => {
    expect(readProgress(data, before)).toEqual({ progress: expected })
  })

  it.each([['4;1;100', 100], ['4;1;101', 100], ['4;1;99999999999999999999999', 100], ['4;1;-1', 0], ['4;1;-0', 0]])('keeps the value of %s within 0 to 100', (data, value) => {
    const read = readProgress(data, null)
    expect(read?.progress?.value).toBe(value)
    expect(Object.is(read?.progress?.value, -0)).toBe(false)
  })

  it('an error and a pause without a value stay where the work was', () => {
    expect(readProgress('4;2', before)).toEqual({ progress: { state: 'error', value: 40 } })
    expect(readProgress('4;4;', before)).toEqual({ progress: { state: 'paused', value: 40 } })
    expect(readProgress('4;2', null)).toEqual({ progress: { state: 'error', value: null } })
  })

  it.each(['4', '4;', '4;5', '4;9;50', '4;x', '4;1;x', '4;1;5x', '4;1;5;5', '4;1;1.5', '4;1; 5', '4;11', '4;-1', '4;1;50%', `4;1;${'9'.repeat(1000)}`])('ignores the damaged %s', (data) => {
    expect(isProgress(data)).toBe(true)
    expect(readProgress(data, before)).toBeNull()
  })

  it('leaves everything else under that number alone', () => {
    for (const data of ['', 'Build done', '9;/tmp', '40;1', '4 tests failed', '1;4;1']) expect(isProgress(data), data).toBe(false)
  })
})

describe('isSameProgress', () => {
  it('compares what is said', () => {
    expect(isSameProgress(null, null)).toBe(true)
    expect(isSameProgress(before, { ...before })).toBe(true)
    expect(isSameProgress(before, null)).toBe(false)
    expect(isSameProgress(before, { state: 'error', value: 40 })).toBe(false)
    expect(isSameProgress(before, { state: 'value', value: 41 })).toBe(false)
  })
})
