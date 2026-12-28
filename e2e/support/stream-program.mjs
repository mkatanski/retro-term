// The conversation of docs/PRD-remote.md, 4.1, by hand and without the client: for what a good program never does.
//   node stream-program.mjs attack METHOD...   calls these methods and dies before it has read an answer
//   node stream-program.mjs flood              sends as much as it can until ! is pressed
//   node stream-program.mjs record FILE        works the monitor, and leaves all that it has said in a file
import { appendFileSync } from 'node:fs'
import { setImmediate, setInterval, setTimeout } from 'node:timers'

const ANSWER = /say:[\w-]+[^\w-]/
const [, , deed, ...methods] = process.argv
const say = (text) => {
  const sequence = `\x1b]1979;${text}\x1b\\`
  if (deed === 'record') appendFileSync(methods[0], sequence)
  process.stdout.write(sequence)
}
const call = (secret, id, method, params) => say(`call;${secret};${JSON.stringify({ jsonrpc: '2.0', id, method, params })}`)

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
    say('hello;1')
    if (id % 500 === 0) call(secret, id, 'scene.show', { id: 7, elements: 'x'.repeat(200_000) })
    if (id % 1000 === 0) say(`call;${secret};${'x'.repeat(2_000_000)}`)
    setImmediate(pour)
  }
  process.stdout.write('flood begins\r\n')
  pour()
}

let heard = ''
let secret = ''
process.stdin.setRawMode(true).setEncoding('utf8').on('data', (text) => {
  // It may come in one piece with answers, and is in none of them.
  if (text.includes('!')) process.exit(0)
  if (secret === '') {
    heard += text
    secret = /hi:1:([0-9a-f]{32})/.exec(heard)?.[1] ?? ''
    if (secret === '') return
    heard = ''
    say(`open;${secret};{"name":"by hand"}`)
    setInterval(() => { say(`here;${secret}`) }, 1_000)
    return
  }
  if (heard === null) return
  heard += text
  if (!ANSWER.test(heard)) return
  heard = null
  if (deed === 'attack') attack(secret)
  else if (deed === 'record') record(secret)
  else flood(secret)
})
say('hello;1')
