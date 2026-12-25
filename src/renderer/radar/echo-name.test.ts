import { describe, expect, it } from 'vitest'
import { echoName } from './echo-name'

describe('RADAR-02 names on the scope', () => {
  it.each([
    ['node', 'node'],
    ['kernel_task', 'kernel_task'],
    ['zażółć', 'zażółć'],
    ['com.apple.WebKit.WebContent', 'WebContent'],
    ['com.docker.backend', 'backend'],
    ['python3.12', 'python3.12'],
    ['.hidden', '.hidden'],
    ['Google Chrome Helper (Renderer)', 'Google Chrome…'],
    ['Electron Helper (GPU)', 'Electron…'],
    ['averyveryverylongprocessname', 'averyveryvery…'],
    ['com.apple.averyveryverylongservicename', 'averyveryvery…'],
    ['a b c d e f g h i j k', 'a b c d e f g…'],
    ['mdworker_shared', 'mdworker_shar…'],
    ['exactly14chars', 'exactly14chars'],
  ])('%j is shown as %j', (name, shown) => {
    expect(echoName(name, 14)).toBe(shown)
  })

  it('never ends in a separator before the ellipsis', () => {
    expect(echoName('Activity Monitor Helper', 10)).toBe('Activity…')
    expect(echoName('some-dashed-program-name', 12)).toBe('some-dashed…')
  })

  it('shows nothing a program could use to disturb the screen (NFR-09)', () => {
    expect(echoName('ev\u001b[31mil\u0007\n\tname', 20)).toBe('ev?[31mil? name')
    expect(echoName('漢字 emoji 🚀', 14)).toBe('?? emoji ?')
    expect(echoName('a\u0301\u200f\u202eb', 14)).toBe('a???b')
    expect(echoName('   ', 14)).toBe('?')
    expect(echoName('', 14)).toBe('?')
    expect(echoName('x'.repeat(100_000), 14)).toHaveLength(14)
  })

  it('fits any width', () => {
    for (let max = 1; max < 20; max += 1) {
      expect([...echoName('com.example.Some Very Long Name.app', max)].length).toBeLessThanOrEqual(max)
      expect(echoName('com.example.Some Very Long Name.app', max)).not.toBe('')
    }
  })
})
