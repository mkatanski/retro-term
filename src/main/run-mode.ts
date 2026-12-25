import { resolve } from 'node:path'

/** The `RETRO_TERM_*` switches, see CLAUDE.md. */
export interface RunMode {
  /** An automated test drives the app: nothing may be shown, focused or written to the real clipboard. */
  readonly e2e: boolean
  /** The boot sequence stays off whatever the settings say. `RETRO_TERM_BOOT` turns it back on for its own test. */
  readonly skipBoot: boolean
  readonly simulateNoGpu: boolean
  readonly userDataDir: string | null
  /** A test's load of the machine, 0..1, reported once at the start. A test without it hears of no load at all. */
  readonly load: number | null
  /** An accelerator that belongs to another app, as far as a test can tell. */
  readonly takenShortcut: string | null
}

export function readRunMode(env: NodeJS.ProcessEnv): RunMode {
  const isOn = (name: string): boolean => env[name] === '1'
  const userData = env.RETRO_TERM_USER_DATA
  const taken = env.RETRO_TERM_TAKEN
  const e2e = isOn('RETRO_TERM_E2E')
  return {
    e2e,
    skipBoot: e2e && !isOn('RETRO_TERM_BOOT'),
    simulateNoGpu: isOn('RETRO_TERM_NO_GPU'),
    userDataDir: userData ? resolve(userData) : null,
    load: e2e ? parseLoad(env.RETRO_TERM_LOAD) : null,
    takenShortcut: e2e && taken ? taken : null,
  }
}

function parseLoad(value = ''): number | null {
  const load = value.trim() === '' ? Number.NaN : Number(value)
  return load >= 0 && load <= 1 ? load : null
}
