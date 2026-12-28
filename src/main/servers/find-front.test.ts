import { spawn } from 'node-pty'
import { describe, expect, it, onTestFinished } from 'vitest'
import { createFrontFinder } from './find-front'

/** A shell that starts nothing of the user's. */
function shell() {
  const pty = spawn('/bin/zsh', ['-f'], { cols: 80, rows: 24, env: { PATH: '/usr/bin:/bin', TERM: 'xterm-256color', PS1: 'ready> ' } })
  onTestFinished(() => { pty.kill('SIGKILL') })
  let text = ''
  pty.onData((data) => { text += data })
  const { ptsName: terminal } = pty as typeof pty & { readonly ptsName: string }
  const until = async (is: () => boolean | Promise<boolean>): Promise<void> => {
    await expect.poll(is, { timeout: 5_000 }).toBe(true)
  }
  return { pty, terminal, until, sees: (words: string) => until(() => text.includes(words)) }
}

describe('REMOTE-03, REMOTE-20 who is in front of a real terminal', () => {
  it('is nobody at the prompt, then the program, and it reads keys only when it has said so', async () => {
    const { pty, terminal, until, sees } = shell()
    const { inFront, canRead } = createFrontFinder()
    const channel = { pid: pty.pid, terminal }
    await sees('ready>')
    // The editor of the shell takes single keys as well, but it is no program that has asked for anything.
    expect([await inFront(channel), await canRead(channel)]).toEqual([null, false])
    pty.write('cat\r')
    await until(async () => (await inFront(channel)) !== null)
    expect(await canRead(channel)).toBe(false)
    const cat = await inFront(channel)
    expect(cat).toMatchObject({ ssh: null })
    pty.write('\x03')
    await until(async () => (await inFront(channel)) === null)
    pty.write("perl -e 'system(qw(stty raw -echo)); sleep 60'\r")
    await until(() => canRead(channel))
    expect((await inFront(channel))?.pid).not.toBe(cat?.pid)
  })

  it('is not known for a terminal that is no terminal', async () => {
    const { inFront, canRead } = createFrontFinder()
    await expect(inFront({ pid: 1, terminal: null })).rejects.toThrow('terminal')
    await expect(inFront({ pid: 1, terminal: '-a; rm' })).rejects.toThrow('terminal')
    expect(await canRead({ pid: 1, terminal: null })).toBe(false)
  })
})

describe('REMOTE-03 who is in front on a Mac that is very busy', () => {
  const channel = { pid: 7, terminal: '/dev/ttys012' }
  const GAME = '   42   501     7    42    42 S+   Mon Dec 28 08:26:20 2026     node             node game.mjs\n'
  const RAW = 'speed 9600 baud; 24 rows; 80 columns;\nlflags: -icanon -isig\n'
  /** Gives these answers one after the other; null is none in time. */
  const answers = (...given: readonly (string | null)[]) => {
    let asked = 0
    const run = (): Promise<string> => {
      const answer = given[asked] ?? null
      asked += 1
      return answer === null ? Promise.reject(new Error('It has taken too long')) : Promise.resolve(answer)
    }
    return { run, count: () => asked }
  }

  it('is asked again when nobody has answered in time, for a game asks for the monitor only once', async () => {
    const [ps, stty] = [answers(null, null, GAME, GAME, GAME), answers(null, RAW)]
    const { inFront, canRead } = createFrontFinder(ps.run, stty.run, 501)
    expect(await inFront(channel)).toMatchObject({ pid: 42 })
    expect(await canRead(channel)).toBe(true)
    expect([ps.count(), stty.count()]).toEqual([5, 2])
  })

  it('both anew when one of the two was too slow, for a game may have ended meanwhile, and a shell reads keys as well', async () => {
    const [ps, stty] = [answers(GAME, ''), answers(null, RAW)]
    const { canRead } = createFrontFinder(ps.run, stty.run, 501)
    expect(await canRead(channel)).toBe(false)
    expect([ps.count(), stty.count()]).toEqual([2, 2])
  })

  it('three times and no more, and then nobody can tell', async () => {
    const [ps, stty] = [answers(), answers(RAW, RAW, RAW)]
    const { inFront, canRead } = createFrontFinder(ps.run, stty.run, 501)
    await expect(inFront(channel)).rejects.toThrow('too long')
    expect(ps.count()).toBe(3)
    expect(await canRead(channel)).toBe(false)
    expect(ps.count()).toBe(6)
  })

  it('but an answer is an answer, also when it is no', async () => {
    const [ps, stty] = [answers('', GAME), answers('lflags: icanon isig\n', RAW)]
    const { inFront, canRead } = createFrontFinder(ps.run, stty.run, 501)
    expect(await inFront(channel)).toBeNull()
    expect(await canRead(channel)).toBe(false)
    expect([ps.count(), stty.count()]).toEqual([2, 1])
  })
})
