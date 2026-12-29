import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { quitAfter } from './quit-after'

/** Quits like Electron: only when no listener prevents it, and not again before all of them have been asked. */
class FakeApp extends EventEmitter {
  quits = 0
  private asking = false
  quit(): void {
    if (this.asking) return
    this.asking = true
    let prevented = false
    this.emit('will-quit', { preventDefault: () => { prevented = true } })
    // Promises settle before Electron takes its turn again.
    queueMicrotask(() => queueMicrotask(() => queueMicrotask(() => {
      this.asking = false
      if (!prevented) this.quits += 1
    })))
  }
}

describe('APP-06 quitAfter', () => {
  it('holds the quit until everything has ended, and starts that only once', async () => {
    const app = new FakeApp()
    let finish: () => void = () => undefined
    const end = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    quitAfter(app, end)
    app.quit()
    await Promise.resolve()
    app.quit()
    expect(app.quits).toBe(0)
    expect(end).toHaveBeenCalledOnce()
    finish()
    await vi.waitFor(() => { expect(app.quits).toBe(1) })
  })

  it('quits all the same when something goes wrong while it ends', async () => {
    const app = new FakeApp()
    quitAfter(app, () => Promise.reject(new Error('a shell that nobody knows')))
    app.quit()
    await vi.waitFor(() => { expect(app.quits).toBe(1) })
  })

  it('quits when there was nothing to end', async () => {
    const app = new FakeApp()
    quitAfter(app, () => Promise.resolve())
    app.quit()
    await vi.waitFor(() => { expect(app.quits).toBe(1) })
  })
})
