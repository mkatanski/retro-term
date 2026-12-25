import { describe, expect, it } from 'vitest'
import { MAX_PROCESSES, parseProcessList } from './process-list'

/** Columns as `ps` prints them: the kernel's name fills 16 bytes, then comes what the program calls itself. */
function line(pid: number, parent: number, cpu: string, kilobytes: number, name: string, title: string): string {
  const bytes = Buffer.from(name, 'utf8').subarray(0, 16).toString('latin1').padEnd(16)
  return `${String(pid).padStart(5)} ${String(parent).padStart(5)} ${cpu.padStart(5)} ${String(kilobytes).padStart(6)} ${bytes} ${Buffer.from(title, 'utf8').toString('latin1')}\n`
}
const parse = (...lines: string[]) => parseProcessList(lines.join(''))
const nameOf = (name: string, title: string): string | undefined => parse(line(7, 1, '0.0', 10, name, title))[0]?.name

describe('parseProcessList', () => {
  it('RADAR-02 reads pid, parent, CPU and memory', () => {
    expect(parse(line(501, 1, '12.5', 2048, 'zsh', '-zsh'), line(1502, 501, '203.0', 16, 'node', 'node'))).toEqual([
      { pid: 501, parent: 1, name: 'zsh', cpu: 12.5, memory: 2_097_152 },
      { pid: 1502, parent: 501, name: 'node', cpu: 203, memory: 16_384 },
    ])
  })

  it('RADAR-02 takes the whole name from the path where the kernel has cut it', () => {
    expect(nameOf('identityservicesd', '/usr/libexec/identityservicesd')).toBe('identityservicesd')
    const helper = 'Google Chrome Helper (Renderer)'
    expect(nameOf(helper, `/Applications/Google Chrome.app/Contents/Helpers/${helper}.app/Contents/MacOS/${helper}`)).toBe(helper)
  })

  it('RADAR-02 reads names with spaces and in any script', () => {
    expect(nameOf('My Tool 2', '/opt/My Tool 2')).toBe('My Tool 2')
    expect(nameOf('żółw', './żółw')).toBe('żółw')
    expect(nameOf('żółw z spacją i ogonkiem', '/opt/żółw z spacją i ogonkiem.app/żółw z spacją i ogonkiem')).toBe('żółw z spacją i ogonkiem')
    // Cut in the middle of the letter ą.
    expect(nameOf('żółw z spacją i ogonkiem', './elsewhere')).toBe('żółw z spacj')
  })

  it('NFR-09 never tells what a program calls itself: that can hold its arguments', () => {
    expect(nameOf('postgres', 'postgres: admin secret 10.0.0.1')).toBe('postgres')
    expect(nameOf('a-very-long-server', 'a-very-long-server: token=abc')).toBe('a-very-long-serv')
    expect(nameOf('a-very-long-server', '/tmp/other --token=abc')).toBe('a-very-long-serv')
    expect(nameOf('a-very-long-server', '/opt/bin/a-very-long-server --token=abc')).toBe('a-very-long-serv')
    expect(nameOf('a-very-long-server', '/opt/bin/a-very-long-server secret 10.0.0.1:80')).toBe('a-very-long-serv')
    expect(nameOf('a-very-long-server', '/opt/bin/a-very-long-server\tsecret')).toBe('a-very-long-serv')
  })

  it('keeps names short and printable', () => {
    expect(nameOf('evil\u001b[31m\u0007x', '-')).toBe('evil[31mx')
    expect(nameOf('n'.repeat(60), `/opt/${'n'.repeat(60)}`)).toBe('n'.repeat(32))
    expect(nameOf('', '')).toBe('?')
  })

  it('skips lines it does not understand', () => {
    expect(parse('\n', 'ps: something went wrong\n', '  12 x 0.0 1 a a\n', line(9, 1, '1,5', 1, 'ok', 'ok'))).toEqual([
      { pid: 9, parent: 1, name: 'ok', cpu: 1.5, memory: 1024 },
    ])
  })

  it('leaves out the ps that made the list', () => {
    expect(parseProcessList(line(7, 1, '0.0', 1, 'ps', '/bin/ps') + line(8, 1, '0.0', 1, 'a', 'a'), 7).map(({ pid }) => pid)).toEqual([8])
  })

  it('RADAR-02 leaves out what has ended, although its parent has not taken notice yet', () => {
    const ended = line(8, 1, '0.0', 0, 'yes', '<defunct>')
    // A name is no proof: whoever still has memory is alive.
    const alive = line(9, 1, '0.0', 16, 'yes', '<defunct>')
    expect(parse(line(7, 1, '0.0', 1, 'a', 'a'), ended, alive).map(({ pid }) => pid)).toEqual([7, 9])
  })

  it('RADAR-02 leaves none out on a busy machine: an echo must not come and go with its rank', () => {
    const many = Array.from({ length: 2000 }, (_, index) => line(1000 + index, 1, '0.0', 100, 'idle', 'idle'))
    expect(parse(...many)).toHaveLength(2000)
  })

  it('RADAR-04 keeps the busiest, then the largest, of too many, in the order of their pids', () => {
    const idle = Array.from({ length: MAX_PROCESSES }, (_, index) => line(1000 + index, 1, '0.0', 100 + index, 'idle', 'idle'))
    const list = parse(...idle, line(9000, 1, '5.0', 1, 'busy', 'busy'), line(9001, 1, '0.0', 9999, 'large', 'large'))
    expect(list).toHaveLength(MAX_PROCESSES)
    expect(list.slice(-2).map(({ name }) => name)).toEqual(['busy', 'large'])
    expect(list[0]?.pid).toBe(1002)
    expect(list.map(({ pid }) => pid)).toEqual(list.map(({ pid }) => pid).sort((a, b) => a - b))
  })
})
