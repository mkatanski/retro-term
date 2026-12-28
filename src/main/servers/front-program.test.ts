import { describe, expect, it } from 'vitest'
import { isSameProgram, programOnTerminal } from './front-program'

const SHELL = 100
const START = 'Sun Dec 27 21:24:31 2026'

interface Fake { readonly pid: number; readonly parent?: number; readonly group?: number; readonly stat?: string; readonly name: string; readonly args?: string; readonly start?: string }
/** As `ps` prints them, with the group `front` in the foreground. */
const ps = (front: number, ...processes: readonly Fake[]): string => processes.map(({ pid, parent = SHELL, group = front, stat = 'S+', name, args = name, start = START }) =>
  `${String(pid).padStart(5)} ${String(parent).padStart(5)} ${String(group).padStart(5)} ${String(front).padStart(5)} ${stat.padEnd(4)} ${start.padEnd(28)} ${name.padEnd(16)} ${args}\n`).join('')
const shell: Fake = { pid: SHELL, parent: 99, group: SHELL, stat: 'Ss', name: 'zsh', args: '-zsh' }

describe('REMOTE-20 the program in front of a channel', () => {
  it('is the one that the shell has started, by its number and its start', () => {
    expect(programOnTerminal(ps(200, shell, { pid: 200, name: 'python3', args: 'python3 game.py' }), SHELL)).toEqual({ pid: 200, startedAt: START, ssh: null })
    expect(programOnTerminal(ps(200, shell, { pid: 200, name: 'ssh', args: 'ssh ada@harbour.example' }), SHELL)).toEqual({ pid: 200, startedAt: START, ssh: 'ssh ada@harbour.example' })
  })

  it('is nobody while a shell waits at its prompt', () => {
    expect(programOnTerminal(ps(SHELL, shell), SHELL)).toBeNull()
    expect(programOnTerminal(ps(200, shell, { pid: 200, name: 'bash', args: 'bash' }), SHELL)).toBeNull()
    expect(programOnTerminal(ps(200, shell, { pid: 200, name: 'sudo', args: 'sudo -s' }, { pid: 201, parent: 200, name: 'zsh', args: '/bin/zsh' }), SHELL)).toBeNull()
    expect(programOnTerminal('', SHELL)).toBeNull()
  })

  it('is nobody in tmux, where nobody can say which part of the window it is', () => {
    expect(programOnTerminal(ps(200, shell, { pid: 200, name: 'tmux', args: 'tmux attach' }), SHELL)).toBeNull()
  })

  it('is a script as a whole, and not each of its steps', () => {
    const script: Fake = { pid: 200, name: 'bash', args: '/bin/bash ./game.sh' }
    for (const step of [201, 202]) expect(programOnTerminal(ps(200, shell, script, { pid: step, parent: 200, name: 'sleep', args: 'sleep 1' }), SHELL)?.pid).toBe(200)
  })

  it('is the ssh in a script, so that a yes for one server is none for the next', () => {
    const script: Fake = { pid: 200, name: 'sh', args: 'sh both.sh' }
    const first = programOnTerminal(ps(200, shell, script, { pid: 201, parent: 200, name: 'ssh', args: 'ssh one' }), SHELL)
    const next = programOnTerminal(ps(200, shell, script, { pid: 202, parent: 200, name: 'ssh', args: 'ssh two' }), SHELL)
    expect([first?.ssh, next?.ssh]).toEqual(['ssh one', 'ssh two'])
    expect(isSameProgram(first, next)).toBe(false)
  })

  it('is the ssh of the user and not the one that this has started for a jump', () => {
    const jump = ps(200, shell, { pid: 201, parent: 200, name: 'ssh', args: 'ssh -W [harbour.example]:22 gate' }, { pid: 200, name: 'ssh', args: 'ssh -J gate harbour.example' })
    expect(programOnTerminal(jump, SHELL)?.ssh).toBe('ssh -J gate harbour.example')
  })

  it('is nobody when two of them stand side by side, for nobody can say which of them is asking', () => {
    const both = ps(200, shell, { pid: 200, name: 'sh', args: 'sh play.sh' }, { pid: 201, parent: 200, name: 'ssh', args: 'ssh -N -L 8080:web:80 ops@bastion' }, { pid: 202, parent: 200, name: 'ssh', args: 'ssh game@far' })
    expect(programOnTerminal(both, SHELL)).toBeNull()
  })

  it('has no server when another program has started the ssh: either of them may be asking', () => {
    const both = ps(200, shell, { pid: 200, name: 'node', args: 'node deploy.js' }, { pid: 201, parent: 200, name: 'ssh', args: 'ssh harbour.example' })
    expect(programOnTerminal(both, SHELL)).toEqual({ pid: 201, startedAt: START, ssh: null })
  })

  it('does not count one that has ended, nor one in the background', () => {
    const background: Fake = { pid: 150, group: 150, stat: 'S', name: 'ssh', args: 'ssh elsewhere' }
    expect(programOnTerminal(ps(200, shell, background, { pid: 200, stat: 'Z+', name: 'ssh' }, { pid: 201, name: 'vim' }), SHELL)?.pid).toBe(201)
  })

  it('is another one when the number was given out again', () => {
    const one = programOnTerminal(ps(200, shell, { pid: 200, name: 'ssh', args: 'ssh a' }), SHELL)
    const later = programOnTerminal(ps(200, shell, { pid: 200, name: 'ssh', args: 'ssh a', start: 'Sun Dec 27 21:24:32 2026' }), SHELL)
    expect([isSameProgram(one, one), isSameProgram(one, later), isSameProgram(null, one)]).toEqual([true, false, false])
  })
})
