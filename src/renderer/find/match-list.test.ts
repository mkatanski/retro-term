import { describe, expect, it } from 'vitest'
import { MatchList } from './match-list'

const at = (startLine: number, startCol: number) => ({ startLine, startCol, endLine: startLine, endCol: startCol + 2 })

/** Two on each line, at 0 and at 10. */
function filled(lines: number): MatchList {
  const list = new MatchList()
  for (let line = 0; line < lines; line += 1) {
    list.push(at(line, 0))
    list.push(at(line, 10))
  }
  return list
}

describe('FIND-01 the list of matches', () => {
  it('keeps what is put in, over many pages', () => {
    const list = filled(5000)
    expect(list.count).toBe(10_000)
    expect(list.at(0)).toEqual(at(0, 0))
    expect(list.at(9999)).toEqual(at(4999, 10))
    expect(list.at(4097)).toEqual(at(2048, 10))
    expect(list.at(10_000)).toBeNull()
    expect(list.at(-1)).toBeNull()
  })

  it('finds the place of a position', () => {
    const list = filled(3000)
    expect(list.countUpTo(0, -1)).toBe(0)
    expect(list.countUpTo(0, 0)).toBe(1)
    expect(list.countUpTo(1500, 9)).toBe(3001)
    expect(list.countUpTo(1500, 10)).toBe(3002)
    expect(list.countUpTo(99_999, 0)).toBe(6000)
  })

  it('forgets old lines and the end', () => {
    const list = filled(5000)
    list.dropBefore(3000)
    expect(list.count).toBe(4000)
    expect(list.at(0)).toEqual(at(3000, 0))
    list.truncate(3)
    expect(list.count).toBe(3)
    expect(list.at(2)).toEqual(at(3001, 0))
    list.push(at(9000, 1))
    expect(list.at(3)).toEqual(at(9000, 1))
    list.dropBefore(10_000)
    expect(list.count).toBe(0)
    list.push(at(10_000, 0))
    expect(list.at(0)).toEqual(at(10_000, 0))
  })
})
