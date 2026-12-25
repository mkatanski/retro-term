import { describe, expect, it } from 'vitest'
import { jobOnTerminal } from './find-job-rules'

/** The shell of the channel: 100, its own group, and its arguments. */
const SHELL = '/bin/zsh -l'

interface Process {
  readonly pid: number
  readonly parent?: number
  readonly group?: number
  readonly name: string
  readonly args?: string
  readonly state?: string
}

/** What `ps` prints for the terminal while `foreground` is the group in front. */
function terminal(foreground: number, ...processes: readonly Process[]): string {
  return [{ pid: 100, name: 'zsh', args: SHELL }, ...processes]
    .map(({ pid, parent = 100, group = pid, name, args = name, state = 'S+' }) => {
      const bytes = Buffer.from(name).subarray(0, 16).toString('latin1').padEnd(16)
      return `${String(pid).padStart(5)} ${String(parent).padStart(5)} ${String(group).padStart(5)} ${String(foreground).padStart(5)} ${state.padEnd(4)} ${bytes} ${Buffer.from(args).toString('latin1')}\n`
    })
    .join('')
}
const jobOf = (...processes: readonly [Process, ...Process[]]): string | null =>
  jobOnTerminal(terminal(processes[0].group ?? processes[0].pid, ...processes), 100)

