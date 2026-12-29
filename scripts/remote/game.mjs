// A small game of text for the tests of docs/PRD-remote.md and for a look at it: a beacon that is lit in any terminal, and
// with light of the tube where there is a monitor. It knows nothing of ssh and tmux. q ends it.
//
// For tests: `chatty` asks the monitor something 25 times a second, and `page` draws a whole page that often, from the first cell to
// the last, instead of printing line by line. `told` prints when the monitor has ended the conversation: nothing more is on its way
// then, which would be typed into the shell if the game were gone.
import { clearInterval, setInterval } from 'node:timers'
import { followMonitor } from '../../sdk/retro-term.mjs'

const isPage = process.argv.includes('page')
const isChatty = process.argv.includes('chatty')
const OFTEN = 40
const said = []
function draw() {
  const { columns, rows } = process.stdout
  const lines = said.slice(-rows)
  const row = (index) => `${lines[index] ?? ''}`.padEnd(columns, '.').slice(0, columns)
  process.stdout.write(Array.from({ length: rows }, (_, index) => `\x1b[${index + 1};1H${row(index)}`).join(''))
}
const print = (text) => {
  if (!isPage) {
    process.stdout.write(`${text}\r\n`)
    return
  }
  said.push(text)
  draw()
}
const BEARINGS = [20, 95, 170, 250, 310]
const scene = (turn) => ({
  id: 'beacon', area: { col: -34, row: 2, cols: 33, rows: 15 }, view: [100, 100], opaque: true,
  elements: [{
    type: 'sonar', id: 'beam', center: [50, 50], radius: 44, sweep: 4, rings: [{ at: 0.5 }],
    echoes: BEARINGS.map((bearing, index) => ({ id: `${index}`, bearing: bearing + turn * (index + 1), distance: 0.3 + 0.13 * index, size: 0.4, label: index % 2 === 0 ? `BUOY ${index + 1}` : '' })),
  }],
})

let light
let turn = 0
if (process.stdin.isTTY) process.stdin.setRawMode(true)
if (isPage) {
  process.stdout.write('\x1b[?1049h\x1b[?25l')
  process.once('exit', () => { process.stdout.write('\x1b[?25h\x1b[?1049l') })
  setInterval(draw, OFTEN)
}
if (isChatty) setInterval(() => { light?.get().catch(() => undefined) }, OFTEN)
print(`beacon ${process.pid}: text`)

const { input } = followMonitor({ name: 'root@bank.example' }, (monitor) => {
  light = monitor
  if (monitor === undefined) {
    print('beacon: light off')
    return
  }
  monitor.on('key', ({ key, action }) => {
    print(`key ${key} ${action}`)
    if (key === 5 && action === 'release') process.exit(0)
  })
  // Whoever takes the monitor back in between ends these calls, and that is no mistake.
  Promise.all([monitor.set({ phosphor: 'green' }), monitor.keys({ 1: { legend: 'SCAN' }, 5: { legend: 'QUIT' } }), monitor.show(scene(turn))])
    .then(() => { print('beacon: light on') }, () => undefined)
})
const timer = setInterval(() => {
  turn += 3
  light?.tell('scene.show', scene(turn))
}, 1_000)

input.on('data', (keys) => {
  const text = String(keys)
  if (text === 'q' || text === '\x03') {
    clearInterval(timer)
    process.exit(0)
  }
  print(`typed ${JSON.stringify(text)}`)
})
if (process.argv.includes('told')) {
  let heard = ''
  process.stdin.on('data', (bytes) => {
    heard = `${heard}${bytes}`.slice(-100)
    const [, reason] = /1979;end:[0-9a-f]{8}:([a-z]+)/.exec(heard) ?? []
    if (reason === undefined) return
    heard = ''
    print(`beacon: told ${reason}`)
  })
}
