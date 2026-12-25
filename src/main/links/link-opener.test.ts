import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createLinkOpener } from './link-opener'
import { RecordingDesk } from './recording-desk'

let root: string
let desk: RecordingDesk
const open = (target: string) => createLinkOpener({ desk, host: () => 'mac.local' })(target)
const at = (name: string): string => join(root, name)
const link = (name: string): string => pathToFileURL(at(name)).href

const MACH_O = Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 7, 0, 0, 1])
const ALIAS = Buffer.from('book\0\0\0\0mark\0\0\0\0')

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'retro-term-links-')))
  const files: Readonly<Record<string, string | Buffer>> = {
    'notes.txt': 'x', 'no extension': 'x', 'za żółć #1?.md': 'x', 'app.ts': 'x', 'picture.png': 'x', 'empty.log': '', 'a:12': 'x',
    'run.command': 'x', 'LOUD.Command': 'x', 'set.terminal': 'x', 'tool.sh': 'x', 'tool.py': 'x', 'java.jar': 'x', 'disk.dmg': 'x', 'install.pkg': 'x',
    'go.webloc': 'x', 'go.fileloc': 'x', 'go.inetloc': 'x', 'go.url': 'x', 'script.scpt': 'x', 'profile.mobileconfig': 'x', 'macro.docm': 'x', 'old.doc': 'x', 'old.xls': 'x',
    'executable.txt': 'x', 'shebang.txt': '#!/bin/sh\n', 'binary.txt': MACH_O, 'alias.txt': ALIAS, 'secret.txt': 'x',
  }
  for (const [name, content] of Object.entries(files)) writeFileSync(at(name), content)
  chmodSync(at('executable.txt'), 0o755)
  chmodSync(at('secret.txt'), 0)
  for (const folder of ['folder', 'Some.app/Contents/MacOS', 'Plain/Contents', 'thing.workflow', 'v1.2']) mkdirSync(at(folder), { recursive: true })
  symlinkSync(at('notes.txt'), at('to notes'))
  symlinkSync(at('Some.app'), at('innocent.txt'))
  symlinkSync(at('nowhere'), at('dangling.txt'))
})
afterAll(() => {
  chmodSync(at('secret.txt'), 0o600)
  rmSync(root, { recursive: true, force: true })
})
beforeEach(() => { desk = new RecordingDesk() })

describe('addresses', () => {
  it.each([
    ['https://example.com/a?b=c#d', 'https://example.com/a?b=c#d'],
    ['HTTP://Example.com', 'http://example.com/'],
    ['ftp://example.com/file', 'ftp://example.com/file'],
    ['mailto:me@example.com?subject=a%20b', 'mailto:me@example.com?subject=a%20b'],
    ['https://example.com/zażółć', 'https://example.com/za%C5%BC%C3%B3%C5%82%C4%87'],
  ])('LINK-04 opens %s', async (target, address) => {
    expect(await open(target)).toBe('opened')
    expect(desk.calls).toEqual([`address ${address}`])
  })

  it.each([
    'javascript:alert(1)', 'data:text/html,<script>', 'vscode://file/x', 'x-apple.systempreferences:com.apple.preference', 'ssh://host', 'smb://host/share', 'afp://host',
    'tel:112', 'facetime:me@example.com', 'itms-services://?action=download', 'terminal://x', 'about:blank', 'blob:https://example.com/x', 'view-source:https://example.com',
    ' https://example.com', 'https://exa\nmple.com', 'java\tscript:alert(1)', 'https://', 'https://[', '/tmp/file', '-a Calculator', '',
    `https://example.com/${'a'.repeat(2048)}`,
  ])('LINK-04 refuses %j', async (target) => {
    expect(await open(target)).toBe('refused')
    expect(desk.calls).toEqual([])
  })

  it('LINK-04 says so when macOS has nobody to open it', async () => {
    desk.isBroken = true
    expect(await open('ftp://example.com')).toBe('refused')
  })
})

describe('files', () => {
  it.each(['notes.txt', 'no extension', 'za żółć #1?.md', 'app.ts', 'picture.png', 'empty.log', 'folder', 'a:12'])('LINK-04 opens %s', async (name) => {
    expect(await open(link(name))).toBe('opened')
    expect(desk.calls).toEqual([`file ${at(name)}`])
  })

  it.each([
    'run.command', 'LOUD.Command', 'set.terminal', 'tool.sh', 'tool.py', 'java.jar', 'disk.dmg', 'install.pkg', 'go.webloc', 'go.fileloc', 'go.inetloc', 'go.url',
    'script.scpt', 'profile.mobileconfig', 'macro.docm', 'old.doc', 'old.xls', 'executable.txt', 'shebang.txt', 'binary.txt', 'alias.txt', 'secret.txt',
    'Some.app', 'Plain', 'thing.workflow', 'v1.2',
  ])('LINK-04 only shows %s in the Finder', async (name) => {
    expect(await open(link(name))).toBe('shown')
    expect(desk.calls).toEqual([`show ${at(name)}`])
  })

  it('LINK-04 decides by what a symbolic link leads to', async () => {
    expect(await open(link('to notes'))).toBe('opened')
    expect(await open(link('innocent.txt'))).toBe('shown')
    expect(await open(link('dangling.txt'))).toBe('refused')
    expect(desk.calls).toEqual([`file ${at('notes.txt')}`, `show ${at('Some.app')}`])
  })

  it('LINK-04 looks past the line and the column that compilers add', async () => {
    expect(await open(`${link('app.ts')}:12`)).toBe('opened')
    expect(await open(`${link('app.ts')}:12:7`)).toBe('opened')
    expect(await open(`${link('app.ts')}#L12`)).toBe('opened')
    expect(await open(`${link('run.command')}:1`)).toBe('shown')
    expect(desk.calls).toEqual([...Array.from({ length: 3 }, () => `file ${at('app.ts')}`), `show ${at('run.command')}`])
  })

  it.each([['', 'opened'], ['localhost', 'opened'], ['mac.local', 'opened'], ['MAC', 'opened'], ['server', 'refused'], ['mac.local.evil.example', 'refused']])(
    'LINK-04 on host "%s": %s',
    async (host, outcome) => {
      expect(await open(link('notes.txt').replace('file://', `file://${host}`))).toBe(outcome)
      expect(desk.calls).toHaveLength(outcome === 'opened' ? 1 : 0)
    },
  )

  it.each(['file:///nowhere/at/all', 'file:///dev/null', 'file:///net/server/share', 'file:///NET/server/share', 'file:///Network/Servers/x', 'file:////server/share', 'file:///tmp/%00', 'file:///tmp%2Fx', 'file:notes.txt'])(
    'LINK-04 refuses %s',
    async (target) => {
      expect(await open(target)).toBe('refused')
      expect(desk.calls).toEqual([])
    },
  )

  it('LINK-04 shows a file that no app would open', async () => {
    desk.isBroken = true
    expect(await open(link('notes.txt'))).toBe('shown')
    expect(desk.calls).toEqual([`file ${at('notes.txt')}`, `show ${at('notes.txt')}`])
  })
})
