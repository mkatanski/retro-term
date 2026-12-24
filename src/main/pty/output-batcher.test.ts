import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FLUSH_INTERVAL_MS, MAX_CHUNK_CHARS, OutputBatcher } from './output-batcher'

describe('SHELL-07 OutputBatcher', () => {
  let sent: string[]
  let batcher: OutputBatcher

  beforeEach(() => {
    vi.useFakeTimers()
    sent = []
    batcher = new OutputBatcher((chunk) => sent.push(chunk))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('sends the echo of a key press at once', () => {
    batcher.push('a')
    expect(sent).toEqual(['a'])
  })

  it('collects what follows within one interval into one chunk', () => {
    batcher.push('a')
    batcher.push('b')
    batcher.push('c')
    expect(sent).toEqual(['a'])
    vi.advanceTimersByTime(FLUSH_INTERVAL_MS)
    expect(sent).toEqual(['a', 'bc'])
  })

  it('holds a long first piece for one interval, so a redraw arrives whole', () => {
    batcher.push('x'.repeat(1000))
    batcher.push('y'.repeat(1000))
    expect(sent).toEqual([])
    vi.advanceTimersByTime(FLUSH_INTERVAL_MS)
    expect(sent).toEqual(['x'.repeat(1000) + 'y'.repeat(1000)])
  })

  it('is ready for the next echo after a quiet interval', () => {
    batcher.push('a')
    vi.advanceTimersByTime(FLUSH_INTERVAL_MS)
    batcher.push('b')
    expect(sent).toEqual(['a', 'b'])
  })

  it('never waits with a full chunk and never sends a larger one', () => {
    batcher.push('x'.repeat(2 * MAX_CHUNK_CHARS + 10))
    expect(sent.map((chunk) => chunk.length)).toEqual([MAX_CHUNK_CHARS, MAX_CHUNK_CHARS])
    vi.advanceTimersByTime(FLUSH_INTERVAL_MS)
    expect(sent.at(-1)).toBe('x'.repeat(10))
  })

  it('never cuts a surrogate pair at the chunk limit', () => {
    batcher.push(`${'x'.repeat(MAX_CHUNK_CHARS - 1)}😀end`)
    expect(sent.map((chunk) => chunk.length)).toEqual([MAX_CHUNK_CHARS - 1])
    batcher.flush()
    expect(sent[1]).toBe('😀end')
  })

  it('waits for the second half of a surrogate pair', () => {
    batcher.push('a\ud83d')
    expect(sent).toEqual(['a'])
    batcher.push('\ude00')
    vi.advanceTimersByTime(FLUSH_INTERVAL_MS)
    expect(sent).toEqual(['a', '😀'])
  })

  it('flushes everything at the end and leaves no timer behind', () => {
    batcher.push('a')
    batcher.push('bye\ud83d')
    batcher.flush()
    expect(sent).toEqual(['a', 'bye\ud83d'])
    expect(vi.getTimerCount()).toBe(0)
  })
})
