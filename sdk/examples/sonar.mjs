// Another sonar: contacts on courses of their own, a list of them, and a ping when one comes close. Ctrl+C ends it.
//
//   node sdk/examples/sonar.mjs          over the terminal
//   node sdk/examples/sonar.mjs --idle   instead of the process radar, now and whenever nobody is there
import { setTimeout as sleep } from 'node:timers/promises'
import { run } from './run.mjs'

const SWEEP = 4
/** Shares of the radius. */
const CLOSE = 0.25
const STEP_MS = 500

/** x to the east and y to the north, both -1..1; speed in radii a second. */
const contacts = [
  { id: 'KESTREL', x: -0.9, y: 0.2, course: 85, speed: 0.03, size: 0.5 },
  { id: 'NODE 7', x: 0.6, y: 0.7, course: 215, speed: 0.045, size: 0.3 },
  { id: 'DRIFTER', x: 0.1, y: -0.8, course: 350, speed: 0.02, size: 0.8 },
  { id: 'ICE-3', x: 0.4, y: -0.3, course: 290, speed: 0.06, size: 0.2 },
  { id: 'UNKNOWN', x: -0.5, y: -0.6, course: 40, speed: 0.035, size: 0.4 },
]

const degrees = (radians) => (radians * 180) / Math.PI
const distance = ({ x, y }) => Math.hypot(x, y)
const bearing = ({ x, y }) => (degrees(Math.atan2(x, y)) + 360) % 360

/** Whoever leaves on one side comes back on the other. */
function move(contact, seconds) {
  const angle = (contact.course * Math.PI) / 180
  contact.x += Math.sin(angle) * contact.speed * seconds
  contact.y += Math.cos(angle) * contact.speed * seconds
  if (distance(contact) <= 1) return
  contact.x *= -0.98
  contact.y *= -0.98
}

const sonar = () => ({
  type: 'sonar', id: 'sonar', center: [50, 50], radius: 46, sweep: SWEEP,
  rings: [{ at: 0.25, label: '5' }, { at: 0.5, label: '10' }, { at: 0.75, label: '15' }],
  echoes: contacts.map((contact) => ({
    id: contact.id, bearing: bearing(contact), distance: Math.min(1, distance(contact)), size: contact.size, light: 0.6, label: contact.id,
  })),
})

const row = (contact, index) => ({
  type: 'text', id: `row-${index}`, at: [0, 3 + index], tone: distance(contact) < CLOSE ? 'inverse' : 'normal',
  text: `${contact.id.padEnd(9)}${String(Math.round(bearing(contact)) % 360).padStart(3, '0')} ${(distance(contact) * 20).toFixed(1).padStart(4)}`,
})

const place = process.argv.includes('--idle') ? 'idle' : 'terminal'

await run('sonar', async (monitor) => {
  // Units of its own let the sonar grow with the window; what is left of them on the right is for the list.
  await monitor.show({ id: 'sonar', place, opaque: true, view: [160, 100], elements: [sonar()] })
  // Text stands in cells, so the list counts them. It keeps to the right edge.
  await monitor.show({
    id: 'list', place, area: { col: -20, row: 2, cols: 18, rows: 3 + contacts.length },
    elements: [
      { type: 'text', at: [0, 0], text: 'CONTACT  BRG  RNG', tone: 'bright' },
      { type: 'line', points: [[0, 1.9], [17, 1.9]], light: 0.6 },
      ...contacts.map(row),
    ],
  })
  if (place === 'idle') await monitor.idle(true)

  const near = new Set()
  for (;;) {
    await sleep(STEP_MS)
    for (const contact of contacts) move(contact, STEP_MS / 1000)
    await monitor.update({ id: 'sonar', set: [sonar()] })
    await monitor.update({ id: 'list', set: contacts.map(row) })
    for (const contact of contacts) {
      if (distance(contact) >= CLOSE) near.delete(contact.id)
      else if (!near.has(contact.id)) {
        near.add(contact.id)
        // Silent unless the user has sound on.
        await monitor.sound('ping')
        await monitor.osd('CONTACT', contact.id)
      }
    }
  }
}, { fullScreen: place === 'terminal' })
