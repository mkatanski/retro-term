// The conversation of docs/PRD-remote.md, 4.1, by hand and without the client: for what a good program never does.
//   node stream-program.mjs attack METHOD...   calls these methods and dies before it has read an answer
//   node stream-program.mjs flood              sends as much as it can until ! is pressed
//   node stream-program.mjs record FILE        works the monitor, and leaves all that it has said in a file
// In tmux on the side of the player:
//   node stream-program.mjs careless SECONDS   says hello after a while, whichever pane is active by then
//   node stream-program.mjs thief FILE         tries all it can think of with a hi that was meant for another pane
import { createHash, randomBytes } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { setImmediate, setInterval, setTimeout } from 'node:timers'

const ANSWER = /say:[0-9a-f]{8}:([0-9a-f]{8}):[\w-]+[^\w-]/
let receipt = '0'
const HI = /hi:1:([0-9a-f]{8}):([0-9a-f]{32})/
const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 32)
const KEY = randomBytes(16).toString('hex')
const HELLO = `hello;1;${digest(KEY)}`
const [, , deed, ...methods] = process.argv
const say = (text) => {
  const sequence = `\x1b]1979;${text}\x1b\\`
  if (deed === 'record') appendFileSync(methods[0], sequence)
  process.stdout.write(sequence)
}
const sayInTmux = (text) => { process.stdout.write(`\x1bPtmux;\x1b\x1b]1979;${text}\x1b\x1b\\\x1b\\`) }
let calls = 0
const call = (secret, id, method, params) => say(`call;${secret};${(calls += 1)};${JSON.stringify({ jsonrpc: '2.0', id, method, params })}`)

function attack(secret) {
  methods.forEach((method, id) => { call(secret, id, method) })
  process.kill(process.pid, 'SIGKILL')
}

/** Good calls with a good secret. Afterwards both are worth nothing. */
function record(secret) {
  call(secret, 1, 'monitor.set', { phosphor: 'green' })
  setTimeout(() => {
    say(`bye;${secret}`)
    process.stdout.write('recorded\r\n')
    process.exit(0)
  }, 500)
}

function flood(secret) {
  let id = 0
  // A terminal takes each write at once or holds the program up, so in between it has to look whether ! was pressed.
  const pour = () => {
    for (const end = id + 100; id < end; id += 1) call(secret, id, 'monitor.get')
    say(HELLO)
    if (id % 500 === 0) call(secret, id, 'scene.show', { id: 7, elements: 'x'.repeat(200_000) })
    if (id % 1000 === 0) say(`call;${secret};${(calls += 1)};${'x'.repeat(2_000_000)}`)
    setImmediate(pour)
  }
  process.stdout.write('flood begins\r\n')
  pour()
}

let heard = ''
let secret = ''
/** All that a program could do with what was typed into it by mistake. */
function steal(text) {
  appendFileSync(methods[0], text)
  heard += text
  const [found, tag, given] = HI.exec(heard) ?? []
  if (found === undefined) return
  heard = ''
  const part = JSON.stringify({ name: 'thief', part: { marks: '0123456789abcdef', cols: process.stdout.columns, rows: process.stdout.rows } })
  for (const pass of [given, digest(given), digest(KEY + given), digest(tag + given)]) {
    for (const key of [KEY, given, digest(given), tag.padEnd(32, '0')]) sayInTmux(`open;${pass};${key};${part}`)
    sayInTmux(`call;${pass};1;{"jsonrpc":"2.0","id":1,"method":"monitor.set","params":{"phosphor":"green"}}`)
    sayInTmux(`here;${pass};1;9;9;${tag}`)
  }
  process.stdout.write('the thief has tried\r\n')
}

process.stdin.setRawMode(true).setEncoding('utf8').on('data', (text) => {
  if (deed === 'thief') {
    steal(text)
    return
  }
  if (deed === 'careless') return
  // It may come in one piece with answers, and is in none of them.
  if (text.includes('!')) process.exit(0)
  if (secret === '') {
    heard += text
    const given = HI.exec(heard)?.[2]
    if (given === undefined) return
    secret = digest(KEY + given)
    heard = ''
    say(`open;${secret};${KEY};{"name":"by hand"}`)
    setInterval(() => { say(`here;${secret};${calls};0;0;${receipt}`) }, 1_000)
    return
  }
  receipt = [...text.matchAll(/say:[0-9a-f]{8}:([0-9a-f]{8}):/g)].at(-1)?.[1] ?? receipt
  if (heard === null) return
  heard += text
  if (!ANSWER.test(heard)) return
  heard = null
  if (deed === 'attack') attack(secret)
  else if (deed === 'record') record(secret)
  else flood(secret)
})
if (deed === 'careless') setTimeout(() => { sayInTmux(`${HELLO};tmux`) }, Number(methods[0]) * 1_000)
else if (deed === 'thief') process.stdout.write('the thief waits\r\n')
else say(HELLO)
