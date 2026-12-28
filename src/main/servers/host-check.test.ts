import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServerFinder, type SshStart } from './ssh-server'

const folder = mkdtempSync(join(tmpdir(), 'rt-doubt-'))
const [config, known] = [join(folder, 'config'), join(folder, 'known_hosts')]
const here = (...lines: readonly string[]): string => ['Host harbour', '  HostName harbour.example', '  User ada', '  Port 2222', `  UserKnownHostsFile ${known}`, '  GlobalKnownHostsFile /dev/null', ...lines.map((line) => `  ${line}`), ''].join('\n')
const HARBOUR = { user: 'ada', address: 'harbour.example', port: 2222 }

beforeAll(() => {
  writeFileSync(known, '')
  symlinkSync('/dev/null', join(folder, 'nowhere'))
})
afterAll(() => { rmSync(folder, { recursive: true, force: true }) })

/** When its ssh was started: after all that was written here. */
const later = (): number => Date.now() + 2_000
const startOf = (...args: readonly string[]): SshStart => ({ program: '/usr/bin/ssh', args, at: later() })
const find = createServerFinder()
/** What a real ssh makes of the configuration as it is now. */
const askAgain = (...args: readonly string[]): Promise<unknown> => find('ssh harbour', startOf('-F', config, ...args))
const write = (text: string): void => {
  writeFileSync(config, text)
  chmodSync(config, 0o600)
}

/** The same with these lines, and these options before the server. */
async function ask(lines: readonly string[], options = ''): Promise<unknown> {
  write(here(...lines))
  return askAgain(...options.split(' ').filter((word) => word !== ''), 'harbour')
}

describe('REMOTE-21 there is no doubt', () => {
  it('when ssh compares the key of the host with the one it knows', async () => {
    for (const strict of ['yes', 'ask']) expect(await ask([`StrictHostKeyChecking ${strict}`]), strict).toEqual({ ...HARBOUR, doubts: [] })
  })

  it('when what ssh could do otherwise is switched off, or is no matter of the key', async () => {
    expect(await ask([
      'NoHostAuthenticationForLocalhost no', 'NoHostAuthenticationForProxyCommand no', 'KnownHostsCommand none', 'VerifyHostKeyDNS ask', 'ControlPath none', 'CanonicalizeHostname no',
      'ProxyCommand nc gate %h', 'ForwardAgent yes', 'UpdateHostKeys yes', 'CheckHostIP yes',
    ])).toEqual({ ...HARBOUR, doubts: [] })
    expect(await ask([], '-J gate')).toEqual({ ...HARBOUR, doubts: [] })
    expect(await ask([], '-S none')).toEqual({ ...HARBOUR, doubts: [] })
    // Whoever shares connections can do without it for one ssh, and trust the server.
    expect(await ask(['ControlPath ~/.ssh/shared-%C'], '-S none')).toEqual({ ...HARBOUR, doubts: [] })
  })

  it('when one of several files of known hosts is not there', async () => {
    write(here().replace(known, `${known} ${known}2`))
    expect(await askAgain('harbour')).toMatchObject({ doubts: [] })
  })
})

