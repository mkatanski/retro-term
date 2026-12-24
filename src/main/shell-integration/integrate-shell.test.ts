import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installShellIntegration, zshEnvFile } from './install'
import { integrateShell } from './integrate-shell'

const PLAIN = { args: ['-l'], env: { HOME: '/x' }, integrated: false }

describe('SHELL-06 integrateShell', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'retro-term-integration-'))
  })
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('starts a plain login shell when it does not know the shell', () => {
    const installed = installShellIntegration(dir)
    for (const shell of ['/opt/homebrew/bin/fish', '/bin/sh']) expect(integrateShell(shell, { HOME: '/x' }, installed)).toEqual(PLAIN)
  })

  it('starts a plain login shell when the scripts could not be written', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const file = join(dir, 'file')
    writeFileSync(file, '')
    const installed = installShellIntegration(join(file, 'inside'))
    expect(installed).toBeNull()
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
    expect(integrateShell('/bin/zsh', { HOME: '/x' }, installed)).toEqual(PLAIN)
  })

  it('starts a plain login shell when the scripts have become unreadable or are gone', () => {
    const installed = installShellIntegration(dir)
    if (installed === null) throw new Error('not installed')
    chmodSync(zshEnvFile(installed), 0o000)
    rmSync(installed.bashInit)
    expect(integrateShell('/bin/zsh', { HOME: '/x' }, installed)).toEqual(PLAIN)
    expect(integrateShell('/bin/bash', { HOME: '/x' }, installed)).toEqual(PLAIN)
  })
})
