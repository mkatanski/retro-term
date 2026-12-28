// A small game of text for the tests of docs/PRD-remote.md and for a look at it: a beacon that is lit in any terminal, and
// with light of the tube where there is a monitor. It knows nothing of ssh. q ends it.
import { clearInterval, setInterval } from 'node:timers'
import { followMonitor } from '../../sdk/retro-term.mjs'

const print = (text) => { process.stdout.write(`${text}\r\n`) }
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