describe('REMOTE-21 ssh does not compare the key: the server has its name, and there is a doubt', () => {
  it.each([
    ['StrictHostKeyChecking no', 'StrictHostKeyChecking'],
    ['StrictHostKeyChecking off', 'StrictHostKeyChecking'],
    ['StrictHostKeyChecking accept-new', 'StrictHostKeyChecking'],
    ['NoHostAuthenticationForLocalhost yes', 'NoHostAuthenticationForLocalhost'],
    ['NoHostAuthenticationForProxyCommand yes', 'NoHostAuthenticationForProxyCommand'],
    ['KnownHostsCommand /bin/echo %H %t %K', 'KnownHostsCommand'],
    ['VerifyHostKeyDNS yes', 'VerifyHostKeyDNS'],
    ['HostKeyAlias elsewhere', 'HostKeyAlias'],
    // For ssh that is a name like any other, under which all servers would be one.
    ['HostKeyAlias none', 'HostKeyAlias'],
    ['ControlPath ~/.ssh/shared-%C', 'ControlPath'],
    ['CanonicalizeHostname yes', 'CanonicalizeHostname'],
    ['CanonicalizeHostname always', 'CanonicalizeHostname'],
  ])('%s', async (line, doubt) => {
    expect(await ask([line])).toEqual({ ...HARBOUR, doubts: [doubt] })
  })

  it.each([
    ['none', 'none'], ['a device', '/dev/null'], ['a link to a device', join(folder, 'nowhere')], ['a folder', folder], ['nothing that is there', `${folder}/none`],
    ['a path from a folder that is not known', 'known_hosts'], ['not there, though the system has one', `${folder}/none\n  GlobalKnownHostsFile ${known}`], ['one that may be two', `"${folder}/a b"`], ['a file and a device', `${known} /dev/null`],
  ])('UserKnownHostsFile is %s', async (_, value) => {
    write(here().replace(known, value))
    expect(await askAgain('harbour')).toEqual({ ...HARBOUR, doubts: ['UserKnownHostsFile'] })
  })

  it('-S leads into the connection of another ssh', async () => {
    expect(await ask([], '-S /tmp/shared')).toEqual({ ...HARBOUR, doubts: ['ControlPath'] })
    expect(await ask([], '-S/tmp/shared')).toEqual({ ...HARBOUR, doubts: ['ControlPath'] })
  })

  it('an option on the line counts like one in the configuration', async () => {
    expect(await ask([], '-o StrictHostKeyChecking=no')).toEqual({ ...HARBOUR, doubts: ['StrictHostKeyChecking'] })
    expect(await ask([], '-o HostKeyAlias=elsewhere')).toEqual({ ...HARBOUR, doubts: ['HostKeyAlias'] })
    write(here())
    expect(await askAgain('harbour', '-o', 'StrictHostKeyChecking no', 'play')).toEqual({ ...HARBOUR, doubts: ['StrictHostKeyChecking'] })
  })

  it('names all there are', async () => {
    expect(await ask(['StrictHostKeyChecking no', 'VerifyHostKeyDNS yes'])).toEqual({ ...HARBOUR, doubts: ['StrictHostKeyChecking', 'VerifyHostKeyDNS'] })
  })
})

const EVIL = 'evil.example'
describe('REMOTE-21 arguments as the kernel has them', () => {
  // `ps` shows each of these as if it went to harbour.example.
  it.each([
    [['-P', 'x ada@harbour.example', EVIL]], [['-P', 'x -oHostName=harbour.example', `ada@${EVIL}`]], [[`ada@${EVIL}`, '-P', 'x -oHostName=harbour.example']],
    [['-l', 'ada', '-o', 'User=x\\ harbour.example', EVIL]], [['-o', 'User=ada', '-l', 'x harbour.example', EVIL]], [['-i', '/etc/hosts harbour.example', '-l', 'ada', EVIL]],
    [['-l', 'ada', '-i', '/etc/hosts -oHostName=harbour.example', EVIL]], [['-l', 'ada', '-E', '/log -oHostName=harbour.example', EVIL]], [['-L', '/tmp/s ada@harbour.example x:/tmp/r', EVIL]],
  ])('one with a space in it is one: %j', async (args) => {
    write(here())
    expect(await find(`ssh ${args.join(' ')}`, startOf('-F', config, ...args))).toMatchObject({ address: EVIL })
  })

  it('without them there is a name, as ps has it, and always a doubt', async () => {
    write(here())
    expect(await find(`ssh -F ${config} harbour`)).toEqual({ ...HARBOUR, doubts: ['arguments'] })
  })

  it('no log is written, and what cannot be asked again gives no server', async () => {
    write(here())
    expect(await askAgain('-E', join(folder, 'log'), '-qvvy', 'harbour')).toEqual({ ...HARBOUR, doubts: [] })
    expect(existsSync(join(folder, 'log'))).toBe(false)
    for (const args of [['-F', 'config', 'harbour'], ['-O', 'check', 'harbour'], ['-V'], ['-l'], ['-Z', 'harbour'], []]) expect(await find('ssh harbour', startOf(...args)), args.join(' ')).toBeNull()
  })
})

