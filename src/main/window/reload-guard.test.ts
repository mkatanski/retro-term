import { describe, expect, it } from 'vitest'
import { ReloadGuard } from './reload-guard'

describe('ReloadGuard', () => {
  it('allows a reload after a crash, but not one crash after the other', () => {
    const guard = new ReloadGuard()
    expect(guard.mayReload(1_000)).toBe(true)
    expect(guard.mayReload(4_000)).toBe(false)
  })

  it('forgets a crash after a while', () => {
    const guard = new ReloadGuard()
    expect(guard.mayReload(1_000)).toBe(true)
    expect(guard.mayReload(12_000)).toBe(true)
  })
})
