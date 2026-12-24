import { describe, expect, it } from 'vitest'
import { afterExit, exitNotice, noShellNotice } from './shell-exit'

describe('afterExit', () => {
  it.each([
    [0, 0.1, 'close'],
    [0, 60, 'close'],
    [1, 60, 'close'],
    [1, 1.9, 'wait'],
    [127, 0, 'wait'],
    [1, 2, 'close'],
  ] as const)('SHELL-06 exit code %i after %f s: %s', (exitCode, seconds, expected) => {
    expect(afterExit(exitCode, seconds)).toBe(expected)
  })
})

describe('notices', () => {
  it('SHELL-06 name the shell, its exit code and what to do', () => {
    expect(exitNotice('zsh', 1)).toBe('zsh exited with code 1. Press any key to close.')
  })

  it('give the reason why no shell could start, without the wrapping of the IPC', () => {
    const error = new Error("Error invoking remote method 'pty:spawn': Error: No usable shell")
    expect(noShellNotice(error)).toBe('No shell could be started: No usable shell. Press any key to close.')
    expect(noShellNotice('odd')).toBe('No shell could be started: odd. Press any key to close.')
  })
})