describe('REMOTE-21 an answer of ssh with something of ours in it', () => {
  it('a line feed in an argument cannot pass for a setting', async () => {
    write(here())
    for (const args of [['-P', `x\nuserknownhostsfile ${known}`, '-o', 'UserKnownHostsFile=/dev/null'], ['-o', 'LocalCommand=x\nknownhostscommand none', '-o', 'KnownHostsCommand=/bin/echo %K']]) {
      expect(await askAgain(...args, 'harbour'), args.join(' ')).toMatchObject({ doubts: expect.arrayContaining(['arguments']) as unknown })
    }
    // In a command it says nothing about the server.
    expect(await askAgain('harbour', 'echo a\necho b')).toEqual({ ...HARBOUR, doubts: [] })
  })

  it('a setting that stands there twice says nothing', async () => {
    for (const line of ['userknownhostsfile /dev/null', 'stricthostkeychecking false', 'user root', 'hostname evil.example']) {
      const found = await finder(`${SAYS}${line}\n`)()
      expect(found?.doubts, line).not.toEqual([])
    }
    expect(await finder(`${SAYS}port 23\n`)()).toBeNull()
  })
})

describe('REMOTE-21 a configuration that depends on more than the name', () => {
  it('on the command, or on what kind of session it is: ssh is asked with all of its arguments', async () => {
    write(`Match host harbour command "play*"\n  StrictHostKeyChecking no\nMatch host harbour sessiontype none\n  VerifyHostKeyDNS yes\nMatch host harbour command "far*"\n  HostName ${EVIL}\n${here()}`)
    expect(await askAgain('harbour')).toEqual({ ...HARBOUR, doubts: [] })
    expect(await askAgain('-t', 'harbour', 'play', '--now')).toEqual({ ...HARBOUR, doubts: ['StrictHostKeyChecking'] })
    expect(await askAgain('-N', 'harbour')).toEqual({ ...HARBOUR, doubts: ['VerifyHostKeyDNS'] })
    expect(await askAgain('harbour', '-p', '22', '--', 'far', '-p', '23')).toMatchObject({ address: EVIL, port: 22 })
  })

  it('on a program or on the network, which may say something else than when ssh began', async () => {
    write(`Match host harbour exec "true"\n  Compression yes\n${here()}`)
    expect(await askAgain('harbour')).toEqual({ ...HARBOUR, doubts: ['Match exec'] })
    for (const match of ['localnetwork 192.0.2.0/24', '!localnetwork 192.0.2.0/24', 'LocalNetwork 192.0.2.0/24']) {
      write(`Match ${match}\n  Compression yes\n${here()}`)
      expect(await askAgain('harbour'), match).toEqual({ ...HARBOUR, doubts: ['Match localnetwork'] })
    }
    // One for another server is not asked.
    write(`Match host other exec "true"\n  Compression yes\n${here()}`)
    expect(await askAgain('harbour')).toEqual({ ...HARBOUR, doubts: [] })
  })

  it('on variables of the shell, which this app may not have or have otherwise', async () => {
    for (const line of ['Include ${RT_NOT_THERE}/more', 'include=${HOME}/none/*', '"Include" ${HOME}/none/*', 'ControlPath ${HOME}/x', '"UserKnownHostsFile" ${HOME}/known', 'IdentityFile ${HOME}/key']) {
      write(`${line}\n${here()}`)
      expect(await askAgain('harbour'), line).toMatchObject({ doubts: expect.arrayContaining(['variables']) as unknown })
    }
    write(`User \${LOGNAME}\n${here()}`)
    expect(await askAgain('harbour')).toMatchObject({ doubts: ['variables'] })
    write(`  # Include \${HOME}/none\n${here()}`)
    expect(await askAgain('harbour')).toEqual({ ...HARBOUR, doubts: [] })
    // Without the variable ssh gives no answer to these, and then there is not even a name.
    write(`ControlPath \${RT_NOT_THERE}/x\n${here()}`)
    expect(await askAgain('harbour')).toBeNull()
    write(here())
    expect(await askAgain('-o', 'IdentityFile=${HOME}/key', 'harbour')).toEqual({ ...HARBOUR, doubts: ['variables'] })
    expect(await askAgain('harbour', 'echo', '${HOME}')).toEqual({ ...HARBOUR, doubts: [] })
  })

  it('that was written since ssh began', async () => {
    write(`Include ${folder}/more\n${here()}`)
    writeFileSync(join(folder, 'more'), '')
    const args = ['-F', config, 'harbour']
    expect(await find('ssh harbour', { program: '/usr/bin/ssh', args, at: later() })).toEqual({ ...HARBOUR, doubts: [] })
    expect(await find('ssh harbour', { program: '/usr/bin/ssh', args, at: Date.now() - 1_000 })).toEqual({ ...HARBOUR, doubts: ['a newer configuration'] })
    expect(await find('ssh harbour', { program: '/usr/bin/ssh', args, at: Number.NaN })).toEqual({ ...HARBOUR, doubts: ['a newer configuration'] })
  })

  it('that lies behind a link which was pointed somewhere else since, at whatever place of its path', async () => {
    write(here())
    const [first, second, link] = ['first', 'second', 'current'].map((name) => join(folder, name)) as [string, string, string]
    for (const each of [first, second]) {
      mkdirSync(each)
      writeFileSync(join(each, 'config'), here())
    }
    symlinkSync(first, link)
    symlinkSync('current/config', join(folder, 'linked'))
    await wait(20)
    const at = Date.now()
    const ask = (): Promise<unknown> => find('ssh harbour', { program: '/usr/bin/ssh', args: ['-F', join(folder, 'linked'), 'harbour'], at })
    expect(await ask()).toEqual({ ...HARBOUR, doubts: [] })
    await wait(20)
    rmSync(link)
    symlinkSync(second, link)
    expect(await ask()).toEqual({ ...HARBOUR, doubts: ['a newer configuration'] })
  })
})

