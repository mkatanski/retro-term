import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
    for (const shell of ['/opt/homebrew/bin/xonsh', '/bin/sh', '/bin/tcsh']) expect(integrateShell(shell, { HOME: '/x' }, installed)).toEqual(PLAIN)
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
    rmSync(installed.fishInit)
    rmSync(installed.elvishInit)
    expect(integrateShell('/bin/zsh', { HOME: '/x' }, installed)).toEqual(PLAIN)
    expect(integrateShell('/bin/bash', { HOME: '/x' }, installed)).toEqual(PLAIN)
    expect(integrateShell('/opt/homebrew/bin/fish', { HOME: '/x' }, installed)).toEqual(PLAIN)
    // An older elvish would not start with -l.
    for (const integration of [installed, null]) expect(integrateShell('/opt/homebrew/bin/elvish', { HOME: '/x' }, integration)).toEqual({ ...PLAIN, args: [] })
  })
})

describe('SHELL-12 integrateShell', () => {
  const root = mkdtempSync(join(tmpdir(), 'retro-term-integration-'))
  afterAll(() => {
    rmSync(root, { recursive: true, force: true })
  })
  const install = (name: string) => {
    const installed = installShellIntegration(join(root, name))
    if (installed === null) throw new Error('not installed')
    return installed
  }

  it('has fish read our file after the configuration of the user, which it does not touch', () => {
    const installed = install("it's a \\ folder")
    const env = { HOME: '/x', XDG_CONFIG_HOME: '/x/config' }
    expect(integrateShell('/opt/homebrew/bin/fish', env, installed)).toEqual({
      args: ['--login', '--init-command', `source '${root}/it\\'s a \\\\ folder/fish-init.fish'`],
      env,
      integrated: true,
    })
  })

  it('SHELL-11 tells the file for fish which commands there are and what runs them', () => {
    const installed = install('fish')
    const script = readFileSync(installed.fishInit, 'utf8')
    expect(script).toMatch(/^set -l commands imgcat/)
    expect(script).toContain(`\nset -l script '${root}/fish/commands.sh'\n`)
  })

  it('leaves the marks to a fish that sends them itself', () => {
    const script = readFileSync(install('marks').fishInit, 'utf8')
    const [before = '', after = ''] = script.split("if string match -qr '^[0-3]\\.' -- $FISH_VERSION\n")
    const guarded = after.slice(0, after.indexOf('\nend\n'))
    for (const sequence of [']133;A', ']133;C', ']133;D;', ']7;file://']) {
      expect(guarded).toContain(sequence)
      expect(script.split(sequence)).toHaveLength(2)
    }
    expect(before).not.toContain('printf')
  })

  it('SHELL-13 has elvish read our file, which knows our commands and runs that of the user', () => {
    const installed = install("elvish's")
    const env = { HOME: '/x', XDG_CONFIG_HOME: '/x/config' }
    expect(integrateShell('/opt/homebrew/bin/elvish', env, installed)).toEqual({ args: ['-rc', `${root}/elvish's/elvish-init.elv`], env, integrated: true })
    const script = readFileSync(installed.elvishInit, 'utf8')
    expect(script).toMatch(/^var commands = \[imgcat retro\]\n/)
    expect(script).toContain(`\nvar script = '${root}/elvish''s/commands.sh'\n`)
    expect(script).toContain('$runtime:rc-path')
  })

  it('starts nushell as a login shell, which reports by itself', () => {
    expect(integrateShell('/opt/homebrew/bin/nu', { HOME: '/x' }, install('nushell'))).toEqual({ args: ['--login'], env: { HOME: '/x' }, integrated: true })
  })
})
