import { describe, expect, it } from 'vitest'
import { readSshArguments } from './ssh-arguments'

const read = (args: string): unknown => readSshArguments(args)
const sure = (...list: readonly string[]): object => ({ list, ifThere: [] })

describe('REMOTE-20 the arguments of an ssh, as ps tells them', () => {
  it.each([
    ['ssh harbour', ['harbour']],
    ['/usr/bin/ssh ada@harbour.example', ['ada@harbour.example']],
    ['ssh -p 2222 -l ada harbour', ['-p', '2222', '-l', 'ada', 'harbour']],
    ['ssh -p2222 -lada harbour', ['-p', '2222', '-l', 'ada', 'harbour']],
    ['ssh -tt4p 2222 harbour', ['-4', '-p', '2222', 'harbour']],
    // ssh takes the first it meets, so the order counts.
    ['ssh harbour -p 2222', ['harbour', '-p', '2222']],
    ['ssh ada@harbour -l grace', ['ada@harbour', '-l', 'grace']],
    ['ssh ssh://ada@harbour.example:2222', ['ssh://ada@harbour.example:2222']],
    ['ssh -J gate,other harbour', ['-J', 'gate,other', 'harbour']],
    ['ssh -o Port=2222 -oUser=ada harbour', ['-o', 'Port=2222', '-o', 'User=ada', 'harbour']],
    ['ssh -t harbour play --now -p 3', ['harbour']],
  ])('finds in "%s" what says where it goes', (args, list) => {
    expect(read(args)).toEqual(sure(...list))
  })

  it('leaves out what would write, listen or wait', () => {
    expect(read('ssh -v -N -f -L 8080:localhost:80 -D 1080 -S none -e none harbour')).toEqual(sure('harbour'))
  })

  it('is sure of a path in front of a command only when there is such a file, for it may have had a space', () => {
    expect(read('ssh -i /keys/id harbour')).toEqual(sure('harbour'))
    expect(read('ssh -i /keys/id harbour play')).toEqual({ list: ['harbour'], ifThere: ['/keys/id'] })
    expect(read('ssh -F /etc/other harbour')).toEqual(sure('-F', '/etc/other', 'harbour'))
    expect(read('ssh -F /etc/other harbour play')).toEqual({ list: ['-F', '/etc/other', 'harbour'], ifThere: ['/etc/other'] })
  })

  it.each([
    ['ssh', 'no server'], ['ssh -p 22', 'no server'], ['ssh -l', 'no value'], ['ssh -z harbour', 'an option nobody knows'], ['ssh  harbour', 'an empty argument'],
    ['ssh -- harbour', 'an end of the options'], ['ssh -F other harbour', 'a path from a folder that is not known'],
    ['ssh -o User ada harbour', 'a value with a space'], ['ssh -o ProxyCommand=ssh gate -W %h:%p harbour', 'a command in an option'],
    ['ssh -oProxyCommand=nc harbour', 'a command in an option'], ['ssh -o SetEnv=A=b c harbour', 'a value that may have a space'], ['ssh har$bour', 'no name of a server'],
    ['ssh -i keys/id harbour play', 'a path that nobody can look for'], ['my ssh harbour', 'another program'], ['sshfs harbour', 'another program'],
  ])('is not sure of "%s": %s', (args) => {
    expect(read(args)).toBeNull()
  })
})
