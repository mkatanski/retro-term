import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorLog, LONGEST_ENTRY, MOST_ENTRIES } from './error-log'
import { keepRunning } from './keep-running'

describe('APP-12 an error nobody has caught', () => {
  let folder: string
  let path: string
  let log: ErrorLog
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    folder = mkdtempSync(join(tmpdir(), 'retro-term-errors-'))
    path = join(folder, 'errors.log')
    log = new ErrorLog(path, () => new Date('2026-12-25T10:38:00Z'))
  })
  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(folder, { recursive: true })
  })

  it('is written down, and has a listener, so that Electron opens no dialog, which would stop everything', () => {
    const process = new EventEmitter()
    keepRunning(process, log)
    expect(process.listenerCount('uncaughtException')).toBe(1)
    process.emit('uncaughtException', new TypeError('conversion failure'))
    const text = readFileSync(path, 'utf8')
    expect(text).toMatch(/^2026-12-25T10:38:00\.000Z TypeError: conversion failure\n {4}at /)
    expect(console.error).toHaveBeenCalledOnce()
  })

  it('replaces those of an earlier run, and stands next to those of this one', () => {
    writeFileSync(path, 'old\n')
    log.add(new Error('one'))
    log.add('two')
    const text = readFileSync(path, 'utf8')
    expect(text).not.toContain('old')
    expect(text).toContain('Error: one')
    expect(text).toContain("'two'")
  })

  it('cannot fill the disk: 125 errors a second are possible while the monitor travels', () => {
    for (let n = 0; n < MOST_ENTRIES + 50; n++) log.add('x'.repeat(LONGEST_ENTRY * 2))
    const text = readFileSync(path, 'utf8')
    expect(text.trimEnd().split('\n')).toHaveLength(MOST_ENTRIES)
    expect(text.length).toBeLessThan(MOST_ENTRIES * (LONGEST_ENTRY + 40))
  })

  it('causes no other when the file cannot be written', () => {
    const lost = new ErrorLog(join(folder, 'missing', 'errors.log'), () => new Date(0))
    expect(() => { lost.add(new Error('one')) }).not.toThrow()
  })
})
