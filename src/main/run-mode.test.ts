import { describe, expect, it } from 'vitest'
import { readRunMode } from './run-mode'

describe('readRunMode', () => {
  it('is a normal run when no switch is set', () => {
    expect(readRunMode({ HOME: '/Users/me' })).toEqual({ e2e: false, skipBoot: false, simulateNoGpu: false, userDataDir: null })
  })

  it('reads every switch', () => {
    const env = { RETRO_TERM_E2E: '1', RETRO_TERM_BOOT: '1', RETRO_TERM_NO_GPU: '1', RETRO_TERM_USER_DATA: '/tmp/data' }
    expect(readRunMode(env)).toEqual({ e2e: true, skipBoot: false, simulateNoGpu: true, userDataDir: '/tmp/data' })
  })

  it('turns the boot sequence off in tests only', () => {
    expect(readRunMode({ RETRO_TERM_E2E: '1' }).skipBoot).toBe(true)
    expect(readRunMode({ RETRO_TERM_BOOT: '1' }).skipBoot).toBe(false)
  })

  it('treats anything but 1 as off and an empty directory as not given', () => {
    const env = { RETRO_TERM_E2E: '0', RETRO_TERM_BOOT: '', RETRO_TERM_NO_GPU: 'no', RETRO_TERM_USER_DATA: '' }
    expect(readRunMode(env)).toEqual({ e2e: false, skipBoot: false, simulateNoGpu: false, userDataDir: null })
  })

  it('resolves a relative directory, because Electron accepts absolute ones only', () => {
    expect(readRunMode({ RETRO_TERM_USER_DATA: 'data' }).userDataDir).toBe(`${process.cwd()}/data`)
  })
})
