import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import type { Link } from './find-link'
import { createUnderline } from './underline'

const link = (...parts: Link['parts']): Link => ({ target: 'https://example.com', isHidden: false, parts })
const underlined = ({ flags, cols }: CellGrid): string[] =>
  [...flags].flatMap((flag, index) => ((flag & CellFlag.Underline) === 0 ? [] : [`${Math.floor(index / cols)},${index % cols}`]))

describe('createUnderline', () => {
  it('LINK-02 underlines every part of the link in a copy, never in the terminal', () => {
    const grid = createCellGrid(4, 3)
    const shown = createUnderline().apply(grid, link({ row: 0, from: 3, to: 4 }, { row: 1, from: 0, to: 2 }))
    expect(underlined(shown)).toEqual(['0,3', '1,0', '1,1'])
    expect(underlined(grid)).toEqual([])
    expect(shown.revision).toBeGreaterThan(grid.revision)
  })

  it('LINK-02 costs nothing without a link, or while nothing changes', () => {
    const grid = createCellGrid(4, 3)
    const underline = createUnderline()
    expect(underline.apply(grid, null)).toBe(grid)
    expect(grid.revision).toBe(0)
    const shown = underline.apply(grid, link({ row: 0, from: 0, to: 2 }))
    expect(underline.apply(grid, link({ row: 0, from: 0, to: 2 }))).toBe(shown)
  })

  it('LINK-02 the revision rises with every change, also back to the terminal, or the line would stay', () => {
    const grid = createCellGrid(4, 3)
    const underline = createUnderline()
    const revisions = [grid.revision]
    const look = (target: Link | null): readonly string[] => {
      const shown = underline.apply(grid, target)
      revisions.push(shown.revision)
      return underlined(shown)
    }
    expect(look(link({ row: 0, from: 0, to: 1 }))).toEqual(['0,0'])
    expect(look(link({ row: 1, from: 0, to: 1 }))).toEqual(['1,0'])
    grid.revision += 5
    expect(look(link({ row: 1, from: 0, to: 1 }))).toEqual(['1,0'])
    expect(look(null)).toEqual([])
    expect(revisions).toEqual([...new Set(revisions)].sort((a, b) => a - b))
  })

  it('LINK-02 stays inside a grid that has just become smaller', () => {
    const grid = createCellGrid(2, 1)
    const shown = createUnderline().apply(grid, link({ row: 0, from: 1, to: 9 }, { row: 4, from: 0, to: 2 }))
    expect(shown.flags).toHaveLength(2)
    expect(underlined(shown)).toEqual(['0,1'])
  })
})
