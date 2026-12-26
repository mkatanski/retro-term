import { MAX_NAMES } from '@shared/look-up'
import { describe, expect, it } from 'vitest'
import { findNames } from './find-names'

const at = (text: string, part: string): readonly string[] => findNames(text, text.indexOf(part))

describe('findNames', () => {
  it('APP-16 takes the word between blanks, and the ones around it for a name with blanks, the longest first', () => {
    expect(at('see my file.txt', 'file')).toEqual(['see my file.txt', 'my file.txt', 'file.txt'])
    expect(at('see my file.txt', 'my')).toEqual(['see my file.txt', 'my file.txt', 'see my', 'my'])
  })

  it('APP-16 two blanks end a name, as in the columns of ls', () => {
    expect(at('one.txt   two.txt     three.txt', 'two')).toEqual(['two.txt'])
  })

  it.each([
    ['(src/app.ts)', 'src', 'src/app.ts'],
    ['"src/app.ts",', 'app', 'src/app.ts'],
    ['src/app.ts.', 'src', 'src/app.ts'],
    ['src/app.ts:12:7', 'src', 'src/app.ts:12:7'],
    ['src/app.ts:12:7:', 'src', 'src/app.ts:12:7'],
    ['src/app.ts:12:const', 'src', 'src/app.ts'],
    ['src/app.ts:12:const', '12', 'src/app.ts:12'],
    ['src/app.ts:const', 'app', 'src/app.ts'],
    ['tool*', 'tool', 'tool'],
    ['~/notes.txt', 'notes', '~/notes.txt'],
    ['/etc/hosts', 'hosts', '/etc/hosts'],
    ['my\\ file.txt', 'file', 'my file.txt'],
    ['cat my\\ file.txt', 'my', 'my file.txt'],
    ["see 'a  b.txt' there", 'b.txt', 'a  b.txt'],
    ['see “a b.txt” there', 'a b', 'a b.txt'],
  ])('APP-16 in %j at %j is %j', (text, part, name) => {
    expect(at(text, part)).toContain(name)
  })

  it('APP-16 knows the name of a picture of the screen', () => {
    expect(at('-rw-r--r--  1 me  staff  12 26 Dec 02:07 Screenshot 2026-12-26 at 02.07.33.png', '2026')).toContain('Screenshot 2026-12-26 at 02.07.33.png')
  })

  it('APP-16 a frame that a program draws ends a name', () => {
    expect(at('│one.txt│two.txt│', 'two')).toEqual(['two.txt'])
  })

  it('APP-16 there is none at a blank, behind the text and where only a folder is named', () => {
    expect(findNames('a b', 1)).toEqual([])
    expect(findNames('a', 5)).toEqual([])
    expect(at('..', '.')).toEqual([])
    expect(at('/', '/')).toEqual([])
  })

  it('NFR-09 however much text there is, there are few names, none too long, and all at once', () => {
    const started = performance.now()
    for (const text of ['a '.repeat(50_000), 'a'.repeat(100_000), ')'.repeat(100_000), "'".repeat(100_000), 'a\\ '.repeat(30_000), 'a:'.repeat(50_000)]) {
      const names = findNames(text, 30_000)
      expect(names.length).toBeLessThanOrEqual(MAX_NAMES)
      expect(names.every((name) => name.length <= 1024)).toBe(true)
    }
    expect(performance.now() - started).toBeLessThan(500)
  })
})
