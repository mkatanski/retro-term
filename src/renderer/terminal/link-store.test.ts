import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { LinkStore, MAX_LINKS } from './link-store'

const uri = (index: number): string => `https://example.com/${index}`

describe('LinkStore', () => {
  it('LINK-01 gives a target a number and finds it again', () => {
    const links = new LinkStore()
    const number = links.add({ uri: uri(1) })
    expect(number).toBeGreaterThan(0)
    expect(links.get(number)).toEqual({ target: uri(1), isNamed: false })
    expect(links.get(0)).toBeNull()
    expect(links.get(number + 1)).toBeNull()
  })

  it('LINK-01 keeps links with a name apart from others to the same target', () => {
    const links = new LinkStore()
    const plain = links.add({ uri: uri(1) })
    const named = links.add({ id: 'a', uri: uri(1) })
    expect(links.add({ uri: uri(1) })).toBe(plain)
    expect(links.add({ id: 'a', uri: uri(1) })).toBe(named)
    expect(links.add({ id: 'b', uri: uri(1) })).not.toBe(named)
    expect(named).not.toBe(plain)
    expect(links.get(named)?.isNamed).toBe(true)
  })

  it('LINK-05 keeps 4,096 targets: the one not heard of for the longest time goes first, and its number is never used again', () => {
    const links = new LinkStore()
    const numbers = Array.from({ length: MAX_LINKS }, (_, index) => links.add({ uri: uri(index) }))
    expect(links.size).toBe(4096)
    expect(links.add({ uri: uri(0) })).toBe(numbers[0])
    const next = links.add({ uri: uri(MAX_LINKS) })
    expect(links.size).toBe(4096)
    expect(links.get(numbers[0] ?? 0)?.target).toBe(uri(0))
    expect(links.get(numbers[1] ?? 0)).toBeNull()
    expect(numbers).not.toContain(next)
    expect(links.add({ uri: uri(1) })).toBeGreaterThan(next)
  })

  it('LINK-04, LINK-05 takes only what may ever be opened', () => {
    const links = new LinkStore()
    for (const target of ['javascript:alert(1)', 'data:text/html,x', 'vscode://file/x', `https://example.com/${'a'.repeat(2048)}`, 'https://e.com/\x9b1m', '']) {
      expect(links.add({ uri: target })).toBe(0)
    }
    expect(links.size).toBe(0)
  })

  it('LINK-05 a name of any length costs no more than a short one', () => {
    const links = new LinkStore()
    const number = links.add({ id: 'x'.repeat(100_000), uri: uri(1) })
    expect(links.get(number)).toEqual({ target: uri(1), isNamed: false })
  })

  it('NFR-09 LINK-05 keeps the target, but not the megabytes it was cut from', () => {
    setFlagsFromString('--expose-gc')
    const collect = runInNewContext('gc') as () => void
    const used = (): number => {
      collect()
      return process.memoryUsage().heapUsed / 1024 / 1024
    }
    const before = used()
    const links = new LinkStore()
    for (let index = 0; index < 50; index += 1) {
      const sequence = `junk=${String(index).repeat(4 * 1024 * 1024).slice(0, 4 * 1024 * 1024)};${uri(index)}/and/some/more`
      const cut = sequence.lastIndexOf(';')
      links.add({ id: sequence.slice(cut - 20, cut), uri: sequence.slice(cut + 1) })
    }
    expect(links.size).toBe(50)
    expect(used() - before).toBeLessThan(20)
  })

  it('forgets everything on a full reset', () => {
    const links = new LinkStore()
    const number = links.add({ uri: uri(1) })
    links.clear()
    expect(links.get(number)).toBeNull()
    expect(links.add({ uri: uri(1) })).toBeGreaterThan(number)
  })
})
