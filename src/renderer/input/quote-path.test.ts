import { describe, expect, it } from 'vitest'
import { quotePath } from './quote-path'

/** What the shells of this machine make of it is in quote-path-shells.test.ts. */
describe('quotePath', () => {
  it.each([
    ['/Users/me/a-b_c.d+1', '/Users/me/a-b_c.d+1'],
    ['/tmp/with blank', "'/tmp/with blank'"],
    ["/tmp/it's", "'/tmp/it'\\''s'"],
    ['/tmp/zażółć', "'/tmp/zażółć'"],
    ['-rf', './-rf'],
  ])('INPUT-12 %j becomes %s', (path, word) => {
    expect(quotePath(path, 'zsh')).toBe(word)
  })

  it.each(['zsh', 'bash-5.2', 'ksh', 'sh', 'dash', 'csh', 'tcsh', 'fish', 'nu', 'pwsh', 'rbash', '', 'constructor', '__proto__'])(
    "INPUT-12 refuses control characters for %j, and never writes $'...'",
    (shell) => {
      for (let code = 0; code < 0xa0; code += 1) {
        const char = String.fromCharCode(code)
        if (/\p{Cc}/u.test(char)) expect(quotePath(`/tmp/a${char}b`, shell)).toBeNull()
      }
      expect(quotePath("/tmp/a'b $c", shell) ?? '').not.toContain("$'")
    },
  )

  it('INPUT-12 a backslash escapes within the quotes of fish', () => {
    expect(quotePath("/tmp/a\\'; id;'", 'fish')).toBe("'/tmp/a\\\\\\'; id;\\''")
    expect(quotePath('/tmp/a \\', 'fish')).toBe("'/tmp/a \\\\'")
  })

  it('INPUT-12 nushell knows escapes in double quotes only', () => {
    expect(quotePath('/tmp/a $b\\c', 'nu')).toBe("'/tmp/a $b\\c'")
    expect(quotePath('/tmp/it\'s "a"\\', 'nu')).toBe('"/tmp/it\'s \\"a\\"\\\\"')
  })

  it.each(['pwsh', 'elvish', 'xonsh', 'rc'])('INPUT-12 refuses what %s would read differently', (shell) => {
    expect(quotePath('/tmp/a $b', shell)).toBe("'/tmp/a $b'")
    expect(quotePath("/tmp/it's", shell)).toBeNull()
    expect(quotePath('/tmp/a b\\', shell)).toBeNull()
  })
})