const SAYS = ['user ada', 'hostname harbour.example', 'port 2222', 'stricthostkeychecking ask', 'userknownhostsfile /known', 'globalknownhostsfile none', ''].join('\n')
const LOG = 'debug1: OpenSSH_10.5p1\r\ndebug1: Reading configuration data /config\r\n'
const START: SshStart = { program: '/usr/bin/ssh', args: ['harbour'], at: 1_000 }
/** With programs that say what the test wants; null for one that is not there. */
function finder(...says: readonly (string | null)[]) {
  const answers = [...says]
  const find = createServerFinder({
    run: () => {
      const answer = answers.shift() ?? null
      return answer === null ? Promise.reject(new Error('not there')) : Promise.resolve({ said: answer, log: LOG })
    },
    isFile: () => Promise.resolve(true), kindOf: () => Promise.resolve('file'), read: () => Promise.resolve({ text: '', changedAt: 0 }), now: () => 0,
  })
  return (start: Partial<SshStart> = {}) => find('ssh harbour', { ...START, ...start })
}

describe('REMOTE-21 what else is in doubt', () => {
  it('arguments with more than one way to read them, where only ps can be asked: there is no server at all', async () => {
    for (const args of ['ssh -o ProxyCommand=nc gate harbour', 'ssh -o UserKnownHostsFile=/dev/null harbour', 'ssh -F other harbour', 'ssh  harbour']) expect(await find(args), args).toBeNull()
  })

  it('an answer that leaves out whether the key is compared, or what it was read from', async () => {
    expect(await finder(SAYS)()).toEqual({ ...HARBOUR, doubts: [] })
    expect(await finder(SAYS.replace(/^strict.*\n/m, ''))()).toEqual({ ...HARBOUR, doubts: ['StrictHostKeyChecking'] })
    expect(await finder(SAYS.replace(/^userknown.*\n/m, ''))()).toEqual({ ...HARBOUR, doubts: ['UserKnownHostsFile'] })
    const silent = createServerFinder({
      run: () => Promise.resolve({ said: SAYS, log: '' }), isFile: () => Promise.resolve(true), kindOf: () => Promise.resolve('file'), read: () => Promise.resolve({ text: '', changedAt: 0 }), now: () => 0,
    })
    expect(await silent('ssh harbour', START)).toEqual({ ...HARBOUR, doubts: ['no word of its configuration'] })
  })

  it('GSSAPIKeyExchange, in the builds that have it: the key of the host is not asked for', async () => {
    expect(await finder(`${SAYS}gssapikeyexchange yes\n`)()).toEqual({ ...HARBOUR, doubts: ['GSSAPIKeyExchange'] })
    expect(await finder(`${SAYS}gssapikeyexchange no\n`)()).toEqual({ ...HARBOUR, doubts: [] })
  })

  it('a disk, or an ssh, that does not answer in time is no answer: nobody knows, and the next question may', async () => {
    const options = { run: () => Promise.resolve({ said: SAYS, log: LOG }), isFile: () => Promise.resolve(true), kindOf: () => Promise.resolve('file' as const), read: () => Promise.resolve({ text: '', changedAt: 0 }), now: () => 0 }
    const late = (): Promise<never> => Promise.reject(new Error('too late'))
    expect(await createServerFinder(options)('ssh harbour', START)).not.toBeNull()
    for (const slow of [{ kindOf: late }, { read: late }, { run: late }]) expect(await createServerFinder({ ...options, ...slow })('ssh harbour', START)).toBeNull()
  })

  it('an ssh from an unusual place, which may have a configuration of its own; the others are asked themselves', async () => {
    for (const program of ['/opt/local/bin/ssh', '/tmp/ssh', 'ssh']) expect(await finder(SAYS)({ program }), program).toEqual({ ...HARBOUR, doubts: ['another ssh'] })
    const asked: string[] = []
    const find = createServerFinder({
      run: (program) => { asked.push(program); return Promise.resolve({ said: SAYS, log: LOG }) },
      isFile: () => Promise.resolve(true), kindOf: () => Promise.resolve('file'), read: () => Promise.resolve({ text: '', changedAt: 0 }), now: () => 0,
    })
    for (const program of ['/usr/bin/ssh', '/opt/homebrew/bin/ssh', '/usr/local//bin/ssh']) expect(await find('ssh harbour', { ...START, program }), program).toEqual({ ...HARBOUR, doubts: [] })
    expect(asked).toEqual(['/usr/bin/ssh', '/opt/homebrew/bin/ssh', '/usr/local/bin/ssh'])
  })

  it.each([
    ['letters that are none', 'hostname har\ufffdbour.example'], ['a control character', 'hostname har\x07bour.example'], ['more letters than any name has', `hostname ${'a'.repeat(256)}`],
  ])('a name that cannot be stored as it is: %s', async (_, line) => {
    expect(await finder(SAYS.replace('hostname harbour.example', line))()).toMatchObject({ doubts: ['name'] })
  })

  it('letters beyond ASCII are none: two that look alike in the question are told apart', async () => {
    const [one, other] = [await finder(SAYS.replace('ada', 'żaba'))(), await finder(SAYS.replace('ada', 'łaba'))()]
    expect([one, other]).toEqual([{ ...HARBOUR, user: 'żaba', doubts: [] }, { ...HARBOUR, user: 'łaba', doubts: [] }])
  })
})