describe('APP-11 jobOnTerminal', () => {
  it('is the program in the foreground', () => {
    expect(jobOf({ pid: 200, name: 'sleep', args: 'sleep 100' })).toBe('sleep')
  })

  it('is nothing at the prompt, whatever runs or waits in the background', () => {
    expect(jobOnTerminal(terminal(100), 100)).toBeNull()
    expect(jobOnTerminal(terminal(100, { pid: 200, name: 'sleep', state: 'S' }, { pid: 300, name: 'vim', state: 'T' }), 100)).toBeNull()
  })

  it('is nothing while the shell itself runs something in its own group, as for $(...)', () => {
    expect(jobOnTerminal(terminal(100, { pid: 200, group: 100, name: 'sleep' }), 100)).toBeNull()
  })

  it('of a pipeline is the first part that still runs', () => {
    expect(jobOf({ pid: 200, name: 'yes' }, { pid: 201, group: 200, name: 'less' })).toBe('yes')
    expect(jobOf({ pid: 201, group: 200, name: 'less' })).toBe('less')
    expect(jobOf({ pid: 200, name: 'git', args: '<defunct>', state: 'Z+' }, { pid: 201, group: 200, name: 'less' })).toBe('less')
  })

  it('of a script or a subshell is what it runs just now, else the shell that reads it', () => {
    const script = { pid: 200, name: 'bash', args: '/bin/bash ./build.sh' }
    expect(jobOf(script, { pid: 201, group: 200, name: 'make' })).toBe('make')
    expect(jobOf(script)).toBe('bash')
    expect(jobOf({ pid: 200, name: 'zsh', args: SHELL }, { pid: 201, group: 200, name: 'sleep' })).toBe('sleep')
    expect(jobOf({ pid: 200, name: 'zsh', args: SHELL })).toBe('zsh')
  })

  it.each([
    ['zsh', 'zsh build.zsh'], ['zsh', '/bin/zsh -c make all'], ['zsh', 'zsh -lc make'], ['zsh', 'zsh -x ./a b'], ['zsh', 'zsh -- a'],
    ['zsh', 'zsh -o errexit a'], ['fish', 'fish --command make'], ['nu', 'nu --commands=ls'],
  ])('knows a script by its arguments, although the shell of the channel runs it: %s, %s', (name, args) => {
    expect(jobOf({ pid: 200, name, args })).toBe(name)
  })

  it.each([
    ['bash', 'bash'], ['bash', '-bash'], ['bash', '/opt/homebrew/bin/bash --norc'], ['bash', 'bash -l'], ['bash', 'bash --rcfile /tmp/rc'],
    ['bash', 'bash -o vi'], ['zsh', 'zsh -f'], ['nu', 'nu --login'], ['fish', 'fish'],
  ])('is no job worth asking for when another shell is at its prompt: %s, %s', (name, args) => {
    expect(jobOf({ pid: 200, name, args })).toBeNull()
  })

  it('is the program that waits behind such a shell, for that would be lost', () => {
    const vim = { pid: 200, name: 'vim', args: 'vim notes' }
    const inVim = { pid: 201, parent: 200, name: 'zsh', args: 'zsh' }
    expect(jobOnTerminal(terminal(201, vim, inVim), 100)).toBe('vim')
    // However deep.
    expect(jobOnTerminal(terminal(202, vim, inVim, { pid: 202, parent: 201, name: 'bash' }), 100)).toBe('vim')
    // What it runs just now is still the better name.
    expect(jobOnTerminal(terminal(202, vim, inVim, { pid: 202, parent: 201, name: 'make' }), 100)).toBe('make')
    // Stopped and waiting beside it, as at any prompt.
    expect(jobOnTerminal(terminal(201, { ...vim, state: 'T' }, { ...inVim, parent: 100 }), 100)).toBeNull()
  })

  it('is not what has only opened the shell for somebody else', () => {
    for (const name of ['sudo', 'su', 'doas', 'login']) {
      expect(jobOnTerminal(terminal(201, { pid: 200, name, args: `${name} -s` }, { pid: 201, parent: 200, name: 'zsh', args: 'zsh' }), 100), name).toBeNull()
    }
  })

  it('is nothing when the parents of a shell lead nowhere, or in a circle', () => {
    expect(jobOnTerminal(terminal(200, { pid: 200, parent: 1, name: 'zsh', args: 'zsh' }), 100)).toBeNull()
    expect(jobOnTerminal(terminal(200, { pid: 200, parent: 201, name: 'zsh', args: 'zsh' }, { pid: 201, parent: 200, name: 'zsh', args: 'zsh' }), 100)).toBeNull()
  })

  it('is a shell that reads its commands from a pipe', () => {
    expect(jobOf({ pid: 201, group: 200, name: 'bash' })).toBe('bash')
  })

  it('is sudo or ssh, whatever they have started: nobody can look behind them', () => {
    expect(jobOf({ pid: 200, name: 'sudo', args: 'sudo -s' })).toBe('sudo')
    expect(jobOf({ pid: 200, name: 'ssh', args: 'ssh host' })).toBe('ssh')
  })

  it('is not a terminal multiplexer, which goes on without its terminal', () => {
    for (const name of ['tmux', 'screen', 'zellij']) expect(jobOf({ pid: 200, name })).toBeNull()
  })

  it('NFR-09 has a short, printable name and never the arguments', () => {
    expect(jobOf({ pid: 200, name: 'evil\u001b]0;x\u0007', args: 'mysql --password=secret' })).toBe('evil]0;x')
    expect(jobOf({ pid: 200, name: 'a-very-long-program-name', args: '/opt/bin/a-very-long-program-name --token=secret/x' })).toBe('a-very-long-program-name')
    expect(jobOf({ pid: 200, name: 'a-very-long-program-name', args: 'token secret' })).toBe('a-very-long-prog')
  })

  it('has the name a program was started by when its file is named after its version', () => {
    expect(jobOf({ pid: 200, name: '2.1.334', args: 'claude --resume secret' })).toBe('claude')
    expect(jobOf({ pid: 200, name: '2.1.334', args: '/Users/me/.local/bin/claude' })).toBe('claude')
    expect(jobOf({ pid: 200, name: '2.1.334', args: '/Users/me/versions/2.1.334 --x' })).toBe('2.1.334')
    expect(jobOf({ pid: 200, name: '2.1.334', args: '\u001b[31m x' })).toBe('2.1.334')
  })

  it('is nothing when ps says nothing that can be understood', () => {
    expect(jobOnTerminal('', 100)).toBeNull()
    expect(jobOnTerminal('ps: something\nelse\n', 100)).toBeNull()
  })
})
