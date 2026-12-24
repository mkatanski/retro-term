import { describe, expect, it, vi } from 'vitest'
import { createCellGrid } from '../contracts/cell-grid'
import { createMirrorFeed } from './mirror-feed'

function setup() {
  const grid = createCellGrid(2, 1)
  const session = { grid }
  const update = vi.fn<(source: typeof session) => void>()
  return { grid, session, update, feed: createMirrorFeed({ update }) }
}

describe('createMirrorFeed', () => {
  it('copies a change at once when the last one is long ago', () => {
    const { session, update, feed } = setup()
    expect(feed.update(session, 1)).toBe(Number.POSITIVE_INFINITY)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('spares the DOM during a flood of output, and catches up after it', () => {
    const { grid, session, update, feed } = setup()
    feed.update(session, 1)
    grid.revision += 1
    expect(feed.update(session, 1.01)).toBeCloseTo(1.05)
    expect(update).toHaveBeenCalledTimes(1)
    expect(feed.update(session, 1.051)).toBe(Number.POSITIVE_INFINITY)
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('does nothing while nothing changes', () => {
    const { session, update, feed } = setup()
    feed.update(session, 1)
    feed.update(session, 2)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('can be made to catch up at once', () => {
    const { grid, session, update, feed } = setup()
    feed.update(session, 1)
    grid.revision += 1
    feed.flush(session)
    expect(update).toHaveBeenCalledTimes(2)
  })
})
