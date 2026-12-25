import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename } from 'node:path'
import { describe, expect, it } from 'vitest'
import { quotePath } from './quote-path'

/** Reading its commands from stdin is as close to typing as a shell gets without a terminal. */
interface Shell {
  readonly file: string
  readonly args: readonly string[]
  /** Turns on what only an interactive shell has. */
  readonly setup?: string
}
const SHELLS: readonly Shell[] = [
  { file: '/bin/zsh', args: ['-f'] },
  { file: '/bin/bash', args: ['--norc', '--noprofile'], setup: 'set -o history; set -o histexpand' },
  { file: '/bin/ksh', args: [] },
  { file: '/bin/dash', args: [] },
  { file: '/bin/sh', args: [] },
  { file: '/bin/csh', args: ['-f'] },
  { file: '/bin/tcsh', args: ['-f'] },
]

const PRINTABLE = [
  "/tmp/it's", '/tmp/a!b !! !e !$', '/tmp/$(echo ran)', '/tmp/`echo ran`', '/tmp/a;echo ran', "/tmp/'; echo ran; '", "/tmp/a\\'; echo ran;'", '/tmp/a\\',
  '/tmp/a\\!b\\\\!c', "/tmp/!'!\\'!", '/tmp/ blank  s ', '/tmp/"$HOME"', '/tmp/a&b|c>d<e(f){g,h}[i]*?~#%=^', '/tmp/zażółć 日本 🎉', '-rf',
  "/tmp/all of it's $(echo ran) `echo ran` !echo;echo ran;' \\'; echo ran",
]

/** What the shell hands to a program for this word, or for whatever else it takes it for. */
function read({ file, args, setup = '' }: Shell, word: string): string[] {
  const { stdout } = spawnSync(file, args, {
    input: `${setup}\necho before\nprintf '%s\\0' ${word} \n`,
    encoding: 'utf8',
    env: { LANG: 'en_US.UTF-8', HOME: '/nonexistent', PATH: '/bin:/usr/bin' },
  })
  return stdout.replace(/^before\n/, '').split('\0').slice(0, -1)
}
const asFile = (path: string): string => (path.startsWith('-') ? `./${path}` : path)

for (const shell of SHELLS) {
  const name = basename(shell.file)
  describe.runIf(existsSync(shell.file))(`INPUT-12 a dropped path in ${name}`, () => {
    it.each(PRINTABLE)('is one word, and nothing runs: %j', (path) => {
      const word = quotePath(path, name)
      expect(word).not.toBeNull()
      expect(read(shell, word ?? '')).toEqual([asFile(path)])
    })
  })
}
