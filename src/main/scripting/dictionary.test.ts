import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APPLICATION_PROPERTIES, CHANNEL, CHANNEL_PROPERTIES, EVENTS, PARAMETERS } from './dictionary'

const file = join(import.meta.dirname, '../../../build/Retro-Term.sdef')
const source = readFileSync(file, 'utf8').replace(/<!--.*?-->/gs, '')

/** The attributes of every element with this name, in order. */
const elements = (name: string, text = source): Record<string, string>[] =>
  [...text.matchAll(new RegExp(`<${name}\\b([^>]*)>`, 'g'))].map(([, attributes = '']) =>
    Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key = '', value = '']) => [key, value])))
const codes = (name: string, text = source): string[] => elements(name, text).map(({ code = '' }) => code)
const classOf = (name: string): string => new RegExp(`<class name="${name}".*?</class>`, 's').exec(source)?.[0] ?? ''

describe('SCRIPT-01 the scripting dictionary', () => {
  it('is one that macOS can read', () => {
    expect(execFileSync('xmllint', ['--noout', '--nonet', file], { encoding: 'utf8' })).toBe('')
    for (const code of [...codes('class'), ...codes('property'), ...codes('parameter')]) expect(code).toHaveLength(4)
    for (const code of codes('command')) expect(code).toHaveLength(8)
  })

  it('has the application with its channels, and what is told about a channel', () => {
    expect(elements('class').map(({ name }) => name)).toEqual(['application', 'channel'])
    expect(elements('element')).toEqual([{ type: 'channel', access: 'r' }])
    expect(elements('property', classOf('channel')).map(({ name }) => name)).toEqual(['id', 'title', 'folder', 'shown', 'busy'])
  })

  it('has the codes that the app understands, and no others', () => {
    const { get, set, ...own } = EVENTS
    expect(codes('command').sort()).toEqual(Object.values(own).sort())
    // Cocoa has these two without a word in the dictionary.
    expect([get, set]).toEqual(['coregetd', 'coresetd'])
    expect(codes('class')).toContain(CHANNEL)
    expect(codes('property', classOf('channel')).sort()).toEqual(Object.values(CHANNEL_PROPERTIES).sort())
    expect(codes('property', classOf('application')).sort()).toEqual(Object.values(APPLICATION_PROPERTIES).sort())
    const { direct, ...named } = PARAMETERS
    expect(direct).toBe('----')
    expect([...new Set(codes('parameter'))].sort()).toEqual(Object.values(named).sort())
  })
})

describe('SCRIPT-04 the scripting dictionary', () => {
  it('has no word for the text of a channel or the clipboard', () => {
    const names = ['class', 'property', 'command', 'parameter', 'element', 'enumerator', 'value-type', 'record-type'].flatMap((name) => elements(name)).map(({ name = '', type = '' }) => `${name} ${type}`)
    expect(names.length).toBeGreaterThan(10)
    for (const name of names) {
      expect(name).not.toMatch(/content|screen|scrollback|history|buffer|output|line|word|character|select|clipboard|paste|copy|copied/i)
    }
  })

  it('SCRIPT-03 API-06 has no word that types into a shell', () => {
    const names = ['command', 'parameter'].flatMap((name) => elements(name)).map(({ name = '' }) => name)
    expect(names).toEqual(['count', 'exists', 'new channel', 'show', 'close', 'press', 'each', 'in folder'])
  })

  it('lets nothing be changed but by its commands', () => {
    for (const property of elements('property')) expect(property.access, property.name).toBe('r')
  })
})
