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
