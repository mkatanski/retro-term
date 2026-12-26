import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANSWER_LIMIT_MS, createPasswordProbe, readsPassword } from './password-probe'

const modes = (local: string): string => `speed 9600 baud; 24 rows; 80 columns;
lflags: ${local} echoe -echok echoke -echonl echoctl
\t-echoprt -altwerase -noflsh -tostop -flusho pendin -nokerninfo
\t-extproc
iflags: -istrip icrnl -inlcr -igncr ixon -ixoff ixany imaxbel iutf8
\t-ignbrk brkint -inpck -ignpar -parmrk
oflags: opost onlcr -oxtabs -onocr -onlret
cchars: discard = ^O; eof = ^D; erase = ^?; intr = ^C; status = ^T;
`

describe('readsPassword', () => {
  it.each([
    ['a password, as read -s, sudo and ssh do', 'icanon isig iexten -echo', true],
    ['a line, as cat does', 'icanon isig iexten echo', false],
    ['single keys, as vim and the prompt of zsh do', '-icanon -isig -iexten -echo', false],
    ['single keys with an echo', '-icanon isig iexten echo', false],
  ])('SEC-01 knows a program that reads %s', (_name, local, expected) => {
    expect(readsPassword(modes(local))).toBe(expected)
  })

  it('SEC-01 looks at the local modes only, on whatever line they stand', () => {
    expect(readsPassword('lflags: isig\n\ticanon\n\t-echo\niflags: echo\n')).toBe(true)
    expect(readsPassword('iflags: icanon -echo\n')).toBe(false)
    expect(readsPassword('')).toBe(false)
  })
})

describe('createPasswordProbe', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('SEC-01 asks stty about the terminal', async () => {
    const asked: string[] = []
    const probe = createPasswordProbe((terminal) => {
      asked.push(terminal)
      return Promise.resolve(modes('icanon -echo'))
    })
    expect(await probe('/dev/ttys012')).toBe(true)
    expect(asked).toEqual(['/dev/ttys012'])
  })

  it('SEC-01 asks about nothing else than a terminal', async () => {
    const run = vi.fn(() => Promise.resolve(modes('icanon -echo')))
    const probe = createPasswordProbe(run)
    for (const name of ['', '/etc/passwd', '/dev/ttys1/../x', '/dev/ttys1\n/dev/ttys2', '-a']) expect(await probe(name)).toBe(false)
    expect(run).not.toHaveBeenCalled()
  })

  it('SEC-01 a failure says nothing about a password', async () => {
    expect(await createPasswordProbe(() => Promise.reject(new Error('no stty')))('/dev/ttys012')).toBeNull()
  })

  it('SEC-05 waits for no answer longer than the limit', async () => {
    const answers: (boolean | null)[] = []
    void createPasswordProbe(() => new Promise(() => undefined))('/dev/ttys012').then((value) => { answers.push(value) })
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT_MS - 1)
    expect(answers).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(answers).toEqual([null])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('SEC-05 starts no second stty while one that is stuck still lives', async () => {
    const running: ((output: string) => void)[] = []
    const probe = createPasswordProbe(() => new Promise((resolve) => { running.push(resolve) }))
    const first = probe('/dev/ttys012')
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT_MS)
    expect(await first).toBeNull()
    expect(await probe('/dev/ttys012')).toBeNull()
    expect(running).toHaveLength(1)
    running[0]?.('')
    await vi.advanceTimersByTimeAsync(0)
    const next = probe('/dev/ttys012')
    running[1]?.(modes('icanon -echo'))
    expect(await next).toBe(true)
  })
})
