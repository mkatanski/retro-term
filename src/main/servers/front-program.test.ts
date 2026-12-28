import { describe, expect, it } from 'vitest'
import { isSameProgram, programOnTerminal } from './front-program'

const USER = 501

const SHELL = 100
const START = 'Sun Dec 27 21:24:31 2026'

interface Fake { readonly pid: number; readonly user?: number; readonly parent?: number; readonly group?: number; readonly stat?: string; readonly name: string; readonly args?: string; readonly start?: string }
/** As `ps` prints them, with the group `front` in the foreground. */
const ps = (front: number, ...processes: readonly Fake[]): string => processes.map(({ pid, user = USER, parent = SHELL, group = front, stat = 'S+', name, args = name, start = START }) =>
  `${String(pid).padStart(5)} ${String(user).padStart(5)} ${String(parent).padStart(5)} ${String(group).padStart(5)} ${String(front).padStart(5)} ${stat.padEnd(4)} ${start.padEnd(28)} ${name.padEnd(16)} ${args}\n`).join('')
const shell: Fake = { pid: SHELL, parent: 99, group: SHELL, stat: 'Ss', name: 'zsh', args: '-zsh' }

describe('REMOTE-20 the program in front of a channel', () => {
  it('is the one that the shell has started, by its number and its start', () => {
    expect(programOnTerminal(ps(200, shell, { pid: 200, name: 'python3', args: 'python3 game.py' }), SHELL, USER)).toEqual({ pid: 200, startedAt: START, ssh: null })
    expect(programOnTerminal(ps(200, shell, { pid: 200, name: 'ssh', args: 'ssh ada@harbour.example' }), SHELL, USER)).toEqual({ pid: 200, startedAt: START, ssh: 'ssh ada@harbour.example' })
  })

  it('is nobody while a shell waits at its prompt', () => {
    expect(programOnTerminal(ps(SHELL, shell), SHELL, USER)).toBeNull()
    expect(programOnTerminal(ps(200, shell, { pid: 200, name: 'bash', args: 'bash' }), SHELL, USER)).toBeNull()
    expect(programOnTerminal(ps(200, shell, { pid: 200, name: 'sudo', args: 'sudo -s' }, { pid: 201, parent: 200, name: 'zsh', args: '/bin/zsh' }), SHELL, USER)).toBeNull()
    expect(programOnTerminal('', SHELL, USER)).toBeNull()
  })

  it('REMOTE-41 is the tmux itself, without a server, for nobody can say which part of the window is asking', () => {
    const tmux: Fake = { pid: 200, name: 'tmux', args: 'tmux attach' }
    expect(programOnTerminal(ps(200, shell, tmux), SHELL, USER)).toEqual({ pid: 200, startedAt: START, ssh: null, isTmux: true })
    expect(programOnTerminal(ps(200, shell, { pid: 200, name: 'sh', args: 'sh work.sh' }, { ...tmux, pid: 201, parent: 200 }), SHELL, USER)?.pid).toBe(201)
    // Beside another one that talks through the same terminal, either of them may be asking.
    for (const other of [{ ...tmux, pid: 202 }, { pid: 202, name: 'ssh', args: 'ssh harbour' }]) expect(programOnTerminal(ps(200, shell, tmux, other), SHELL, USER)).toBeNull()
    expect(programOnTerminal(ps(200, shell, { pid: 199, group: 200, name: 'ssh', args: 'ssh harbour' }, tmux), SHELL, USER)).toBeNull()
  })

  it('is nobody in screen and zellij', () => {
    for (const name of ['screen', 'zellij']) expect(programOnTerminal(ps(200, shell, { pid: 200, name }), SHELL, USER)).toBeNull()
  })

  it('is a script as a whole, and not each of its steps', () => {
    const script: Fake = { pid: 200, name: 'bash', args: '/bin/bash ./game.sh' }
    for (const step of [201, 202]) expect(programOnTerminal(ps(200, shell, script, { pid: step, parent: 200, name: 'sleep', args: 'sleep 1' }), SHELL, USER)?.pid).toBe(200)
  })

  it('is the ssh in a script, so that a yes for one server is none for the next', () => {
    const script: Fake = { pid: 200, name: 'sh', args: 'sh both.sh' }
    const first = programOnTerminal(ps(200, shell, script, { pid: 201, parent: 200, name: 'ssh', args: 'ssh one' }), SHELL, USER)
    const next = programOnTerminal(ps(200, shell, script, { pid: 202, parent: 200, name: 'ssh', args: 'ssh two' }), SHELL, USER)
    expect([first?.ssh, next?.ssh]).toEqual(['ssh one', 'ssh two'])
    expect(isSameProgram(first, next)).toBe(false)
  })

  it('is the ssh of the user and not the one that this has started for a jump', () => {
    const jump = ps(200, shell, { pid: 201, parent: 200, name: 'ssh', args: 'ssh -W [harbour.example]:22 gate' }, { pid: 200, name: 'ssh', args: 'ssh -J gate harbour.example' })
    expect(programOnTerminal(jump, SHELL, USER)?.ssh).toBe('ssh -J gate harbour.example')
  })

  it('is nobody when two of them stand side by side, for nobody can say which of them is asking', () => {
    const both = ps(200, shell, { pid: 200, name: 'sh', args: 'sh play.sh' }, { pid: 201, parent: 200, name: 'ssh', args: 'ssh -N -L 8080:web:80 ops@bastion' }, { pid: 202, parent: 200, name: 'ssh', args: 'ssh game@far' })
    expect(programOnTerminal(both, SHELL, USER)).toBeNull()
  })

  it('has no server when another program has started the ssh: either of them may be asking', () => {
    const both = ps(200, shell, { pid: 200, name: 'node', args: 'node deploy.js' }, { pid: 201, parent: 200, name: 'ssh', args: 'ssh harbour.example' })
    expect(programOnTerminal(both, SHELL, USER)).toEqual({ pid: 201, startedAt: START, ssh: null })
  })

  it('REMOTE-21 has no server when another program shares the terminal with the ssh: a tunnel stands in for nobody', () => {
    const [script, tunnel]: readonly Fake[] = [{ pid: 200, name: 'sh', args: 'sh play.sh' }, { pid: 201, parent: 200, name: 'ssh', args: 'ssh -N -L 2323:game:23 ada@harbour.example' }]
    if (script === undefined || tunnel === undefined) throw new Error('Nothing')
    for (const other of ['telnet', 'tee', 'zsh']) {
      const both = ps(200, shell, script, tunnel, { pid: 202, parent: 200, name: other, args: `${other} localhost 2323` })
      expect(programOnTerminal(both, SHELL, USER), other).toEqual({ pid: 201, startedAt: START, ssh: null })
    }
    // What ssh itself has started is no other program.
    const proxy = ps(200, shell, script, tunnel, { pid: 203, parent: 201, name: 'sh', args: 'sh -c nc gate 22' }, { pid: 204, parent: 203, name: 'nc', args: 'nc gate 22' })
    expect(programOnTerminal(proxy, SHELL, USER)?.ssh).toBe(tunnel.args)
  })

  it('REMOTE-21 has no server when the ssh runs as somebody else, whose configuration and known hosts are others', () => {
    const root: Fake = { pid: 200, user: 0, name: 'ssh', args: 'ssh harbour.example' }
    // From a root shell nothing of sudo is in the foreground any more.
    expect(programOnTerminal(ps(200, shell, root), SHELL, USER)).toEqual({ pid: 200, startedAt: START, ssh: null })
    const sudo: Fake = { pid: 199, user: 0, group: 200, name: 'sudo', args: 'sudo ssh harbour.example' }
    expect(programOnTerminal(ps(200, shell, sudo, { ...root, parent: 199 }), SHELL, USER)?.ssh).toBeNull()
    expect(programOnTerminal(ps(200, shell, { ...root, user: USER }), SHELL, USER)?.ssh).toBe('ssh harbour.example')
  })

  it('does not count one that has ended, nor one in the background', () => {
    const background: Fake = { pid: 150, group: 150, stat: 'S', name: 'ssh', args: 'ssh elsewhere' }
    expect(programOnTerminal(ps(200, shell, background, { pid: 200, stat: 'Z+', name: 'ssh' }, { pid: 201, name: 'vim' }), SHELL, USER)?.pid).toBe(201)
  })

  it('is another one when the number was given out again', () => {
    const one = programOnTerminal(ps(200, shell, { pid: 200, name: 'ssh', args: 'ssh a' }), SHELL, USER)
    const later = programOnTerminal(ps(200, shell, { pid: 200, name: 'ssh', args: 'ssh a', start: 'Sun Dec 27 21:24:32 2026' }), SHELL, USER)
    expect([isSameProgram(one, one), isSameProgram(one, later), isSameProgram(null, one)]).toEqual([true, false, false])
  })
})
