import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from './support/fixtures'
import { RED, kitty, plain, quarters, toPng, toRaw } from './support/picture-files'
import { pictures, placesOf, sizeOf } from './support/places'
import { STILL, play } from './support/stage'
import type { Terminal } from './support/terminal'

const FLAT = { ...STILL, phosphor: 'color', effects: 'off' } as const
/** `node scripts/build-native.mjs` makes it, and `pnpm dist` does. */
const HAS_ADDON = existsSync(join(import.meta.dirname, '../out/native/retro-term.node'))

/** Sends each command and writes down what comes back: `name answer`. */
async function answersTo(term: Terminal, commands: Readonly<Record<string, string>>): Promise<Record<string, string>> {
  for (const [name, command] of Object.entries(commands)) await term.writeHome(`ask-${name}`, command)
  await play(term, `for name in ${Object.keys(commands).join(' ')}; do cat ask-$name; IFS= read -rs -d '\\' answer; print -r -- "$name \${(V)answer}" >> answers; done`)
  await term.waitForText('done', 20_000)
  const lines = (await readFile(join(term.dirs.home, 'answers'), 'utf8')).trim().split('\n')
  return Object.fromEntries(lines.map((line) => [line.slice(0, line.indexOf(' ')), line.slice(line.indexOf(' ') + 1)]))
}
const named = (path: string, control: string): string => kitty(Buffer.from(path), control)

test('IMG-11 a picture is read from a file that stays, and from a temporary one that goes', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  const [width, height] = await sizeOf(term, 6, 2)
  const at = (name: string): string => join(term.dirs.home, name)
  for (const name of ['picture.png', 'tty-graphics-protocol-kept.png', 'tty-graphics-protocol-1.png']) await writeFile(at(name), toPng(quarters(width, height)))
  await writeFile(at('tty-graphics-protocol-2'), Buffer.concat([Buffer.alloc(100), toRaw(plain(width, height, RED), 3)]))
  const shape = `f=24,s=${width},v=${height},O=100,S=${width * height * 3}`
  const answers = await answersTo(term, {
    file: named(at('picture.png'), 'a=T,i=1,f=100,t=f,C=1'),
    kept: `\x1b[3;1H${named(at('tty-graphics-protocol-kept.png'), 'a=T,i=2,f=100,t=f,C=1')}`,
    temporary: `\x1b[5;1H${named(at('tty-graphics-protocol-1.png'), 'a=T,i=3,f=100,t=t,C=1')}`,
    raw: `\x1b[9;1H${named(at('tty-graphics-protocol-2'), `a=T,i=4,${shape},t=t,C=1`)}\x1b[13;1H`,
  })
  expect(answers).toEqual({ file: '^[_Gi=1;OK^[', kept: '^[_Gi=2;OK^[', temporary: '^[_Gi=3;OK^[', raw: '^[_Gi=4;OK^[' })
  const size = { cols: 6, rows: 2 }
  await expect.poll(() => placesOf(term)).toEqual([0, 2, 4, 8].map((row) => ({ col: 0, row, ...size })))
  expect(['picture.png', 'tty-graphics-protocol-kept.png', 'tty-graphics-protocol-1.png', 'tty-graphics-protocol-2'].map((name) => existsSync(at(name)))).toEqual([true, true, false, false])
})

test('IMG-11 whatever is wrong with a file, a program gets the same answer, and the text behind it comes', async ({ launch }) => {
  const term = await launch({ settings: FLAT })
  const at = (name: string): string => join(term.dirs.home, name)
  await writeFile(at('notes.txt'), 'Nobody may know that this is here.')
  await mkdir(at('folder.png'))
  execFileSync('mkfifo', [at('pipe.png')])
  const png = 'a=q,i=1,f=100,t=f'
  const answers = await answersTo(term, {
    missing: named(at('nowhere.png'), png),
    text: named(at('notes.txt'), png),
    folder: named(at('folder.png'), png),
    pipe: named(at('pipe.png'), png),
    device: named('/dev/zero', png),
    network: named('/./net/server/picture.png', png),
    back: named(`${term.dirs.home}/../nowhere.png`, png),
    relative: named('notes.txt', png),
    raw: named(at('notes.txt'), 'a=q,i=1,f=24,s=1,v=1,t=f'),
    'raw-missing': named(at('nowhere'), 'a=q,i=1,f=24,s=1,v=1,t=t'),
  })
  expect(Object.keys(answers)).toHaveLength(10)
  expect([...new Set(Object.values(answers))]).toEqual(['^[_Gi=1;EBADF:Failed to read image file^['])
  expect(await readFile(at('notes.txt'), 'utf8')).toContain('Nobody')
})

test('IMG-12 a picture is taken out of shared memory, once', async ({ launch }) => {
  test.skip(!HAS_ADDON, 'Built without the addon')
  const term = await launch({ settings: FLAT })
  const [width, height] = await sizeOf(term, 6, 2)
  const share = join(term.dirs.home, 'share')
  execFileSync('clang', [join(import.meta.dirname, '../native/testing/share.c'), '-o', share])
  const name = (what: string): string => `/icat-${process.pid}-${what}`
  execFileSync(share, [name('png')], { input: toPng(quarters(width, height)) })
  execFileSync(share, [name('raw')], { input: toRaw(plain(width, height, RED), 3) })
  const raw = `f=24,s=${width},v=${height},t=s,C=1`
  const answers = await answersTo(term, {
    png: named(name('png'), 'a=T,i=1,f=100,t=s,C=1'),
    raw: `\x1b[3;1H${named(name('raw'), `a=T,i=2,${raw}`)}`,
    'png-again': named(name('png'), 'a=T,i=3,f=100,t=s,C=1'),
    'raw-again': `${named(name('raw'), `a=T,i=4,${raw}`)}\x1b[13;1H`,
  })
  const gone = (id: number): string => `^[_Gi=${id};EBADF:Failed to read image file^[`
  expect(answers).toEqual({ png: '^[_Gi=1;OK^[', raw: '^[_Gi=2;OK^[', 'png-again': gone(3), 'raw-again': gone(4) })
  await expect.poll(() => placesOf(term)).toEqual([0, 2].map((row) => ({ col: 0, row, cols: 6, rows: 2 })))
})

test('IMG-11 IMG-12 programs that ask learn which ways there are to send a picture', async ({ launch }) => {
  for (const pictureFiles of [true, false]) {
    const term = await launch({ settings: { ...FLAT, pictureFiles } })
    const path = join(term.dirs.home, 'tty-graphics-protocol.png')
    const file = toPng(quarters(40, 40))
    await writeFile(path, file)
    const answers = await answersTo(term, Object.fromEntries((['d', 'f', 't', 's'] as const).map((medium) =>
      [medium, medium === 'd' ? kitty(file, 'a=q,i=5,f=100') : named(path, `a=${medium === 's' ? 'T' : 'q'},i=5,f=100,t=${medium}`)])))
    const [yes, no, missing] = ['^[_Gi=5;OK^[', '^[_Gi=5;EINVAL:unsupported medium^[', '^[_Gi=5;EBADF:Failed to read image file^[']
    // The path of a file is no name of shared memory.
    expect(answers).toEqual({ d: yes, f: pictureFiles ? yes : no, t: pictureFiles ? yes : no, s: pictureFiles && HAS_ADDON ? missing : no })
    expect(await pictures(term)).toBe(0)
    if (!pictureFiles) expect(await readFile(path)).toEqual(file)
  }
})
